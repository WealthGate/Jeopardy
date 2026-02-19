import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { join } from "node:path";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const isDev = !app.isPackaged;

let presenterWindow: BrowserWindow | null = null;
let presentationWindow: BrowserWindow | null = null;
let latestPresentationState: unknown = null;

function getDataDirs() {
  const base = join(app.getPath("userData"), "custom-quiz-board");
  return {
    base,
    saves: join(base, "saves"),
    settings: join(base, "settings")
  };
}

async function ensureDirs() {
  const dirs = getDataDirs();
  await mkdir(dirs.saves, { recursive: true });
  await mkdir(dirs.settings, { recursive: true });
}

function createWindow(view: "presenter" | "presentation") {
  const win = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1024,
    minHeight: 720,
    backgroundColor: "#071126",
    title: view === "presenter" ? "Quiz Board - Presenter" : "Quiz Board - Presentation",
    webPreferences: {
      preload: join(__dirname, "../preload/index.mjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (isDev) {
    const url = new URL(process.env.ELECTRON_RENDERER_URL || "http://localhost:5173");
    url.searchParams.set("view", view);
    win.loadURL(url.toString());
    if (view === "presenter") {
      win.webContents.openDevTools({ mode: "detach" });
    }
  } else {
    win.loadFile(join(__dirname, "../renderer/index.html"), { query: { view } });
  }

  win.webContents.on("did-fail-load", (_event, code, description, url) => {
    dialog.showErrorBox("Renderer load failed", `Code: ${code}\n${description}\n${url || "(no URL)"}`);
  });

  win.webContents.on("render-process-gone", (_event, details) => {
    dialog.showErrorBox("Renderer process crashed", `Reason: ${details.reason}\nExit code: ${details.exitCode}`);
  });

  return win;
}

function createPresenterWindow() {
  presenterWindow = createWindow("presenter");
  presenterWindow.on("closed", () => {
    presenterWindow = null;
  });
}

function createPresentationWindow() {
  presentationWindow = createWindow("presentation");
  presentationWindow.on("closed", () => {
    presentationWindow = null;
  });
}

function ensurePresentationWindow() {
  if (!presentationWindow || presentationWindow.isDestroyed()) {
    createPresentationWindow();
  }
  if (!presentationWindow) {
    throw new Error("Failed to create presentation window");
  }
  return presentationWindow;
}

type SavePayload = {
  id?: string;
  title: string;
  data: unknown;
};

ipcMain.handle("storage:save", async (_event, payload: SavePayload) => {
  await ensureDirs();
  const dirs = getDataDirs();
  const id = payload.id ?? randomUUID();
  const filePath = join(dirs.saves, `${id}.json`);
  const document = {
    id,
    title: payload.title || "Quiz Board",
    updatedAt: new Date().toISOString(),
    data: payload.data
  };

  await writeFile(filePath, JSON.stringify(document, null, 2), "utf8");
  return { id, updatedAt: document.updatedAt };
});

ipcMain.handle("storage:list", async () => {
  await ensureDirs();
  const dirs = getDataDirs();
  const files = await readdir(dirs.saves);

  const entries = await Promise.all(
    files
      .filter((name) => name.endsWith(".json"))
      .map(async (name) => {
        const path = join(dirs.saves, name);
        const content = await readFile(path, "utf8");
        const parsed = JSON.parse(content) as { id: string; title: string; updatedAt: string };
        const info = await stat(path);
        return {
          id: parsed.id,
          title: parsed.title,
          updatedAt: parsed.updatedAt,
          size: info.size
        };
      })
  );

  return entries.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
});

ipcMain.handle("storage:load", async (_event, id: string) => {
  await ensureDirs();
  const dirs = getDataDirs();
  const content = await readFile(join(dirs.saves, `${id}.json`), "utf8");
  return JSON.parse(content);
});

ipcMain.handle("storage:importJson", async () => {
  const selected = await dialog.showOpenDialog({
    properties: ["openFile"],
    filters: [
      { name: "Quiz Pack", extensions: ["json", "csv"] },
      { name: "All", extensions: ["*"] }
    ]
  });

  if (selected.canceled || !selected.filePaths.length) {
    return { canceled: true };
  }

  const filePath = selected.filePaths[0]!;
  const raw = await readFile(filePath, "utf8");
  const lower = filePath.toLowerCase();
  const format = lower.endsWith(".csv") ? "csv" : "json";

  return { canceled: false, filePath, raw, format };
});

ipcMain.handle("storage:exportJson", async (_event, filename: string, data: string) => {
  const selected = await dialog.showSaveDialog({
    defaultPath: `${filename}.json`,
    filters: [{ name: "JSON", extensions: ["json"] }]
  });

  if (selected.canceled || !selected.filePath) {
    return { canceled: true };
  }

  await writeFile(selected.filePath, data, "utf8");
  return { canceled: false, path: selected.filePath };
});

ipcMain.handle("settings:saveTheme", async (_event, theme: unknown) => {
  await ensureDirs();
  const dirs = getDataDirs();
  const path = join(dirs.settings, "theme.json");
  await writeFile(path, JSON.stringify(theme, null, 2), "utf8");
  return { ok: true };
});

ipcMain.handle("settings:loadTheme", async () => {
  await ensureDirs();
  const dirs = getDataDirs();
  const path = join(dirs.settings, "theme.json");
  try {
    const content = await readFile(path, "utf8");
    return JSON.parse(content);
  } catch {
    return null;
  }
});

ipcMain.handle("presentation:publishState", async (_event, state: unknown) => {
  latestPresentationState = state;
  if (presentationWindow && !presentationWindow.isDestroyed()) {
    presentationWindow.webContents.send("presentation:state", state);
  }
  return { ok: true };
});

ipcMain.handle("presentation:getState", async () => latestPresentationState);

ipcMain.handle("presentation:open", async () => {
  const win = ensurePresentationWindow();
  win.show();
  win.focus();
  return { ok: true };
});

ipcMain.handle("presentation:close", async () => {
  if (presentationWindow && !presentationWindow.isDestroyed()) {
    presentationWindow.close();
    presentationWindow = null;
  }
  return { ok: true };
});

ipcMain.handle("presentation:setFullscreen", async (_event, fullscreen: boolean) => {
  const win = ensurePresentationWindow();
  win.setFullScreen(Boolean(fullscreen));
  if (!fullscreen) {
    win.show();
  }
  return { ok: true };
});

ipcMain.handle("presentation:getStatus", async () => {
  const win = presentationWindow;
  if (!win || win.isDestroyed()) {
    return { open: false, fullscreen: false, focused: false };
  }
  return {
    open: true,
    fullscreen: win.isFullScreen(),
    focused: win.isFocused()
  };
});

app.whenReady().then(async () => {
  await ensureDirs();
  createPresenterWindow();
  createPresentationWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createPresenterWindow();
      createPresentationWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});


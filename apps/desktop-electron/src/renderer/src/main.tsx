import "@fontsource/manrope/700.css";
import "@fontsource/manrope/500.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "./styles/app.css";

import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

type SavePayload = {
  id?: string;
  title: string;
  data: unknown;
};

type LocalSaveDoc = {
  id: string;
  title: string;
  updatedAt: string;
  data: unknown;
};

const SAVE_KEY = "qb-local-saves-v1";
const THEME_KEY = "qb-local-theme-v1";

function readLocalSaves(): LocalSaveDoc[] {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSaves(saves: LocalSaveDoc[]) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(saves));
  } catch {
    // Ignore local storage write failures.
  }
}

if (!(window as { desktopApi?: unknown }).desktopApi) {
  const fallbackApi = {
    async saveGame(payload: SavePayload) {
      const now = new Date().toISOString();
      const id = payload.id ?? `local-${Date.now()}`;
      const saves = readLocalSaves();
      const next = saves.filter((save) => save.id !== id);
      next.unshift({ id, title: payload.title || "Quiz Board", updatedAt: now, data: payload.data });
      writeLocalSaves(next);
      return { id, updatedAt: now };
    },
    async listGames() {
      return readLocalSaves()
        .map((save) => ({
          id: save.id,
          title: save.title,
          updatedAt: save.updatedAt,
          size: JSON.stringify(save.data).length
        }))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    },
    async loadGame(id: string) {
      const found = readLocalSaves().find((save) => save.id === id);
      if (!found) throw new Error("Save not found");
      return found;
    },
    async importJson() {
      return await new Promise<{ canceled: boolean; filePath?: string; raw?: string; format?: "json" | "csv" }>((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".json,.csv,application/json,text/csv";
        let settled = false;
        const finish = (result: { canceled: boolean; filePath?: string; raw?: string; format?: "json" | "csv" }) => {
          if (settled) return;
          settled = true;
          window.removeEventListener("focus", onFocusAfterPicker);
          resolve(result);
        };
        const onFocusAfterPicker = () => {
          window.setTimeout(() => {
            if (!input.files?.length) {
              finish({ canceled: true });
            }
          }, 0);
        };
        window.addEventListener("focus", onFocusAfterPicker, { once: true });
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) {
            finish({ canceled: true });
            return;
          }
          const raw = await file.text();
          const name = file.name.toLowerCase();
          finish({
            canceled: false,
            filePath: file.name,
            raw,
            format: name.endsWith(".csv") ? "csv" : "json"
          });
        };
        input.click();
      });
    },
    async exportJson(filename: string, data: string) {
      const blob = new Blob([data], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${filename}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      return { canceled: false, path: anchor.download };
    },
    async saveTheme(theme: unknown) {
      try {
        window.localStorage.setItem(THEME_KEY, JSON.stringify(theme));
      } catch {
        // Ignore local storage write failures.
      }
      return { ok: true };
    },
    async loadTheme() {
      try {
        const raw = window.localStorage.getItem(THEME_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    async publishPresentationState(_state: unknown) {
      return { ok: true };
    },
    async getPresentationState() {
      return null;
    },
    async openPresentationWindow() {
      return { ok: true };
    },
    async closePresentationWindow() {
      return { ok: true };
    },
    async setPresentationFullscreen(_fullscreen: boolean) {
      return { ok: true };
    },
    async getPresentationStatus() {
      return { open: false, fullscreen: false, focused: false };
    },
    onPresentationState(_listener: (state: unknown) => void) {
      return () => undefined;
    }
  };
  (window as { desktopApi: unknown }).desktopApi = fallbackApi;
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Missing #root element");
}

const root = createRoot(rootElement);

function FatalStartupScreen({ message }: { message: string }) {
  return (
    <div style={{ minHeight: "100vh", background: "#071126", color: "#f8fafc", fontFamily: "sans-serif", padding: "24px" }}>
      <h1 style={{ fontSize: "22px", marginBottom: "12px" }}>App failed to start</h1>
      <p style={{ marginBottom: "8px" }}>A runtime error occurred during startup.</p>
      <pre style={{ whiteSpace: "pre-wrap", background: "rgba(255,255,255,0.08)", borderRadius: "8px", padding: "12px" }}>{message}</pre>
    </div>
  );
}

let fatalRendered = false;

function showFatalOverlay(message: string) {
  if (fatalRendered) return;
  fatalRendered = true;
  const host = document.createElement("div");
  host.setAttribute("data-startup-fatal", "true");
  host.style.position = "fixed";
  host.style.inset = "0";
  host.style.zIndex = "2147483647";
  document.body.appendChild(host);
  const overlayRoot = createRoot(host);
  overlayRoot.render(<FatalStartupScreen message={message} />);
}

class StartupErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { message: string | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { message: null };
  }

  static getDerivedStateFromError(error: unknown) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return { message: detail };
  }

  override componentDidCatch(error: unknown) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error("Startup error:", detail);
  }

  override render() {
    if (this.state.message) {
      return <FatalStartupScreen message={this.state.message} />;
    }
    return this.props.children;
  }
}

window.addEventListener("error", (event) => {
  const detail = event.error instanceof Error ? `${event.error.name}: ${event.error.message}` : String(event.message);
  showFatalOverlay(detail);
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason instanceof Error ? `${event.reason.name}: ${event.reason.message}` : String(event.reason);
  showFatalOverlay(reason);
});

root.render(
  <StartupErrorBoundary>
    <App />
  </StartupErrorBoundary>
);


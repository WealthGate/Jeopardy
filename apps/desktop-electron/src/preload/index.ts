import { contextBridge, ipcRenderer } from "electron";

type SaveRequest = {
  id?: string;
  title: string;
  data: unknown;
};

const api = {
  saveGame: (payload: SaveRequest) => ipcRenderer.invoke("storage:save", payload),
  listGames: () => ipcRenderer.invoke("storage:list"),
  loadGame: (id: string) => ipcRenderer.invoke("storage:load", id),
  importJson: () => ipcRenderer.invoke("storage:importJson"),
  exportJson: (filename: string, data: string) => ipcRenderer.invoke("storage:exportJson", filename, data),
  saveTheme: (theme: unknown) => ipcRenderer.invoke("settings:saveTheme", theme),
  loadTheme: () => ipcRenderer.invoke("settings:loadTheme"),
  publishPresentationState: (state: unknown) => ipcRenderer.invoke("presentation:publishState", state),
  getPresentationState: () => ipcRenderer.invoke("presentation:getState"),
  openPresentationWindow: () => ipcRenderer.invoke("presentation:open"),
  closePresentationWindow: () => ipcRenderer.invoke("presentation:close"),
  setPresentationFullscreen: (fullscreen: boolean) => ipcRenderer.invoke("presentation:setFullscreen", fullscreen),
  getPresentationStatus: () => ipcRenderer.invoke("presentation:getStatus"),
  onPresentationState: (listener: (state: unknown) => void) => {
    const wrapped = (_event: unknown, state: unknown) => listener(state);
    ipcRenderer.on("presentation:state", wrapped);
    return () => ipcRenderer.off("presentation:state", wrapped);
  }
};

contextBridge.exposeInMainWorld("desktopApi", api);

export type DesktopApi = typeof api;


import type { DesktopApi } from "../../preload/index";

declare global {
  interface Window {
    desktopApi: DesktopApi;
  }
}

export {};


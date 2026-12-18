import { contextBridge, ipcRenderer } from "electron";
import type { Action } from "./rpc";
import type { Snapshot } from "./core";
const bridge = {
  listen: (fn: (cwd: string, data: string, shell: boolean) => void) => {
    const handle = (_: unknown, cwd: string, data: string, shell: boolean) =>
      fn(cwd, data, shell);
    ipcRenderer.on("terminal", handle);
    return () => ipcRenderer.removeListener("terminal", handle);
  },
  call: (data: Action): Promise<unknown> => ipcRenderer.invoke("action", data),
  watch: (fn: (s: Snapshot) => void) => {
    const handle = (_: unknown, s: Snapshot) => fn(s);
    ipcRenderer.on("snapshot", handle);
    return () => ipcRenderer.removeListener("snapshot", handle);
  },
};
contextBridge.exposeInMainWorld("office", bridge);
declare global {
  interface Window {
    office: typeof bridge;
  }
}

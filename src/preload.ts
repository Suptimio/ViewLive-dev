// The app API of the shell page (src/shell/): calls to the handlers in main.ts, and its events.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("app", {
  invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
  on: (channel: "command" | "open-paths" | "file-changed" | "terminal", listener: (value: unknown) => void) => {
    ipcRenderer.on(channel, (_event, value: unknown) => listener(value));
  },
});

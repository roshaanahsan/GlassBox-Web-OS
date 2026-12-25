const { contextBridge, ipcRenderer } = require("electron");

// Typed as `DesktopHost` in src/ui/desktop/host.ts.
contextBridge.exposeInMainWorld("glassboxHost", {
  powerOff: () => ipcRenderer.send("power-off"),
});

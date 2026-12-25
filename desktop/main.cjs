// The Windows app: one fullscreen window around the built desktop. It adds no
// behaviour to the simulation; the page asks it for a single thing, power off.
const path = require("node:path");
const { app, BrowserWindow, Menu, ipcMain } = require("electron");

let win = null;

function createWindow() {
  win = new BrowserWindow({
    title: "GlassBox OS",
    icon: path.join(__dirname, "icon.png"),
    fullscreen: true,
    frame: false,
    show: false,
    backgroundColor: "#000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  // The window shows only the bundled desktop, never a website.
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.on("page-title-updated", (event) => event.preventDefault());
  win.once("ready-to-show", () => win.show());
  win.on("closed", () => {
    win = null;
  });
  win.loadFile(path.join(__dirname, "..", "out", "web", "index.html"));
}

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => {
    if (win === null) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  // Without a menu there are no reload, zoom, or developer-tools shortcuts.
  Menu.setApplicationMenu(null);
  ipcMain.on("power-off", () => app.quit());
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(createWindow);
} else {
  app.quit();
}

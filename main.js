const { app, BrowserWindow, Menu, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { createUpdateController } = require('./updater');

/* ---------- Database folder (user-selected location on their own disk) ---------- */
let dbRoot = null; // folder the user selected; sheets live in "<dbRoot>/Minute Sheets"

function settingsPath() { return path.join(app.getPath('userData'), 'msm-settings.json'); }
function loadSettings() {
  try {
    const s = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    if (s && s.dbRoot && fs.existsSync(s.dbRoot)) dbRoot = s.dbRoot;
  } catch (e) { /* no settings yet */ }
}
function saveSettings() {
  try { fs.writeFileSync(settingsPath(), JSON.stringify({ dbRoot: dbRoot })); } catch (e) {}
}
function sheetsDir() { return dbRoot ? path.join(dbRoot, 'Minute Sheets') : null; }
function ensureSheets() {
  const d = sheetsDir();
  if (d) { try { fs.mkdirSync(d, { recursive: true }); } catch (e) {} }
  return d;
}

ipcMain.handle('db:status', () => {
  if (!dbRoot) return null;
  return { root: dbRoot, sheetsDir: ensureSheets() };
});

ipcMain.handle('db:pickFolder', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const r = await dialog.showOpenDialog(win, {
    title: 'Database Location — apni disk ka folder chunein',
    properties: ['openDirectory', 'createDirectory']
  });
  if (r.canceled || !r.filePaths || !r.filePaths.length) return null;
  dbRoot = r.filePaths[0];
  saveSettings();
  return { root: dbRoot, sheetsDir: ensureSheets() };
});

ipcMain.handle('db:write', (event, name, text) => {
  const d = ensureSheets();
  if (!d) return false;
  try { fs.writeFileSync(path.join(d, path.basename(name)), String(text), 'utf8'); return true; }
  catch (e) { return false; }
});

ipcMain.handle('db:read', (event, name) => {
  const d = sheetsDir();
  if (!d) return null;
  try { return fs.readFileSync(path.join(d, path.basename(name)), 'utf8'); }
  catch (e) { return null; }
});

ipcMain.handle('db:saveDoc', (event, name, html) => {
  const d = ensureSheets();
  if (!d) return false;
  try { fs.writeFileSync(path.join(d, path.basename(name)), String(html), 'utf8'); return true; }
  catch (e) { return false; }
});

ipcMain.handle('db:savePdf', async (event, name, html) => {
  const d = ensureSheets();
  if (!d) return false;
  const w = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false } });
  try {
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(String(html)));
    const pdf = await w.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    });
    fs.writeFileSync(path.join(d, path.basename(name)), pdf);
    return true;
  } catch (e) {
    return false;
  } finally {
    try { w.destroy(); } catch (e) {}
  }
});

/* ---------- Auto-update (electron-updater + GitHub Releases) ---------- */
let mainWindow = null;
let updateController = null;

function sendUpdateState(state) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:status', state);
  }
}

function setupAutoUpdate() {
  let autoUpdater = null;
  let supported = false;
  let unsupportedReason = 'Auto-update sirf installed Windows version mein chalta hai.';

  try {
    const updateConfig = process.resourcesPath
      ? path.join(process.resourcesPath, 'app-update.yml')
      : '';
    if (!app.isPackaged) {
      unsupportedReason = 'Auto-update installed version mein chalega — ye development/preview version hai.';
    } else if (process.platform !== 'win32') {
      unsupportedReason = 'Auto-update sirf Windows version ke liye hai.';
    } else if (!updateConfig || !fs.existsSync(updateConfig)) {
      unsupportedReason = 'Is copy mein update setting nahi mili — naya Setup ek dafa install karein, phir auto-update chalega.';
    } else {
      // Lazy require: dev/Linux runs never load the Windows updater.
      autoUpdater = require('electron-updater').autoUpdater;
      /*
       * Installed copy (Uninstall.exe sits beside the app): update in
       * place over the current folder, even if the user chose a custom
       * disk at first install. Portable/zip copy: leave unset so the
       * installer uses the remembered/default per-user folder and the
       * user ends up with a proper installed copy.
       */
      try {
        const exeDir = path.dirname(process.execPath);
        if (fs.existsSync(path.join(exeDir, 'Uninstall.exe'))) {
          autoUpdater.installDirectory = exeDir;
        }
      } catch (e) { /* registry/default install dir will be used */ }
      supported = true;
    }
  } catch (e) {
    supported = false;
    autoUpdater = null;
    unsupportedReason = 'Auto-update is copy mein start nahi ho saka — naya Setup ek dafa install karein.';
  }

  updateController = createUpdateController({
    autoUpdater,
    currentVersion: app.getVersion(),
    supported,
    unsupportedReason,
    send: sendUpdateState,
    logger: console
  });
  return updateController;
}

ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('update:getState', () => {
  return updateController ? updateController.getState() : null;
});
ipcMain.handle('update:check', async () => {
  if (!updateController) return null;
  return updateController.checkForUpdates(true);
});
ipcMain.handle('update:download', async () => {
  if (!updateController) return null;
  return updateController.downloadUpdate();
});
ipcMain.handle('update:install', () => {
  if (!updateController) return false;
  // Settings/database live outside the install folder and are never
  // touched by the installer; persist the folder choice once more.
  saveSettings();
  return updateController.installUpdate();
});

/* ---------- App window ---------- */
function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 900,
    minHeight: 620,
    title: 'Minute Sheet Maker — PIPS Abbottabad',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  mainWindow = win;
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  return win;
}

/*
 * One running copy only: a second launch focuses the first window.
 * This also keeps update installation clean (no second copy holding
 * program files open). Database/settings are unaffected.
 */
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    loadSettings();
    setupAutoUpdate();
    createWindow();
    /*
     * Startup update check: delayed so the app opens instantly, and
     * fully silent on failure (no internet = app works normally).
     * A prompt appears in the app only when a newer version exists.
     */
    setTimeout(() => {
      if (updateController) {
        updateController.checkForUpdates(false).catch(() => {});
      }
    }, 5000);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

const { app, BrowserWindow, Menu, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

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
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
}

app.whenReady().then(() => {
  loadSettings();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

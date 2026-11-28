// Aplikacja desktopowa (lokalnie): serwuje dist/ przez własny protokół app:// (fetch działa, w przeciwieństwie do file://).
const { app, BrowserWindow, protocol, net, shell } = require('electron');
const path = require('path');
const url = require('url');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const DIST = path.join(__dirname, '..', 'dist');

function create() {
  const win = new BrowserWindow({
    width: 1600, height: 960, minWidth: 1100, minHeight: 700, backgroundColor: '#0b0d10', title: 'HHHS – kreator głowy',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.webContents.setWindowOpenHandler(({ url: u }) => { shell.openExternal(u); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith('app://')) e.preventDefault(); });
  win.loadURL(process.env.HHHS_DEV ? 'http://localhost:5173/' : 'app://local/index.html');
}

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const p = decodeURIComponent(new URL(req.url).pathname);
    const f = path.normalize(path.join(DIST, p));
    if (!f.startsWith(DIST)) return new Response('forbidden', { status: 403 });
    return net.fetch(url.pathToFileURL(f).toString());
  });
  create();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

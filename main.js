const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs/promises');
const path = require('path');

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 940,
    minHeight: 620,
    backgroundColor: '#1b1b1f',
    title: 'Hama Designer',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.removeMenu(); // sin menú nativo; todo vive en la barra de la app
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// --- IPC: guardar proyecto (.hama = JSON) ---
ipcMain.handle('project:save', async (_evt, payload) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Guardar patrón',
    defaultPath: 'patron.hama',
    filters: [{ name: 'Patrón Hama', extensions: ['hama'] }]
  });
  if (canceled || !filePath) return { ok: false };
  await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf-8');
  return { ok: true, filePath };
});

// --- IPC: abrir proyecto ---
ipcMain.handle('project:open', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Abrir patrón',
    properties: ['openFile'],
    filters: [{ name: 'Patrón Hama', extensions: ['hama', 'json'] }]
  });
  if (canceled || !filePaths.length) return { ok: false };
  const raw = await fs.readFile(filePaths[0], 'utf-8');
  try {
    return { ok: true, data: JSON.parse(raw), filePath: filePaths[0] };
  } catch (e) {
    return { ok: false, error: 'El archivo no es un patrón válido.' };
  }
});

// --- IPC: exportar PNG ---
ipcMain.handle('project:exportPNG', async (_evt, dataURL) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Exportar imagen',
    defaultPath: 'patron.png',
    filters: [{ name: 'Imagen PNG', extensions: ['png'] }]
  });
  if (canceled || !filePath) return { ok: false };
  const base64 = dataURL.replace(/^data:image\/png;base64,/, '');
  await fs.writeFile(filePath, Buffer.from(base64, 'base64'));
  return { ok: true, filePath };
});

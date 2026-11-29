// Bloodmoon Survivors — Electron host
// Serves the bundled game over a local loopback HTTP server (needed for ES modules)
// and opens it in a frameless-ish desktop window. No browser, no internet.

const { app, BrowserWindow, Menu } = require('electron');
const path = require('node:path');
const http = require('node:http');
const fs = require('node:fs');

const GAME_ROOT = path.join(__dirname, '..', 'game');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

let server = null;
let mainWindow = null;

function startServer() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      let reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
      const safe = path.normalize(reqPath).replace(/^([/\\])+/, '');
      const filePath = path.join(GAME_ROOT, safe);
      if (!filePath.startsWith(GAME_ROOT)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found: ' + reqPath);
          return;
        }
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store'
        });
        res.end(data);
      });
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      server = srv;
      resolve(srv.address().port);
    });
  });
}

async function createWindow() {
  const port = await startServer();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#05060a',
    show: false,
    autoHideMenuBar: true,
    title: 'Bloodmoon Survivors',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      zoomFactor: 1.0
    }
  });

  Menu.setApplicationMenu(null);

  if (process.env.BM_DEBUG === '1') {
    mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
      console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`);
    });
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
      console.error('[renderer gone]', details);
    });
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  // F11 / Alt+Enter fullscreen toggle, Esc handled by the game itself
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.key === 'Enter' && input.alt)) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    }
    if (input.key === 'F12') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const auto = process.env.BM_AUTO === "1" ? "?auto=1&autopilot=1" : "";
  await mainWindow.loadURL(`http://127.0.0.1:${port}/index.html${auto}`);

  if (process.env.BM_EVAL) {
    setTimeout(async () => {
      try {
        const r = await mainWindow.webContents.executeJavaScript(process.env.BM_EVAL);
        console.log('EVAL:', JSON.stringify(r, null, 1));
      } catch (e) {
        console.error('EVAL FAILED:', e.message);
      }
    }, parseInt(process.env.BM_EVAL_DELAY || '10000', 10));
  }

  // Headless screenshot harness used during development
  if (process.env.BM_CAPTURE === '1') {
    const delay = parseInt(process.env.BM_CAPTURE_DELAY || '6000', 10);
    const shots = parseInt(process.env.BM_CAPTURE_SHOTS || '1', 10);
    const outDir = process.env.BM_CAPTURE_DIR || path.join(__dirname, '..', 'shots');
    fs.mkdirSync(outDir, { recursive: true });
    let i = 0;
    const tick = () => {
      setTimeout(async () => {
        try {
          let img;
          if (process.env.BM_CAPTURE_CROP) {
            const [x, y, w, h] = process.env.BM_CAPTURE_CROP.split(',').map(Number);
            img = await mainWindow.webContents.capturePage({ x, y, width: w, height: h });
            img = img.resize({ width: w * 3, height: h * 3, quality: 'best' });
          } else {
            img = await mainWindow.webContents.capturePage();
          }
          fs.writeFileSync(path.join(outDir, `shot-${i}.png`), img.toPNG());
          console.log('captured', i);
        } catch (e) {
          console.error('capture failed', e);
        }
        i++;
        if (i < shots) tick();
        else app.quit();
      }, delay);
    };
    tick();
  }
}

app.whenReady().then(createWindow).catch((e) => {
  console.error(e);
  app.quit();
});

app.on('window-all-closed', () => {
  if (server) server.close();
  app.quit();
});

app.on('quit', () => {
  if (server) server.close();
});

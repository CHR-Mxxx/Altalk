/* Altalk desktop shell.
 *
 * Starts two local services inside Electron's main process:
 *   1. http://127.0.0.1:5180 - static server for the Altalk page (the CHRS OAuth redirect URI).
 *   2. http://127.0.0.1:5190 - the existing AI proxy / recording sink from server/server.js.
 */
'use strict';

const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

const APP_ORIGIN = 'http://127.0.0.1:5180';
const STATIC_PORT = 5180;
const APP_ROOT = path.join(__dirname, '..');

let mainWindow = null;
let staticServer = null;
let proxyServer = null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
};

function userConfigPath() {
  return path.join(app.getPath('userData'), 'altalk.config.json');
}

function proxyConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function readUserConfig() {
  try {
    const raw = fs.readFileSync(userConfigPath(), 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[altalk] altalk.config.json:', err.message);
    return {};
  }
}

function resolveChrsConfig(config) {
  return {
    chrsFront: config.chrsFront || process.env.ALTALK_CHRS_FRONT || '',
    chrsApi: config.chrsApi || process.env.ALTALK_CHRS_API || ''
  };
}

function injectConfig(html, config) {
  const { chrsFront, chrsApi } = resolveChrsConfig(config);
  if (!chrsFront && !chrsApi) return html;
  const parts = [];
  if (chrsFront) parts.push('window.ALTALK_CHRS_FRONT=' + JSON.stringify(chrsFront) + ';');
  if (chrsApi) parts.push('window.ALTALK_CHRS_API=' + JSON.stringify(chrsApi) + ';');
  return html.replace('<head>', '<head>\n<script>' + parts.join('') + '</script>');
}

function createStaticServer(getConfig) {
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }
    let url;
    try {
      url = new URL(req.url, APP_ORIGIN);
    } catch (err) {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }
    let rel;
    try {
      rel = decodeURIComponent(url.pathname);
    } catch (err) {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }
    if (rel === '/' || rel === '') rel = '/index.html';

    if (rel === '/index.html') {
      let html;
      try {
        html = fs.readFileSync(path.join(APP_ROOT, 'index.html'), 'utf8');
      } catch (err) {
        res.writeHead(500);
        res.end('index.html missing');
        return;
      }
      const body = Buffer.from(injectConfig(html, getConfig()), 'utf8');
      res.writeHead(200, {
        'Content-Type': MIME['.html'],
        'Content-Length': body.length,
        'Cache-Control': 'no-store'
      });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }

    const filePath = path.normalize(path.join(APP_ROOT, rel));
    const rootWithSep = APP_ROOT.endsWith(path.sep) ? APP_ROOT : APP_ROOT + path.sep;
    if (filePath !== APP_ROOT && !filePath.startsWith(rootWithSep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': 'no-store'
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath)
        .on('error', () => {
          try {
            res.destroy();
          } catch (e) {
            /* ignore */
          }
        })
        .pipe(res);
    });
  });
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', onError);
      resolve();
    });
  });
}

function fetchText(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 3000 }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => resolve({ status: res.statusCode, text: data }));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
  });
}

async function startStatic() {
  staticServer = createStaticServer(readUserConfig);
  try {
    await listen(staticServer, STATIC_PORT);
    console.log('[altalk] static server on ' + APP_ORIGIN);
    return true;
  } catch (err) {
    staticServer = null;
    if (err.code !== 'EADDRINUSE') throw err;
    const existing = await fetchText(APP_ORIGIN + '/').catch(() => null);
    if (existing && existing.status === 200 && /Altalk/.test(existing.text)) {
      console.log('[altalk] port 5180 already serving Altalk; reusing it');
      return true;
    }
    return false;
  }
}

async function startProxy() {
  const cfgPath = proxyConfigPath();
  try {
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    if (!fs.existsSync(cfgPath)) {
      fs.copyFileSync(path.join(APP_ROOT, 'server', 'config.example.json'), cfgPath);
    }
  } catch (err) {
    console.warn('[altalk] could not prepare proxy config:', err.message);
  }
  process.env.ALTALK_CONFIG_PATH = cfgPath;
  try {
    const proxy = require(path.join(APP_ROOT, 'server', 'server.js'));
    proxyServer = await proxy.startServer();
    console.log('[altalk] embedded AI proxy started on 5190');
  } catch (err) {
    proxyServer = null;
    if (err && err.code === 'EADDRINUSE') {
      console.log('[altalk] port 5190 already in use; keeping the existing service');
    } else {
      console.warn('[altalk] AI proxy failed to start:', err && err.message ? err.message : err);
    }
  }
}

function buildAllowedOrigins(config) {
  const origins = new Set([APP_ORIGIN]);
  const { chrsFront } = resolveChrsConfig(config);
  const candidates = [chrsFront, 'http://127.0.0.1:5173'];
  for (const value of candidates) {
    if (!value) continue;
    try {
      origins.add(new URL(value).origin);
    } catch (err) {
      /* ignore malformed config */
    }
  }
  return origins;
}

function createWindow(config) {
  const allowedOrigins = buildAllowedOrigins(config);
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 950,
    minWidth: 1000,
    minHeight: 680,
    show: false,
    title: 'Altalk',
    backgroundColor: '#f5f8fb',
    icon: path.join(APP_ROOT, 'build', 'icon.ico'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) mainWindow.show();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    let origin;
    try {
      origin = new URL(url).origin;
    } catch (err) {
      event.preventDefault();
      return;
    }
    if (!allowedOrigins.has(origin)) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.loadURL(APP_ORIGIN + '/');
}

function createMenu() {
  const template = [
    {
      label: '文件',
      submenu: [{ label: '退出', role: 'quit' }]
    },
    {
      label: '视图',
      submenu: [
        { label: '重新加载', role: 'reload' },
        { type: 'separator' },
        { label: '开发者工具', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: '实际大小', role: 'resetZoom' },
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { type: 'separator' },
        { label: '全屏', role: 'togglefullscreen' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于 Altalk',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Altalk',
              message: 'Altalk 桌面版 ' + app.getVersion(),
              detail: '多游戏角色聊天与剧情创作工具\n\nCHRS 登录需要本机可访问 CHRS 服务。'
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    const config = readUserConfig();
    let staticOk = false;
    try {
      staticOk = await startStatic();
    } catch (err) {
      dialog.showErrorBox('Altalk 无法启动', '本地服务启动失败：' + (err && err.message ? err.message : err));
      app.quit();
      return;
    }
    if (!staticOk) {
      dialog.showErrorBox('Altalk 无法启动', '端口 5180 已被其他程序占用，请关闭占用该端口的程序后重试。');
      app.quit();
      return;
    }
    await startProxy();
    createMenu();
    createWindow(config);
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    try {
      if (staticServer) staticServer.close();
    } catch (err) {
      /* ignore */
    }
    try {
      if (proxyServer) proxyServer.close();
    } catch (err) {
      /* ignore */
    }
  });
}

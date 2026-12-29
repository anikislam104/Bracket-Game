// Tiny local web server for Bracket Game (no dependencies).
// Serving the game from http://localhost lets the browser remember microphone
// permission; pages opened straight from a file ask again every time.
//
// Usage: node server.js        (or double-click "Start Bracket Game.bat")
//        node server.js --no-open   (don't open a browser tab)

const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = __dirname;
const HOST = '127.0.0.1'; // only reachable from this computer
// Keep the port fixed: saved lists belong to this exact address.
const PORT = Number(process.env.PORT) || 7461;
// Older versions ran on 5173. While that port is free, it serves migrate.html so the
// game at the new address can copy those saved lists over, and sends everything else here.
const LEGACY_PORT = Number(process.env.LEGACY_PORT) || 5173;
const URL_BASE = `http://localhost:${PORT}`;
// Answered by /__bracket-game so a second launch can tell the game is already running.
const HEALTH = 'bracket-game';
const OPEN_BROWSER = !process.argv.includes('--no-open');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

function parsePath(req, res) {
  try {
    return decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return null;
  }
}

function sendFile(res, urlPath) {
  const file = path.normalize(path.join(ROOT, urlPath));
  const ext = path.extname(file).toLowerCase();
  // Stay inside the game folder and serve only the game's file types.
  if (!file.startsWith(ROOT + path.sep) || !TYPES[ext]) {
    res.writeHead(404).end('Not found');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[ext], 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  let urlPath = parsePath(req, res);
  if (urlPath == null) return;
  if (urlPath === '/__bracket-game') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end(HEALTH);
    return;
  }
  if (urlPath === '/') urlPath = '/index.html';
  sendFile(res, urlPath);
});

// Old address: hand over the saved lists, and send old bookmarks to the new address.
const legacy = http.createServer((req, res) => {
  const urlPath = parsePath(req, res);
  if (urlPath == null) return;
  if (urlPath === '/migrate.html') {
    sendFile(res, urlPath);
    return;
  }
  res.writeHead(302, { Location: URL_BASE + '/' }).end();
});

server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') {
    console.error(err);
    process.exit(1);
  }
  // Something already uses the port: open the game only if it is really the game.
  http.get(`http://127.0.0.1:${PORT}/__bracket-game`, (res) => {
    let body = '';
    res.on('data', (c) => { body += c; });
    res.on('end', () => {
      if (body === HEALTH) {
        console.log(`Bracket Game is already running at ${URL_BASE}. Opening it.`);
        openBrowser();
        setTimeout(() => process.exit(0), 500);
      } else portTaken();
    });
  }).on('error', portTaken);
});

function portTaken() {
  console.error(`Port ${PORT} is used by another program, so the game can't start.`);
  console.error('Close that program, or start the game on another port, e.g. "set PORT=7462" then "node server.js".');
  console.error('Saved lists belong to the address, so use "Export lists" first to take them with you.');
  process.exit(1);
}

server.listen(PORT, HOST, () => {
  console.log(`Bracket Game is running at ${URL_BASE}`);
  console.log('Keep this window open while you play. Close it (or press Ctrl+C) to stop.');
  if (PORT !== LEGACY_PORT) {
    // Best effort: if the old port is busy (another app, or an old copy of the game), skip it.
    legacy.on('error', () => {});
    legacy.listen(LEGACY_PORT, HOST);
  }
  openBrowser();
});

function openBrowser() {
  if (!OPEN_BROWSER) return;
  const cmd = process.platform === 'win32' ? `start "" "${URL_BASE}"`
    : process.platform === 'darwin' ? `open "${URL_BASE}"` : `xdg-open "${URL_BASE}"`;
  exec(cmd);
}

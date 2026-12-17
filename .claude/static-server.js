const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const port = 8420;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.txt': 'text/plain'
};

/* 站內連結一律用無 .html 的網址（如 /about），正式環境由 Cloudflare
   Workers Assets 自動對應到 about.html。這裡讀檔前先補上 .html，
   讓本機測試的行為跟正式環境一致。 */
function resolveFile(urlPath) {
  if (urlPath === '/') return path.join(root, 'index.html');
  const direct = path.join(root, urlPath);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  const withHtml = direct + '.html';
  if (fs.existsSync(withHtml)) return withHtml;
  return direct;
}

http.createServer((req, res) => {
  const [rawPath, query] = req.url.split('?');
  const urlPath = decodeURIComponent(rawPath);
  /* 正式環境會把 /about/ 這類結尾斜線轉到 /about，本機照做 */
  if (urlPath.length > 1 && urlPath.endsWith('/')) {
    res.writeHead(301, { Location: rawPath.replace(/\/+$/, '') + (query ? '?' + query : '') });
    res.end();
    return;
  }
  const filePath = resolveFile(urlPath);
  if (!filePath.startsWith(root)) { res.writeHead(403); res.end(); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(port, () => console.log('Static server on http://localhost:' + port));

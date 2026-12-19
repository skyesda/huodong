// Serve only the prebuilt directory on loopback. No network or npm install required.
import { handleDesigner } from './server/designer.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const index = new URL('./dist/index.html', import.meta.url);
const types = {
  html: 'text/html; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
};
const server = createServer(async (req, res) => {
  try {
    if (handleDesigner(req, res)) return;
    const path = req.url.split('?')[0];
    if (
      !['GET', 'HEAD'].includes(req.method) ||
      !/^\/(?:index\.html|assets\/[\w.-]+\.(?:js|css|svg|png))?$/.test(path)
    ) {
      res.writeHead(404).end();
      return;
    }
    const target = path === '/' ? index : new URL('./dist' + path, import.meta.url);
    const bytes = await readFile(fileURLToPath(target));
    res.writeHead(200, { 'Content-Type': types[target.pathname.split('.').at(-1)], 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch {
    res.writeHead(404).end();
  }
});
let port = 4286;
server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE' || port >= 4296) throw err;
  server.listen(++port, '127.0.0.1');
});
server.on('listening', () => {
  const url = 'http://127.0.0.1:' + port + '/';
  console.log('布置快案  ' + url + '\n关闭此窗口或按 Ctrl+C 停止服务。');
  if (port !== 4286) console.log('默认端口被占用。本次使用的新地址有独立的本地项目列表。');
  if (process.argv.includes('--open') && process.platform === 'win32') {
    execFile('explorer.exe', [url], () => {});
  }
});
server.listen(port, '127.0.0.1');

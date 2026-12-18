import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  signOneAccount,
  validateCanvasQrUrl,
  verifyCanvasCookie
} from './lib/canvasProtocol.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 38080);
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('无效的 JSON 请求体'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath.split('?')[0];
  const resolved = path.normalize(path.join(PUBLIC_DIR, cleanPath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(content);
  });
}

export function createBatchTjServer() {
  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (req.method === 'GET' && reqUrl.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, service: 'BatchTJ Web', version: '1.0.0' });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/verify') {
      try {
        const body = await readJsonBody(req);
        const result = await verifyCanvasCookie(body.accessToken || body.cookie || '');
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 400, { ok: false, message: err.message });
      }
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/sign-batch') {
      try {
        const body = await readJsonBody(req);
        const qrUrl = String(body.qrUrl || '').trim();
        const accounts = Array.isArray(body.accounts) ? body.accounts : [];

        if (!validateCanvasQrUrl(qrUrl)) {
          return sendJson(res, 400, {
            ok: false,
            message: '非有效的同济 Canvas 课堂签到二维码链接（仅允许 *.tongji.edu.cn 签到地址）'
          });
        }
        if (accounts.length === 0) {
          return sendJson(res, 400, { ok: false, message: '请至少选择一个签到账号' });
        }
        if (accounts.length > 100) {
          return sendJson(res, 400, { ok: false, message: '单次批量签到最多支持 100 个账号' });
        }

        const results = await Promise.all(
          accounts.map(acc =>
            signOneAccount(
              {
                id: String(acc.id || ''),
                displayName: String(acc.displayName || '未命名账号'),
                accessToken: String(acc.accessToken || '')
              },
              qrUrl
            )
          )
        );
        const successCount = results.filter(r => r.positive).length;
        return sendJson(res, 200, {
          ok: true,
          qrUrl,
          successCount,
          totalCount: results.length,
          results
        });
      } catch (err) {
        return sendJson(res, 400, { ok: false, message: err.message });
      }
    }

    if (req.method === 'GET') {
      return serveStatic(reqUrl.pathname, res);
    }

    res.writeHead(405);
    res.end('Method Not Allowed');
  });
}

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const out = [];
  for (const list of Object.values(nets)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) {
        out.push(info.address);
      }
    }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createBatchTjServer();
  server.listen(PORT, HOST, () => {
    console.log(`\n  BatchTJ Web（同济绳网 Canvas 批量签到网页版）已启动！`);
    console.log(`  本机访问: http://localhost:${PORT}`);
    for (const ip of getLanAddresses()) {
      console.log(`  局域网访问: http://${ip}:${PORT}`);
    }
    console.log(`  隐私说明: 所有账号仅保存在浏览器 localStorage，服务端完全无状态、不落盘。\n`);
  });
}

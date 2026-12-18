import {
  signOneAccount,
  validateCanvasQrUrl,
  verifyCanvasCookie
} from './lib/canvasProtocol.mjs';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/api/health') {
      return jsonResponse({ ok: true, service: 'BatchTJ Web', runtime: 'cloudflare', version: '1.0.0' });
    }

    if (request.method === 'POST' && url.pathname === '/api/verify') {
      try {
        const body = await request.json();
        const result = await verifyCanvasCookie(body.accessToken || body.cookie || '');
        return jsonResponse(result, 200);
      } catch (err) {
        return jsonResponse({ ok: false, message: err?.message || '请求参数错误' }, 400);
      }
    }

    if (request.method === 'POST' && url.pathname === '/api/sign-batch') {
      try {
        const body = await request.json();
        const qrUrl = String(body.qrUrl || '').trim();
        const accounts = Array.isArray(body.accounts) ? body.accounts : [];

        if (!validateCanvasQrUrl(qrUrl)) {
          return jsonResponse({
            ok: false,
            message: '非有效的同济 Canvas 课堂签到二维码链接（仅允许 *.tongji.edu.cn 签到地址）'
          }, 400);
        }
        if (accounts.length === 0) {
          return jsonResponse({ ok: false, message: '请至少选择一个签到账号' }, 400);
        }
        if (accounts.length > 100) {
          return jsonResponse({ ok: false, message: '单次批量签到最多支持 100 个账号' }, 400);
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
        return jsonResponse({ ok: true, qrUrl, successCount, totalCount: results.length, results }, 200);
      } catch (err) {
        return jsonResponse({ ok: false, message: err?.message || '签到请求失败' }, 400);
      }
    }

    return env.ASSETS.fetch(request);
  }
};

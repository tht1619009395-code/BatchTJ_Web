import { signOneAccount, validateCanvasQrUrl } from '../../lib/canvasProtocol.mjs';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const qrUrl = String(body.qrUrl || '').trim();
    const accounts = Array.isArray(body.accounts) ? body.accounts : [];

    if (!validateCanvasQrUrl(qrUrl)) {
      return json(
        {
          ok: false,
          message: '非有效的同济 Canvas 课堂签到二维码链接（仅允许 *.tongji.edu.cn 签到地址）'
        },
        400
      );
    }
    if (accounts.length === 0) {
      return json({ ok: false, message: '请至少选择一个签到账号' }, 400);
    }
    if (accounts.length > 100) {
      return json({ ok: false, message: '单次批量签到最多支持 100 个账号' }, 400);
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
    return json({ ok: true, qrUrl, successCount, totalCount: results.length, results }, 200);
  } catch (err) {
    return json({ ok: false, message: err?.message || '签到请求失败' }, 400);
  }
}

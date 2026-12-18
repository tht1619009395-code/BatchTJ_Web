import { signOneAccount, validateCanvasQrUrl } from '../lib/canvasProtocol.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, message: 'Method Not Allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const qrUrl = String(body.qrUrl || '').trim();
    const accounts = Array.isArray(body.accounts) ? body.accounts : [];

    if (!validateCanvasQrUrl(qrUrl)) {
      return res.status(400).json({
        ok: false,
        message: '非有效的同济 Canvas 课堂签到二维码链接（仅允许 *.tongji.edu.cn 签到地址）'
      });
    }
    if (accounts.length === 0) {
      return res.status(400).json({ ok: false, message: '请至少选择一个签到账号' });
    }
    if (accounts.length > 100) {
      return res.status(400).json({ ok: false, message: '单次批量签到最多支持 100 个账号' });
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
    return res.status(200).json({
      ok: true,
      qrUrl,
      successCount,
      totalCount: results.length,
      results
    });
  } catch (err) {
    return res.status(400).json({ ok: false, message: err?.message || '签到请求失败' });
  }
}

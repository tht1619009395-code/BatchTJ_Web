import { verifyCanvasCookie } from '../lib/canvasProtocol.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, message: 'Method Not Allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const result = await verifyCanvasCookie(body.accessToken || body.cookie || '');
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({ ok: false, message: err?.message || '请求参数错误' });
  }
}

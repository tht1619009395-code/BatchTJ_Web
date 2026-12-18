export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, service: 'BatchTJ Web', runtime: 'vercel', version: '1.0.0' });
}

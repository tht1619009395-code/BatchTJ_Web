import { verifyCanvasCookie } from '../../lib/canvasProtocol.mjs';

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
    const result = await verifyCanvasCookie(body.accessToken || body.cookie || '');
    return json(result, 200);
  } catch (err) {
    return json({ ok: false, message: err?.message || '请求参数错误' }, 400);
  }
}

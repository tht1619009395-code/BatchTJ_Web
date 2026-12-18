export async function onRequestGet() {
  return new Response(
    JSON.stringify({ ok: true, service: 'BatchTJ Web', runtime: 'edgeone-pages', version: '1.0.0' }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    }
  );
}

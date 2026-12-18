import assert from 'node:assert/strict';
import {
  normalizeCanvasCookie,
  parseSignInResponse,
  validateCanvasQrUrl
} from './lib/canvasProtocol.mjs';
import { createBatchTjServer } from './server.mjs';

let passed = 0;
async function run(name, fn) {
  await fn();
  console.log(`  [PASS] ${name}`);
  passed++;
}

await run('normalizeCanvasCookie handles raw, header, share URL, and double encoding', () => {
  assert.equal(normalizeCanvasCookie('abc+def/123='), '_canvas_middle_session=abc%2Bdef%2F123%3D');
  assert.equal(normalizeCanvasCookie('Cookie: _canvas_middle_session=foo%252Bbar'), '_canvas_middle_session=foo%2Bbar');
  assert.equal(normalizeCanvasCookie('https://example.com/share?token=_canvas_middle_session%3Dxyz'), '_canvas_middle_session=xyz');
});

await run('validateCanvasQrUrl strictly allows only Tongji sign-in URLs', () => {
  assert.equal(validateCanvasQrUrl('https://courses.tongji.edu.cn/api/rollcall/forscan?code=123'), true);
  assert.equal(validateCanvasQrUrl('https://evil.example.com/forscan?code=123'), false);
  assert.equal(validateCanvasQrUrl('https://courses.tongji.edu.cn/courses/123'), false);
});

await run('parseSignInResponse classifies all Canvas roll-call states', () => {
  assert.equal(parseSignInResponse(200, null, '<div>签到成功</div>').status, 'SUCCESS');
  assert.equal(parseSignInResponse(200, null, '<div>您已经签到，请勿重复</div>').status, 'ALREADY_SIGNED');
  assert.equal(parseSignInResponse(200, null, '<div>二维码已过期</div>').status, 'QR_EXPIRED');
  assert.equal(parseSignInResponse(302, 'https://iam.tongji.edu.cn/login', '').status, 'CREDENTIAL_EXPIRED');
  assert.equal(parseSignInResponse(200, null, '<div>您不在名单中</div>').status, 'NOT_ENROLLED');
});

await run('HTTP server serves Web UI, health check, and rejects invalid QR URL', async () => {
  const server = createBatchTjServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const health = await fetch(`http://127.0.0.1:${port}/api/health`).then(r => r.json());
    assert.equal(health.ok, true);

    const html = await fetch(`http://127.0.0.1:${port}/`).then(r => r.text());
    assert.ok(html.includes('BatchTJ Web'));

    const badSign = await fetch(`http://127.0.0.1:${port}/api/sign-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrUrl: 'https://example.com/bad', accounts: [{ id: '1', displayName: 'A', accessToken: 'x' }] })
    });
    assert.equal(badSign.status, 400);
  } finally {
    server.close();
  }
});

console.log(`\nAll ${passed} tests passed.`);

/**
 * 同济 Canvas 课堂批量扫码签到协议内核（Web 版）
 * 100% 兼容鸿蒙/安卓「同济绳网」与 BatchTJ Android/iOS JSON 格式。
 */

const COOKIE_NAME = '_canvas_middle_session';
const CANVAS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export function normalizeCanvasCookie(rawInput) {
  let text = String(rawInput || '').trim();
  if (!text) return '';

  const tokenQuery = /[?&](?:token|accessToken|cookie)=([^&\s]+)/i.exec(text);
  if (tokenQuery) {
    try {
      text = decodeURIComponent(tokenQuery[1]);
    } catch {
      text = tokenQuery[1];
    }
  }

  text = text.replace(/^Cookie\s*:\s*/i, '').trim();

  const cookieMatch = /_canvas_middle_session\s*=\s*([^;\s]+)/.exec(text);
  let value = cookieMatch ? cookieMatch[1] : text.split(';')[0].trim();
  if (value.startsWith(`${COOKIE_NAME}=`)) {
    value = value.slice(COOKIE_NAME.length + 1).trim();
  }

  if (value.includes('%25')) {
    value = value
      .replace(/%252B/gi, '%2B')
      .replace(/%252F/gi, '%2F')
      .replace(/%253D/gi, '%3D');
  }
  if (value.includes('+') || value.includes('/') || value.includes('=')) {
    value = value.replace(/\+/g, '%2B').replace(/\//g, '%2F').replace(/=/g, '%3D');
  }

  return value ? `${COOKIE_NAME}=${value}` : '';
}

export function validateCanvasQrUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const isTongji = host === 'tongji.edu.cn' || host.endsWith('.tongji.edu.cn');
    const lower = url.toLowerCase();
    const isSignPath =
      lower.includes('forscan') ||
      lower.includes('rollcall') ||
      lower.includes('checkin') ||
      lower.includes('sign');
    return isTongji && isSignPath;
  } catch {
    return false;
  }
}

export function parseSignInResponse(httpCode, locationHeader, htmlBody) {
  const loc = String(locationHeader || '').toLowerCase();
  if (
    httpCode >= 300 &&
    httpCode < 400 &&
    (loc.includes('iam.tongji') || loc.includes('ids.tongji') || loc.includes('login'))
  ) {
    return {
      status: 'CREDENTIAL_EXPIRED',
      label: '凭证失效',
      positive: false,
      detail: '登录态已过期，请重新登录更新 Cookie'
    };
  }

  const body = String(htmlBody || '');
  const lower = body.toLowerCase();

  if (body.includes('签到成功') || body.includes('已成功签到')) {
    return { status: 'SUCCESS', label: '签到成功', positive: true, detail: '签到成功' };
  }
  if (
    body.includes('已经签到') ||
    body.includes('已签到') ||
    body.includes('重复签到') ||
    body.includes('请勿重复')
  ) {
    return { status: 'ALREADY_SIGNED', label: '已签到', positive: true, detail: '此前已完成签到' };
  }
  if (
    body.includes('二维码已过期') ||
    body.includes('过期') ||
    body.includes('失效') ||
    body.includes('超时')
  ) {
    return { status: 'QR_EXPIRED', label: '二维码过期', positive: false, detail: '二维码已过期，请扫新码' };
  }
  if (
    body.includes('未选') ||
    body.includes('不在名单') ||
    body.includes('无权限') ||
    body.includes('不是该课程')
  ) {
    return { status: 'NOT_ENROLLED', label: '未选该课', positive: false, detail: '该账号未选修此课程' };
  }
  if (
    lower.includes('iam.tongji.edu.cn') ||
    lower.includes('ids.tongji.edu.cn') ||
    body.includes('统一身份认证') ||
    httpCode === 401
  ) {
    return { status: 'CREDENTIAL_EXPIRED', label: '凭证失效', positive: false, detail: '凭证已失效，需重新登录' };
  }
  if (httpCode >= 200 && httpCode < 300 && body.trim()) {
    return {
      status: 'FAILED',
      label: '签到失败',
      positive: false,
      detail: `响应未包含明确成功提示 (HTTP ${httpCode})`
    };
  }
  return {
    status: 'FAILED',
    label: '签到失败',
    positive: false,
    detail: `请求异常 (HTTP ${httpCode})`
  };
}

export async function signOneAccount(account, qrUrl, fetchImpl = fetch) {
  const cookie = normalizeCanvasCookie(account.accessToken);
  if (!cookie) {
    return {
      accountId: account.id,
      displayName: account.displayName,
      status: 'CREDENTIAL_EXPIRED',
      label: '凭证为空',
      positive: false,
      detail: '无效的 _canvas_middle_session',
      httpCode: 0
    };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const resp = await fetchImpl(qrUrl.trim(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        Cookie: cookie,
        'User-Agent': CANVAS_UA,
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8'
      }
    });
    clearTimeout(timer);
    const body = await resp.text();
    const parsed = parseSignInResponse(resp.status, resp.headers.get('location'), body);
    return {
      accountId: account.id,
      displayName: account.displayName,
      ...parsed,
      httpCode: resp.status
    };
  } catch (err) {
    return {
      accountId: account.id,
      displayName: account.displayName,
      status: 'NETWORK_ERROR',
      label: '网络异常',
      positive: false,
      detail: `网络请求失败：${err?.message || '请检查网络连接'}`,
      httpCode: 0
    };
  }
}

export async function verifyCanvasCookie(rawCookie, fetchImpl = fetch) {
  const cookie = normalizeCanvasCookie(rawCookie);
  if (!cookie) {
    return { ok: false, message: '无效的 Cookie 格式' };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const resp = await fetchImpl('https://courses.tongji.edu.cn/api/users/current', {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        Cookie: cookie,
        'User-Agent': CANVAS_UA,
        Accept: 'application/json'
      }
    });
    clearTimeout(timer);
    if (resp.status >= 200 && resp.status < 300) {
      const text = await resp.text();
      try {
        const obj = JSON.parse(text);
        const name = obj.name || '';
        const userNo = obj.user_no || '';
        if (name) {
          return { ok: true, message: userNo ? `${name} (${userNo})` : name, name, userNo };
        }
      } catch {
        // ignore JSON parse fallback
      }
      return { ok: true, message: '凭证有效' };
    }
    return { ok: false, message: `凭证已失效 (HTTP ${resp.status})` };
  } catch (err) {
    return { ok: false, message: `校验失败：${err?.message || '网络异常'}` };
  }
}

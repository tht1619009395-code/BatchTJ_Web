const STORAGE_ACCOUNTS = 'batchtj_web_accounts_v1';
const STORAGE_HISTORY = 'batchtj_web_history_v1';
const STORAGE_THEME = 'batchtj_web_theme_v1';

let accounts = loadJson(STORAGE_ACCOUNTS, []);
let historyList = loadJson(STORAGE_HISTORY, []);
let activeGroup = '全部';
let searchQuery = '';
let lastQrUrl = '';
let lastResults = [];
let cameraStream = null;
let scanRafId = null;

const $ = id => document.getElementById(id);

function apiUrl(pathname) {
  const qs = window.location.search || '';
  return qs ? `${pathname}${qs}` : pathname;
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveAccounts() {
  accounts.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  localStorage.setItem(STORAGE_ACCOUNTS, JSON.stringify(accounts));
  renderAccounts();
}

function saveHistory() {
  historyList = historyList.slice(0, 50);
  localStorage.setItem(STORAGE_HISTORY, JSON.stringify(historyList));
  renderHistory();
}

let toastTimer = null;
function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

function normalizeCookieClient(raw) {
  let text = String(raw || '').trim();
  if (!text) return '';
  const mQ = /[?&](?:token|accessToken|cookie)=([^&\s]+)/i.exec(text);
  if (mQ) {
    try { text = decodeURIComponent(mQ[1]); } catch { text = mQ[1]; }
  }
  text = text.replace(/^Cookie\s*:\s*/i, '').trim();
  const mC = /_canvas_middle_session\s*=\s*([^;\s]+)/.exec(text);
  let val = mC ? mC[1] : text.split(';')[0].trim();
  if (val.startsWith('_canvas_middle_session=')) val = val.slice('_canvas_middle_session='.length).trim();
  if (val.includes('%25')) {
    val = val.replace(/%252B/gi, '%2B').replace(/%252F/gi, '%2F').replace(/%253D/gi, '%3D');
  }
  if (/[+/=]/.test(val)) {
    val = val.replace(/\+/g, '%2B').replace(/\//g, '%2F').replace(/=/g, '%3D');
  }
  return val ? `_canvas_middle_session=${val}` : '';
}

function parseImportText(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return [];
  const out = [];
  const startIdx = text.search(/[\[{]/);
  if (startIdx >= 0) {
    try {
      const parsed = JSON.parse(text.slice(startIdx));
      const arr = Array.isArray(parsed) ? parsed : (parsed.users || parsed.accounts || []);
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if (!item || typeof item !== 'object') continue;
        const token = normalizeCookieClient(item.accessToken || item.cookie || '');
        if (!token) continue;
        out.push({
          id: crypto.randomUUID ? crypto.randomUUID() : `acc_${Date.now()}_${i}`,
          displayName: String(item.displayName || item.name || `账号 ${i + 1}`).trim(),
          accessToken: token,
          groupName: String(item.groupName || '默认分组').trim() || '默认分组',
          selected: true,
          pinned: Boolean(item.pinned)
        });
      }
    } catch {
      // fallback to single cookie
    }
  }
  if (out.length === 0) {
    const single = normalizeCookieClient(text);
    if (single) {
      out.push({
        id: crypto.randomUUID ? crypto.randomUUID() : `acc_${Date.now()}`,
        displayName: '导入账号',
        accessToken: single,
        groupName: '默认分组',
        selected: true,
        pinned: false
      });
    }
  }
  return out;
}

// === 主题切换 ===
function applyTheme(mode) {
  localStorage.setItem(STORAGE_THEME, mode);
  const resolved = mode === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : mode;
  document.documentElement.setAttribute('data-theme', resolved);
  document.querySelectorAll('#themeSwitcher button').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.theme === mode);
  });
}

// === 渲染账号列表 ===
function renderAccounts() {
  const selectedCount = accounts.filter(a => a.selected).length;
  $('accountStatsBadge').textContent = `${selectedCount} / ${accounts.length} 已选`;
  $('btnRunSign').textContent = `一键批量签到 (${selectedCount})`;

  const groups = ['全部', ...new Set(accounts.map(a => a.groupName || '默认分组'))];
  if (!groups.includes(activeGroup)) activeGroup = '全部';
  const groupBar = $('groupFilterBar');
  groupBar.innerHTML = '';
  groups.forEach(g => {
    const btn = document.createElement('button');
    btn.className = `chip ${g === activeGroup ? 'active' : ''}`;
    btn.textContent = g;
    btn.onclick = () => {
      activeGroup = g;
      renderAccounts();
    };
    groupBar.appendChild(btn);
  });

  const q = searchQuery.trim().toLowerCase();
  const visible = accounts.filter(a => {
    const matchGroup = activeGroup === '全部' || (a.groupName || '默认分组') === activeGroup;
    const matchSearch = !q || a.displayName.toLowerCase().includes(q) || (a.groupName || '').toLowerCase().includes(q);
    return matchGroup && matchSearch;
  });

  const listEl = $('accountList');
  if (visible.length === 0) {
    listEl.innerHTML = `<div class="empty-state">暂无签到账号<br/>点击右上角 <strong>导入 JSON</strong> 可一键导入「同济绳网」或 BatchTJ 账号</div>`;
    return;
  }

  listEl.innerHTML = '';
  visible.forEach(acc => {
    const item = document.createElement('div');
    item.className = 'account-item';
    item.innerHTML = `
      <div class="account-top">
        <input type="checkbox" ${acc.selected ? 'checked' : ''} />
        <div class="account-meta">
          <div class="account-name-row">
            <span class="account-name"></span>
            ${acc.pinned ? '<span class="tag">置顶</span>' : ''}
            <span class="tag">${escapeHtml(acc.groupName || '默认分组')}</span>
          </div>
          <div class="account-token">${escapeHtml(acc.accessToken.slice(0, 44))}…</div>
        </div>
      </div>
      <div class="account-actions">
        <button class="pill-action ok" data-act="verify">校验有效</button>
        <button class="pill-action ${acc.pinned ? 'accent' : ''}" data-act="pin">${acc.pinned ? '取消置顶' : '置顶'}</button>
        <button class="pill-action danger" data-act="delete">删除</button>
      </div>
    `;
    item.querySelector('.account-name').textContent = acc.displayName;
    item.querySelector('input[type="checkbox"]').onchange = e => {
      acc.selected = e.target.checked;
      saveAccounts();
    };
    item.querySelector('[data-act="verify"]').onclick = () => verifySingleAccount(acc);
    item.querySelector('[data-act="pin"]').onclick = () => {
      acc.pinned = !acc.pinned;
      saveAccounts();
    };
    item.querySelector('[data-act="delete"]').onclick = () => {
      accounts = accounts.filter(a => a.id !== acc.id);
      saveAccounts();
    };
    listEl.appendChild(item);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

async function verifySingleAccount(acc) {
  showToast(`正在校验 ${acc.displayName}…`);
  try {
    const resp = await fetch(apiUrl('/api/verify'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: acc.accessToken })
    });
    const data = await resp.json();
    showToast(`${acc.displayName}：${data.ok ? '有效 · ' : ''}${data.message}`);
  } catch (err) {
    showToast(`校验失败：${err.message}`);
  }
}

// === 批量签到 ===
async function runBatchSign(qrUrl, targets, isRetry = false) {
  const url = String(qrUrl || '').trim();
  if (!url) {
    showToast('请先扫码、上传二维码图或粘贴签到链接');
    return;
  }
  if (!targets || targets.length === 0) {
    showToast('请至少勾选一个签到账号');
    return;
  }

  lastQrUrl = url;
  $('qrUrlInput').value = url;
  $('resultSection').classList.remove('hidden');
  $('resultSummaryText').textContent = `正在并发为 ${targets.length} 个账号签到…`;
  $('resultProgressFill').style.width = '20%';
  $('btnRetryFailed').classList.add('hidden');
  $('btnRunSign').disabled = true;

  try {
    const resp = await fetch(apiUrl('/api/sign-batch'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrUrl: url, accounts: targets })
    });
    const data = await resp.json();
    if (!resp.ok || !data.ok) {
      showToast(data.message || '签到请求失败');
      $('resultSummaryText').textContent = data.message || '签到失败';
      $('resultProgressFill').style.width = '0%';
      return;
    }

    if (isRetry && lastResults.length > 0) {
      const map = new Map(data.results.map(r => [r.accountId, r]));
      lastResults = lastResults.map(prev => map.get(prev.accountId) || prev);
    } else {
      lastResults = data.results;
    }

    const okCount = lastResults.filter(r => r.positive).length;
    const total = lastResults.length;
    $('resultSummaryText').textContent = `批量签到完成：成功 ${okCount} / 共 ${total}`;
    $('resultProgressFill').style.width = `${total > 0 ? Math.round((okCount / total) * 100) : 0}%`;

    const failedIds = new Set(lastResults.filter(r => !r.positive).map(r => r.accountId));
    const retryBtn = $('btnRetryFailed');
    if (failedIds.size > 0) {
      retryBtn.textContent = `仅补签失败 (${failedIds.size})`;
      retryBtn.classList.remove('hidden');
    } else {
      retryBtn.classList.add('hidden');
    }

    renderResults(lastResults);
    historyList.unshift({
      id: `his_${Date.now()}`,
      time: new Date().toLocaleString('zh-CN', { hour12: false }),
      summary: `成功 ${okCount} / ${total}`,
      ok: okCount === total
    });
    saveHistory();
  } catch (err) {
    showToast(`请求异常：${err.message}`);
  } finally {
    $('btnRunSign').disabled = false;
  }
}

function renderResults(results) {
  const list = $('resultList');
  list.innerHTML = '';
  results.forEach(r => {
    const row = document.createElement('div');
    row.className = 'result-row';
    row.innerHTML = `
      <div>
        <div class="account-name">${escapeHtml(r.displayName)}</div>
        <div class="result-detail">${escapeHtml(r.detail || '')}</div>
      </div>
      <span class="status-pill ${r.positive ? 'ok' : 'fail'}">${escapeHtml(r.label)}</span>
    `;
    list.appendChild(row);
  });
}

function renderHistory() {
  $('historyCountBadge').textContent = `${historyList.length} 条`;
  const el = $('historyList');
  if (historyList.length === 0) {
    el.innerHTML = '<div class="empty-state">暂无签到记录</div>';
    return;
  }
  el.innerHTML = '';
  historyList.slice(0, 12).forEach(rec => {
    const row = document.createElement('div');
    row.className = 'history-row';
    row.innerHTML = `
      <div>
        <div class="account-name">${escapeHtml(rec.summary)}</div>
        <div class="history-time">${escapeHtml(rec.time)}</div>
      </div>
      <span class="status-pill ${rec.ok ? 'ok' : 'fail'}">${rec.ok ? '全部成功' : '部分失败'}</span>
    `;
    el.appendChild(row);
  });
}

// === 二维码识别（原生 BarcodeDetector + jsQR 兜底） ===
async function decodeQrFromImageSource(source, width, height) {
  if ('BarcodeDetector' in window) {
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(source);
      if (codes && codes.length > 0 && codes[0].rawValue) {
        return codes[0].rawValue;
      }
    } catch {
      // fallback to jsQR
    }
  }
  if (typeof window.jsQR === 'function' && width > 0 && height > 0) {
    const canvas = $('qrCanvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);
    const hit = window.jsQR(imgData.data, width, height);
    if (hit && hit.data) return hit.data;
  }
  return '';
}

async function handleImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const img = new Image();
  const objUrl = URL.createObjectURL(file);
  img.onload = async () => {
    URL.revokeObjectURL(objUrl);
    const raw = await decodeQrFromImageSource(img, img.naturalWidth, img.naturalHeight);
    if (raw) {
      showToast('已识别二维码，正在发起批量签到…');
      const selected = accounts.filter(a => a.selected);
      runBatchSign(raw, selected, false);
    } else {
      showToast('未在图片中识别到二维码，请换一张清晰截图');
    }
  };
  img.src = objUrl;
}

function stopCamera() {
  if (scanRafId) cancelAnimationFrame(scanRafId);
  scanRafId = null;
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
  }
  $('cameraBox').classList.add('hidden');
  $('btnToggleCamera').textContent = '开启摄像头';
}

async function toggleCamera() {
  if (cameraStream) {
    stopCamera();
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    });
    const video = $('cameraVideo');
    video.srcObject = cameraStream;
    await video.play();
    $('cameraBox').classList.remove('hidden');
    $('btnToggleCamera').textContent = '关闭摄像头';

    let lastTick = 0;
    const loop = async ts => {
      if (!cameraStream) return;
      if (ts - lastTick > 350 && video.readyState >= 2) {
        lastTick = ts;
        const raw = await decodeQrFromImageSource(video, video.videoWidth, video.videoHeight);
        if (raw && raw.toLowerCase().includes('tongji.edu.cn')) {
          stopCamera();
          showToast('扫码成功，正在并发批量签到…');
          runBatchSign(raw, accounts.filter(a => a.selected), false);
          return;
        }
      }
      scanRafId = requestAnimationFrame(loop);
    };
    scanRafId = requestAnimationFrame(loop);
  } catch (err) {
    showToast(`无法开启摄像头：${err.message}`);
  }
}

// === 事件绑定 ===
function init() {
  applyTheme(localStorage.getItem(STORAGE_THEME) || 'system');
  document.querySelectorAll('#themeSwitcher button').forEach(btn => {
    btn.onclick = () => applyTheme(btn.dataset.theme);
  });

  $('accountSearch').oninput = e => {
    searchQuery = e.target.value;
    renderAccounts();
  };

  $('btnSelectAll').onclick = () => {
    accounts.forEach(a => (a.selected = true));
    saveAccounts();
  };
  $('btnDeselectAll').onclick = () => {
    accounts.forEach(a => (a.selected = false));
    saveAccounts();
  };
  $('btnVerifySelected').onclick = async () => {
    const selected = accounts.filter(a => a.selected);
    if (selected.length === 0) return showToast('请先勾选账号');
    showToast(`正在批量校验 ${selected.length} 个账号…`);
    let ok = 0;
    await Promise.all(selected.map(async acc => {
      try {
        const resp = await fetch(apiUrl('/api/verify'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken: acc.accessToken })
        });
        const data = await resp.json();
        if (data.ok) ok++;
      } catch {}
    }));
    showToast(`校验完成：${ok} / ${selected.length} 个账号有效`);
  };

  $('btnAddAccount').onclick = () => $('addModal').classList.remove('hidden');
  $('btnImportJson').onclick = () => $('importModal').classList.remove('hidden');

  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.onclick = () => $(btn.dataset.close).classList.add('hidden');
  });

  $('btnConfirmAdd').onclick = () => {
    const name = $('inputDisplayName').value.trim();
    const group = $('inputGroupName').value.trim() || '默认分组';
    const token = normalizeCookieClient($('inputAccessToken').value);
    if (!name || !token) return showToast('请填写备注名称和有效 Cookie');
    const existingIdx = accounts.findIndex(a => a.accessToken === token);
    const entry = {
      id: existingIdx >= 0 ? accounts[existingIdx].id : (crypto.randomUUID ? crypto.randomUUID() : `acc_${Date.now()}`),
      displayName: name,
      groupName: group,
      accessToken: token,
      selected: true,
      pinned: existingIdx >= 0 ? accounts[existingIdx].pinned : false
    };
    if (existingIdx >= 0) accounts[existingIdx] = entry;
    else accounts.push(entry);
    $('inputDisplayName').value = '';
    $('inputAccessToken').value = '';
    $('addModal').classList.add('hidden');
    saveAccounts();
    showToast('已保存账号');
  };

  $('btnConfirmImport').onclick = () => {
    const parsed = parseImportText($('inputImportRaw').value);
    if (parsed.length === 0) return showToast('未识别到有效的 BatchTJ JSON 或 Cookie');
    const existingTokens = new Set(accounts.map(a => a.accessToken));
    let added = 0;
    parsed.forEach(item => {
      if (!existingTokens.has(item.accessToken)) {
        existingTokens.add(item.accessToken);
        accounts.push(item);
        added++;
      }
    });
    $('inputImportRaw').value = '';
    $('importModal').classList.add('hidden');
    saveAccounts();
    showToast(added > 0 ? `成功导入 ${added} 个新账号` : '账号均已存在，未重复添加');
  };

  $('btnExportJson').onclick = async () => {
    const payload = JSON.stringify({
      users: accounts.map(a => ({ displayName: a.displayName, accessToken: a.accessToken, groupName: a.groupName }))
    }, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      showToast(`已复制 ${accounts.length} 个账号的 BatchTJ JSON 至剪贴板`);
    } catch {
      const blob = new Blob([payload], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'BatchTJ_Accounts.json';
      a.click();
      showToast('已下载 BatchTJ_Accounts.json');
    }
  };

  $('btnToggleCamera').onclick = toggleCamera;
  $('qrFileInput').onchange = e => {
    if (e.target.files && e.target.files[0]) handleImageFile(e.target.files[0]);
    e.target.value = '';
  };

  const dz = $('dropZone');
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('dragover'); };
  dz.ondragleave = () => dz.classList.remove('dragover');
  dz.ondrop = e => {
    e.preventDefault();
    dz.classList.remove('dragover');
    if (e.dataTransfer?.files?.[0]) handleImageFile(e.dataTransfer.files[0]);
  };

  window.addEventListener('paste', e => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        handleImageFile(item.getAsFile());
        break;
      }
    }
  });

  $('btnRunSign').onclick = () => {
    runBatchSign($('qrUrlInput').value, accounts.filter(a => a.selected), false);
  };

  $('btnRetryFailed').onclick = () => {
    const failedIds = new Set(lastResults.filter(r => !r.positive).map(r => r.accountId));
    const failedTargets = accounts.filter(a => failedIds.has(a.id));
    runBatchSign(lastQrUrl, failedTargets, true);
  };

  $('btnClearHistory').onclick = () => {
    historyList = [];
    saveHistory();
    showToast('已清空签到历史');
  };

  renderAccounts();
  renderHistory();
}

init();

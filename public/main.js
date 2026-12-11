'use strict';

const MAX_SACKS = 20;
const healthStatus = document.getElementById('healthStatus');
const welcomeTitle = document.getElementById('welcomeTitle');
const welcomeSubtitle = document.getElementById('welcomeSubtitle');
const message = document.getElementById('message');
const refreshButton = document.getElementById('refreshButton');
const autoRefresh = document.getElementById('autoRefresh');
const containerRows = document.getElementById('containerRows');
const containerEmpty = document.getElementById('containerEmpty');
const containerCountLabel = document.getElementById('containerCountLabel');
const apkPendingList = document.getElementById('apkPendingList');
const apkPendingEmpty = document.getElementById('apkPendingEmpty');
const activityList = document.getElementById('activityList');
const activityEmpty = document.getElementById('activityEmpty');
const activityLabel = document.getElementById('activityLabel');
let timer = null;

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  let body;
  try { body = await response.json(); } catch { throw new Error(`Respons tidak valid (${response.status})`); }
  if (!response.ok || body.ok === false) throw new Error(body.error || `Permintaan gagal (${response.status})`);
  return body;
}

function formatKg(value) {
  if (value === null || value === undefined || value === '') return '0,00';
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : String(value);
}

function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString('id-ID') : String(value ?? '0');
}

function setText(id, text) {
  const element = document.getElementById(id);
  if (element) element.textContent = text;
}

async function loadSession() {
  try {
    const body = await request('/api/session');
    if (body.loggedIn) {
      welcomeTitle.textContent = `Selamat datang, ${body.userId}`;
    }
  } catch { /* abaikan */ }
}

async function loadHealth() {
  try {
    const health = await request('/api/health');
    const ok = health.ok === true && health.database === 'connected';
    healthStatus.textContent = ok ? 'DB terhubung' : 'DB bermasalah';
    healthStatus.className = `status ${ok ? 'status--ok' : 'status--error'}`;
  } catch {
    healthStatus.textContent = 'API tidak terjangkau';
    healthStatus.className = 'status status--error';
  }
}

function renderContainers(containers, sacksByPallet, standardByPallet, activePallet) {
  containers = [...containers].sort((a, b) => {
    if (a.ContainerNo === activePallet) return -1;
    if (b.ContainerNo === activePallet) return 1;
    return String(a.ContainerNo).localeCompare(String(b.ContainerNo));
  });
  containerCountLabel.textContent = `${containers.length} container`;
  containerEmpty.hidden = containers.length > 0;
  containerRows.innerHTML = containers.map((item) => {
    const sacks = Number(sacksByPallet[item.ContainerNo] || 0);
    const standard = Number(standardByPallet[item.ContainerNo] || 0);
    const shownSacks = Math.min(sacks, MAX_SACKS);
    const awalPercent = Math.min(Math.round((shownSacks / MAX_SACKS) * 100), 100);
    // Arrival check selesai bila 20/20 karung sudah terisi Standard (atau flag DB sudah 1).
    const done = standard >= MAX_SACKS || Number(item.IsArrivalCheck) === 1;
    const shownStandard = done ? MAX_SACKS : standard;
    const acheckPercent = Math.min(Math.round((shownStandard / MAX_SACKS) * 100), 100);
    const isActive = Number(item.IsActive) === 1;
    return `<tr>
      <td><strong>${escapeHtml(item.ContainerNo)}</strong></td>
      <td class="center">${formatKg(item.BeratAwal)}</td>
      <td>
        <div class="progress">
          <div class="progress-track"><div class="progress-fill ${shownSacks >= MAX_SACKS ? 'is-done' : ''}" style="width:${awalPercent}%"></div></div>
          <span class="progress-text">${shownSacks}/${MAX_SACKS}</span>
        </div>
      </td>
      <td>
        <div class="progress">
          <div class="progress-track"><div class="progress-fill ${done ? 'is-done' : ''}" style="width:${acheckPercent}%"></div></div>
          <span class="progress-text">${shownStandard}/${MAX_SACKS}</span>
        </div>
      </td>
      <td class="center">${done ? '<span class="active-badge">Selesai</span>' : '<span class="pending-badge">Belum</span>'}</td>
      <td class="center">${isActive ? '<span class="active-badge">Aktif</span>' : '—'}</td>
    </tr>`;
  }).join('');
}

function renderApkPending(list) {
  const pending = list.filter((item) => Number(item.IsApproved) !== 1);
  apkPendingEmpty.hidden = pending.length > 0;
  apkPendingList.innerHTML = pending.slice(0, 8).map((item) => `<li>
    <div class="item-main">
      <div class="item-title">${escapeHtml(item.PalletNo)}</div>
      <div class="item-sub">${escapeHtml(item.UserID)} · ${escapeHtml(item.UpdateTime || item.Addtime || '')}</div>
    </div>
    <span class="pending-badge">Menunggu</span>
  </li>`).join('');
  if (pending.length > 8) {
    apkPendingList.innerHTML += `<li><div class="item-sub">… dan ${pending.length - 8} lainnya</div></li>`;
  }
}

function renderActivity(records) {
  activityLabel.textContent = records.length ? `${records.length} terbaru` : '';
  activityEmpty.hidden = records.length > 0;
  activityList.innerHTML = records.map((item) => `<li>
    <div class="item-main">
      <div class="item-title">${escapeHtml(item.PalletNo)} · Karung ${escapeHtml(item.SackNo)}</div>
      <div class="item-sub">${escapeHtml(item.UserID)} · ${escapeHtml(item.UpdateTime || item.Addtime || '')}</div>
    </div>
  </li>`).join('');
}

async function loadDashboard() {
  message.textContent = '';
  try {
    const containersBody = await request('/api/containers');
    const containers = containersBody.containers || [];
    const activePallet = containersBody.active ? containersBody.active.ContainerNo : null;

    const sacksByPallet = {};
    const standardByPallet = {};
    let totalWeight = 0;
    let totalSacks = 0;
    for (const item of containers) {
      sacksByPallet[item.ContainerNo] = 0;
      standardByPallet[item.ContainerNo] = 0;
      if (item.BeratAwal !== null && item.BeratAwal !== undefined) totalWeight += Number(item.BeratAwal) || 0;
    }

    const recordsBody = await request('/api/arrival-checks?limit=5000');
    const records = recordsBody.records || [];
    for (const record of records) {
      if (sacksByPallet[record.PalletNo] !== undefined) sacksByPallet[record.PalletNo] += 1;
      // Standard terisi bila Qty dan Kg Neto sama-sama ada.
      if (standardByPallet[record.PalletNo] !== undefined
        && record.ngNetoQty !== null && record.ngNetoQty !== undefined
        && record.ngNetoKg !== null && record.ngNetoKg !== undefined) {
        standardByPallet[record.PalletNo] += 1;
      }
      totalSacks += 1;
    }

    const done = containers.filter((item) => Number(item.IsArrivalCheck) === 1
      || Number(standardByPallet[item.ContainerNo] || 0) >= MAX_SACKS).length;
    const active = containers.filter((item) => Number(item.IsActive) === 1).length;

    setText('kpiContainers', formatNumber(containers.length));
    setText('kpiActive', formatNumber(active));
    setText('kpiDone', formatNumber(done));
    setText('kpiPending', formatNumber(containers.length - done));
    setText('kpiWeight', formatKg(totalWeight));
    setText('kpiWeightSub', `dari ${formatNumber(totalSacks)} karung tercatat`);

    renderContainers(containers, sacksByPallet, standardByPallet, activePallet);
    renderActivity([...records].reverse());

    welcomeSubtitle.textContent = containers.length
      ? `${containers.length} container · ${done} selesai arrival check · ${totalSacks} karung tercatat`
      : 'Belum ada container di master. Tambahkan dulu di Master Containers.';

    try {
      const apkBody = await request('/api/container-apk');
      const apkList = apkBody.containers || [];
      const pendingCount = apkList.filter((item) => Number(item.IsApproved) !== 1).length;
      setText('kpiApkPending', formatNumber(pendingCount));
      renderApkPending(apkList);
    } catch (error) {
      setText('kpiApkPending', '—');
      apkPendingEmpty.hidden = false;
      apkPendingEmpty.textContent = `Gagal memuat daftar container APK: ${error.message}`;
    }
  } catch (error) {
    message.textContent = `Gagal memuat ringkasan gudang: ${error.message}`;
    message.className = 'form-message error';
  }
}

async function refreshAll() {
  await Promise.all([loadHealth(), loadDashboard()]);
}

refreshButton.addEventListener('click', refreshAll);

autoRefresh.addEventListener('change', () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  if (autoRefresh.checked) {
    timer = setInterval(refreshAll, 30000);
  }
});

loadSession();
refreshAll();

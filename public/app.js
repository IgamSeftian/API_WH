'use strict';

const COLUMNS = [
  { key: 'PalletNo', label: 'Container No' },
  { key: 'SackNo', label: 'Karung', num: true },
  { key: 'UserID', label: 'User' },
  { key: 'Addtime', label: 'Dibuat' },
  { key: 'UpdateTime', label: 'Diperbarui' },
  { key: 'grossKg', label: 'Gross (kg)', num: true },
  { key: 'ngNetoQty', label: 'Neto Qty', num: true },
  { key: 'ngNetoKg', label: 'Neto (kg)', num: true },
  { key: 'ngMgQty', label: 'Mech.Dmg Qty', num: true },
  { key: 'ngMgKg', label: 'Mech.Dmg (kg)', num: true },
  { key: 'ngMfQty', label: 'Malform Qty', num: true },
  { key: 'ngMfKg', label: 'Malform (kg)', num: true },
  { key: 'ngDrQty', label: 'Dry Rot Qty', num: true },
  { key: 'ngDrKg', label: 'Dry Rot (kg)', num: true },
  { key: 'ngWrQty', label: 'Wet Rot Qty', num: true },
  { key: 'ngWrKg', label: 'Wet Rot (kg)', num: true },
  { key: 'ngIsQty', label: 'Insect Qty', num: true },
  { key: 'ngIsKg', label: 'Insect (kg)', num: true },
  { key: 'ngScQty', label: 'Scabies Qty', num: true },
  { key: 'ngScKg', label: 'Scabies (kg)', num: true },
  { key: 'ngCrQty', label: 'Crack Qty', num: true },
  { key: 'ngCrKg', label: 'Crack (kg)', num: true },
  { key: 'ngOsQty', label: 'Os Qty', num: true },
  { key: 'ngOsKg', label: 'Os (kg)', num: true },
  { key: 'ngUsQty', label: 'Us Qty', num: true },
  { key: 'ngUsKg', label: 'Us (kg)', num: true },
  { key: 'ngNemQty', label: 'Nem Qty', num: true },
  { key: 'ngNemKg', label: 'Nem (kg)', num: true },
];

const statusEl = document.getElementById('status');
const summaryEl = document.getElementById('summary');
const gridEl = document.getElementById('dataGrid');
const gridEmptyEl = document.getElementById('gridEmpty');
const photoPanel = document.getElementById('photoPanel');
const photoTitle = document.getElementById('photoTitle');
const photoSummary = document.getElementById('photoSummary');
const photoGrid = document.getElementById('photoGrid');
const photoEmpty = document.getElementById('photoEmpty');
const overlay = document.getElementById('overlay');
const overlayImage = document.getElementById('overlayImage');
const overlayCaption = document.getElementById('overlayCaption');
const filterForm = document.getElementById('filterForm');
const containerForm = document.getElementById('containerForm');
const containerNoInput = document.getElementById('containerNoInput');
const containerUser = document.getElementById('containerUser');
const containerStatus = document.getElementById('containerStatus');
const containerSave = document.getElementById('containerSave');
const containerDelete = document.getElementById('containerDelete');
const autoRefreshEl = document.getElementById('autoRefresh');
const resetBtn = document.getElementById('resetBtn');

const state = { records: [], selectedKey: null, timer: null };

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatValue(column, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (column.num) {
    const number = Number(value);
    if (Number.isFinite(number)) {
      // Kolom Kg selalu 2 desimal (24.7 -> 24,70); Qty tetap bilangan bulat.
      const decimals = /Kg$/.test(column.key)
        ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
        : undefined;
      return number.toLocaleString('id-ID', decimals);
    }
  }
  return String(value);
}

async function api(path) {
  const response = await window.ScanWHAuth.apiFetch(path, { headers: { Accept: 'application/json' } });
  let body = null;
  try {
    body = await response.json();
  } catch (error) {
    throw new Error(`Respons tidak valid (${response.status})`);
  }
  if (!response.ok || body.ok === false) {
    throw new Error(body.error || `Permintaan gagal (${response.status})`);
  }
  return body;
}

async function apiSend(path, payload) {
  const response = await window.ScanWHAuth.apiFetch(path, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let body = null;
  try {
    body = await response.json();
  } catch (error) {
    throw new Error(`Respons tidak valid (${response.status})`);
  }
  if (!response.ok || body.ok === false) {
    throw new Error(body.error || `Permintaan gagal (${response.status})`);
  }
  return body;
}

async function apiDelete(path) {
  const response = await window.ScanWHAuth.apiFetch(path, { method: 'DELETE', headers: { Accept: 'application/json' } });
  let body = null;
  try {
    body = await response.json();
  } catch (error) {
    throw new Error(`Respons tidak valid (${response.status})`);
  }
  if (!response.ok || body.ok === false) {
    throw new Error(body.error || `Permintaan gagal (${response.status})`);
  }
  return body;
}

function renderContainer(containers) {
  const list = Array.isArray(containers) ? containers.filter(Boolean) : (containers ? [containers] : []);
  if (!list.length) {
    containerStatus.textContent = 'Belum ada Container No aktif.';
    containerDelete.hidden = true;
    return;
  }
  containerDelete.hidden = false;
  containerStatus.innerHTML = `Aktif (${list.length}): `
    + list.map((item) => `<strong>${escapeHtml(item.ContainerNo)}</strong> (${escapeHtml(item.UserID)})`).join(', ');
}

async function loadContainer({ fillForm = false } = {}) {
  try {
    const body = await api('/api/container');
    const list = body.containers || (body.container ? [body.container] : []);
    renderContainer(list);
    if (fillForm && list.length) {
      containerNoInput.value = list[0].ContainerNo;
      containerUser.value = list[0].UserID;
    }
  } catch (error) {
    containerStatus.textContent = `Gagal memuat Container No: ${error.message}`;
  }
}

containerNoInput.addEventListener('input', () => {
  containerNoInput.value = containerNoInput.value.toUpperCase();
});

containerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const containerNo = containerNoInput.value.trim().toUpperCase();
  const userId = containerUser.value.trim();
  if (!containerNo) {
    containerStatus.textContent = 'Container No wajib diisi.';
    containerNoInput.focus();
    return;
  }
  if (!userId) {
    containerStatus.textContent = 'User wajib diisi.';
    containerUser.focus();
    return;
  }
  containerSave.disabled = true;
  containerStatus.textContent = 'Menyimpan…';
  try {
    const body = await apiSend('/api/container', { ContainerNo: containerNo, UserID: userId });
    const list = body.containers || (body.container ? [body.container] : []);
    renderContainer(list);
    containerNoInput.value = list[0]?.ContainerNo || containerNo;
    localStorage.setItem('scanwh.containerUser', userId);
    loadRecords({ keepSelection: false });
  } catch (error) {
    containerStatus.textContent = `Gagal menyimpan: ${error.message}`;
  } finally {
    containerSave.disabled = false;
  }
});

containerDelete.addEventListener('click', async () => {
  if (!window.confirm('Nonaktifkan semua Container aktif? Data Arrival Check tidak ikut dihapus.')) return;
  containerDelete.disabled = true;
  containerStatus.textContent = 'Menghapus…';
  try {
    await apiDelete('/api/container');
    containerNoInput.value = '';
    renderContainer(null);
    containerStatus.textContent = 'Semua Container aktif berhasil dinonaktifkan.';
  } catch (error) {
    containerStatus.textContent = `Gagal menghapus: ${error.message}`;
  } finally {
    containerDelete.disabled = false;
  }
});

async function loadHealth() {
  try {
    await api('/api/health');
    statusEl.className = 'status status--ok';
    statusEl.textContent = 'Database terhubung';
  } catch (error) {
    statusEl.className = 'status status--error';
    statusEl.textContent = 'Database terputus';
  }
}

function recordKey(record) {
  return `${record.PalletNo}#${record.SackNo}`;
}

function renderGrid() {
  const thead = gridEl.querySelector('thead');
  const tbody = gridEl.querySelector('tbody');
  thead.innerHTML = `<tr>${COLUMNS.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('')}</tr>`;
  tbody.innerHTML = state.records
    .map((record) => {
      const key = recordKey(record);
      const cells = COLUMNS.map((column) => {
        const classes = [column.num ? 'num' : '', record[column.key] == null ? 'dim' : '']
          .filter(Boolean)
          .join(' ');
        return `<td class="${classes}">${escapeHtml(formatValue(column, record[column.key]))}</td>`;
      }).join('');
      return `<tr data-key="${escapeHtml(key)}" class="${key === state.selectedKey ? 'selected' : ''}">${cells}</tr>`;
    })
    .join('');
  gridEmptyEl.hidden = state.records.length > 0;
}

async function loadRecords({ keepSelection = true } = {}) {
  const params = new URLSearchParams();
  const palletNo = document.getElementById('palletNo').value.trim();
  const sackNo = document.getElementById('sackNo').value.trim();
  const limit = document.getElementById('limit').value.trim();
  if (palletNo) params.set('palletNo', palletNo);
  if (sackNo) params.set('sackNo', sackNo);
  if (limit) params.set('limit', limit);

  try {
    const body = await api(`/api/arrival-checks?${params.toString()}`);
    state.records = body.records || [];
    const stillExists = keepSelection
      && state.records.some((record) => recordKey(record) === state.selectedKey);
    if (!stillExists) {
      state.selectedKey = null;
      clearPhotos();
    }
    summaryEl.textContent = `${body.count ?? state.records.length} baris`;
    renderGrid();
    if (state.selectedKey) {
      const record = state.records.find((item) => recordKey(item) === state.selectedKey);
      if (record) loadPhotos(record);
    }
  } catch (error) {
    state.records = [];
    summaryEl.textContent = `Gagal memuat: ${error.message}`;
    renderGrid();
  }
}

function clearPhotos() {
  photoTitle.textContent = 'Foto';
  photoSummary.textContent = 'Pilih satu baris data untuk melihat foto.';
  photoGrid.innerHTML = '';
  photoEmpty.hidden = true;
}

function openOverlay(src, caption) {
  overlayImage.src = src;
  overlayImage.alt = caption;
  overlayCaption.textContent = caption;
  overlay.hidden = false;
}

overlay.addEventListener('click', () => {
  overlay.hidden = true;
  overlayImage.src = '';
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !overlay.hidden) {
    overlay.hidden = true;
    overlayImage.src = '';
  }
});

async function loadPhotos(record) {
  const palletNo = record.PalletNo;
  const sackNo = record.SackNo;
  photoTitle.textContent = `Foto — ${palletNo} / karung ${sackNo}`;
  photoSummary.textContent = 'Memuat foto…';
  photoGrid.innerHTML = '';
  photoEmpty.hidden = true;
  try {
    const body = await api(
      `/api/arrival-checks/${encodeURIComponent(palletNo)}/${encodeURIComponent(sackNo)}/photos`,
    );
    const photos = body.photos || [];
    photoSummary.textContent = `${photos.length} foto`;
    photoEmpty.hidden = photos.length > 0;
    photoGrid.innerHTML = photos.map((photo, index) => {
      const src = `data:${photo.Mime};base64,${photo.Base64}`;
      const caption = `${palletNo} / ${sackNo} — ${photo.Type}`;
      return `
        <figure class="photo-card" data-index="${index}">
          <img src="${src}" alt="${escapeHtml(caption)}" loading="lazy">
          <figcaption class="photo-meta">
            <div class="photo-type">${escapeHtml(photo.Type)}</div>
            <div class="photo-info">${escapeHtml(photo.Mime)} · ${escapeHtml(photo.UpdateTime || '')}</div>
          </figcaption>
        </figure>`;
    }).join('');
    photoGrid.querySelectorAll('.photo-card').forEach((card) => {
      card.addEventListener('click', () => {
        const photo = photos[Number(card.dataset.index)];
        const caption = `${palletNo} / ${sackNo} — ${photo.Type}`;
        openOverlay(`data:${photo.Mime};base64,${photo.Base64}`, caption);
      });
    });
  } catch (error) {
    photoSummary.textContent = `Gagal memuat foto: ${error.message}`;
  }
}

gridEl.querySelector('tbody').addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-key]');
  if (!row) return;
  const record = state.records.find((item) => recordKey(item) === row.dataset.key);
  if (!record) return;
  state.selectedKey = recordKey(record);
  gridEl.querySelectorAll('tbody tr').forEach((tr) => {
    tr.classList.toggle('selected', tr.dataset.key === state.selectedKey);
  });
  loadPhotos(record);
  photoPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

filterForm.addEventListener('submit', (event) => {
  event.preventDefault();
  state.selectedKey = null;
  clearPhotos();
  loadRecords({ keepSelection: false });
});

resetBtn.addEventListener('click', () => {
  document.getElementById('palletNo').value = '';
  document.getElementById('sackNo').value = '';
  document.getElementById('limit').value = '500';
  state.selectedKey = null;
  clearPhotos();
  loadRecords({ keepSelection: false });
});

autoRefreshEl.addEventListener('change', () => {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  if (autoRefreshEl.checked) {
    state.timer = setInterval(() => {
      loadHealth();
      loadRecords();
    }, 10000);
  }
});

containerUser.value = localStorage.getItem('scanwh.containerUser') || '';
loadHealth();
loadContainer({ fillForm: true });
loadRecords({ keepSelection: false });
setInterval(loadHealth, 30000);

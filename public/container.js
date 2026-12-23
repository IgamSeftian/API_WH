'use strict';

const form = document.getElementById('containerForm');
const containerNoInput = document.getElementById('containerNo');
const userIdInput = document.getElementById('userId');
const formTitle = document.getElementById('formTitle');
const saveButton = document.getElementById('saveButton');
const cancelButton = document.getElementById('cancelButton');
const activeLabel = document.getElementById('activeLabel');
const countLabel = document.getElementById('countLabel');
const rowsElement = document.getElementById('containerRows');
const emptyState = document.getElementById('emptyState');
const message = document.getElementById('message');
const addButton = document.getElementById('addButton');
const containerModal = document.getElementById('containerModal');
const modalClose = document.getElementById('modalClose');
const detailPanel = document.getElementById('detailPanel');
const detailTitle = document.getElementById('detailTitle');
const detailSummary = document.getElementById('detailSummary');
const detailHead = document.getElementById('detailHead');
const detailRows = document.getElementById('detailRows');
const detailEmpty = document.getElementById('detailEmpty');
const detailClose = document.getElementById('detailClose');
const photoViewer = document.getElementById('photoViewer');
const photoViewerTitle = document.getElementById('photoViewerTitle');
const photoViewerMessage = document.getElementById('photoViewerMessage');
const photoViewerImage = document.getElementById('photoViewerImage');
const photoViewerClose = document.getElementById('photoViewerClose');
let containers = [];
let editingNo = null;
let detailContainerNo = null;
let sessionUserId = '';
const photoCache = new Map();

const PHOTO_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2ZM8.5 13.5l2.5 3 3.5-4.5 4.5 6H5l3.5-4.5Z"/></svg>';
const DOWNLOAD_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3a1 1 0 0 1 1 1v9.59l3.3-3.3a1 1 0 1 1 1.4 1.42l-5 5a1 1 0 0 1-1.4 0l-5-5a1 1 0 1 1 1.4-1.42l3.3 3.3V4a1 1 0 0 1 1-1ZM5 19a1 1 0 0 1 1-1h12a1 1 0 1 1 0 2H6a1 1 0 0 1-1-1Z"/></svg>';

// Tipe KG/Qty pada record Arrival Check; key sama dengan Type foto.
const TYPE_DEFS = [
  { key: 'awal', label: 'Berat Awal', qtyField: null, kgField: 'grossKg' },
  { key: 'neto', label: 'Standard', qtyField: 'ngNetoQty', kgField: 'ngNetoKg' },
  { key: 'os', label: 'OVER SIZE', qtyField: 'ngOsQty', kgField: 'ngOsKg' },
  { key: 'us', label: 'UNDERSIZE', qtyField: 'ngUsQty', kgField: 'ngUsKg' },
  { key: 'dr', label: 'DRY ROT', qtyField: 'ngDrQty', kgField: 'ngDrKg' },
  { key: 'wr', label: 'WET ROT', qtyField: 'ngWrQty', kgField: 'ngWrKg' },
  { key: 'mg', label: 'MECH. DMG', qtyField: 'ngMgQty', kgField: 'ngMgKg' },
  { key: 'cr', label: 'CRACK', qtyField: 'ngCrQty', kgField: 'ngCrKg' },
  { key: 'mf', label: 'MALFORMATION', qtyField: 'ngMfQty', kgField: 'ngMfKg' },
  { key: 'sc', label: 'SCABIES', qtyField: 'ngScQty', kgField: 'ngScKg' },
  { key: 'nem', label: 'NEMATODE', qtyField: 'ngNemQty', kgField: 'ngNemKg' },
  { key: 'is', label: 'INSECT', qtyField: 'ngIsQty', kgField: 'ngIsKg' },
];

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

function showMessage(text, kind = '') {
  message.textContent = text;
  message.className = `form-message ${kind}`;
}

function formatQty(value) {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString('id-ID', { maximumFractionDigits: 0 })
    : String(value);
}

// Kg selalu 2 desimal: 24.7 -> 24,70.
function formatKg(value) {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : String(value);
}

function render() {
  const actives = containers.filter((item) => Number(item.IsActive) === 1);
  activeLabel.innerHTML = actives.length
    ? `Aktif (${actives.length}): ${actives.map((item) => `<strong>${escapeHtml(item.ContainerNo)}</strong>`).join(', ')}`
    : 'Belum ada container aktif';
  countLabel.textContent = `${containers.length} container`;
  emptyState.hidden = containers.length > 0;
  rowsElement.innerHTML = containers.map((item) => {
    const number = escapeHtml(item.ContainerNo);
    const isActive = Number(item.IsActive) === 1;
    return `<tr>
      <td><strong>${number}</strong></td>
      <td>${escapeHtml(item.UserID)}</td>
      <td>${escapeHtml(item.Addtime || '—')}</td>
      <td>${escapeHtml(item.UpdateTime || '—')}</td>
      <td class="num">${escapeHtml(formatKg(item.BeratAwal))}</td>
      <td>${Number(item.IsArrivalCheck) === 1 ? '<span class="active-badge">Sudah</span>' : '<span class="pending-badge">Belum</span>'}</td>
      <td>${isActive ? '<span class="active-badge">Aktif</span>' : '—'}</td>
      <td><div class="row-actions">
        <button type="button" class="btn" data-action="detail" data-no="${number}">Detail</button>
        <button type="button" class="btn" data-action="edit" data-no="${number}">Edit</button>
        <button type="button" class="icon-btn" data-action="download" data-no="${number}" title="Download" aria-label="Download">${DOWNLOAD_ICON}</button>
        ${isActive
          ? `<button type="button" class="btn" data-action="deactivate" data-no="${number}">Nonaktifkan</button>`
          : `<button type="button" class="btn btn--primary" data-action="activate" data-no="${number}">Jadikan Aktif</button>`}
        <button type="button" class="btn btn--danger" data-action="delete" data-no="${number}">Hapus</button>
      </div></td>
    </tr>`;
  }).join('');
}

async function loadContainers() {
  countLabel.textContent = 'Memuat…';
  try {
    const body = await request('/api/containers');
    containers = body.containers || [];
    render();
  } catch (error) {
    countLabel.textContent = 'Gagal memuat';
    showMessage(`Gagal mengambil daftar: ${error.message}`, 'error');
  }
}

// User / Operator di modal Tambah/Edit selalu nama user sesi login (tidak bisa diedit).
async function loadSessionUser() {
  try {
    const response = await fetch('/api/session', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    const body = await response.json();
    if (body && body.loggedIn) sessionUserId = body.userId || '';
  } catch {
    sessionUserId = '';
  }
}

async function openContainerModal(item = null) {
  if (!sessionUserId) await loadSessionUser();
  editingNo = item ? item.ContainerNo : null;
  form.reset();
  userIdInput.value = sessionUserId;
  if (item) {
    containerNoInput.value = item.ContainerNo;
    formTitle.textContent = `Edit ${item.ContainerNo}`;
    saveButton.textContent = 'Simpan Perubahan';
    cancelButton.hidden = false;
  } else {
    formTitle.textContent = 'Tambah Container';
    saveButton.textContent = 'Tambah';
    cancelButton.hidden = true;
  }
  containerModal.hidden = false;
  containerNoInput.focus();
}

function closeContainerModal() {
  containerModal.hidden = true;
  editingNo = null;
  form.reset();
  formTitle.textContent = 'Tambah Container';
  saveButton.textContent = 'Tambah';
  cancelButton.hidden = true;
}

containerNoInput.addEventListener('input', () => {
  containerNoInput.value = containerNoInput.value.toUpperCase();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const containerNo = containerNoInput.value.trim().toUpperCase();
  const userId = userIdInput.value.trim();
  if (!containerNo || !userId) return;
  saveButton.disabled = true;
  try {
    if (editingNo) {
      const body = await request(`/api/containers/${encodeURIComponent(editingNo)}`, {
        method: 'PUT', body: JSON.stringify({ ContainerNo: containerNo, UserID: userId }),
      });
      const updated = body.updated || {};
      const total = (updated.arrivalChecks || 0) + (updated.photos || 0)
        + (updated.optionalDefects || 0) + (updated.containerApk || 0);
      showMessage(
        containerNo !== editingNo && total > 0
          ? `Container diperbarui ke ${containerNo} (ikut dipindah: ${updated.arrivalChecks || 0} arrival check, `
            + `${updated.photos || 0} foto, ${updated.optionalDefects || 0} optional defect, ${updated.containerApk || 0} container APK).`
          : 'Container berhasil diperbarui.',
        'success',
      );
    } else {
      await request('/api/containers', {
        method: 'POST', body: JSON.stringify({ ContainerNo: containerNo, UserID: userId }),
      });
      showMessage('Container berhasil ditambahkan.', 'success');
    }
    closeContainerModal();
    await loadContainers();
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    saveButton.disabled = false;
  }
});

addButton.addEventListener('click', () => openContainerModal());
modalClose.addEventListener('click', closeContainerModal);
cancelButton.addEventListener('click', closeContainerModal);
containerModal.addEventListener('click', (event) => {
  if (event.target === containerModal) closeContainerModal();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !containerModal.hidden) closeContainerModal();
});
document.getElementById('refreshButton').addEventListener('click', async () => {
  await loadContainers();
  // Card Detail Container yang sedang terbuka ikut dimuat ulang.
  if (detailContainerNo) await openDetail({ ContainerNo: detailContainerNo });
});

function hidePhotoViewer() {
  photoViewer.hidden = true;
  photoViewerTitle.textContent = '';
  photoViewerMessage.textContent = '';
  photoViewerMessage.hidden = true;
  photoViewerImage.src = '';
  photoViewerImage.alt = '';
  photoViewerImage.hidden = true;
}

function closeDetail() {
  detailContainerNo = null;
  detailPanel.hidden = true;
  photoCache.clear();
  hidePhotoViewer();
}

// Kolom child grid per tipe: Berat Awal (Kg + Foto), Standard/Defect (Qty + Kg + Foto).
function groupColumns(group) {
  if (group.total) return ['qty', 'kg'];
  if (group.optional) return ['qty', 'kg', 'photo'];
  if (group.key === 'awal') return ['kg', 'photo'];
  return ['qty', 'kg', 'photo'];
}

function detailGroups(records) {
  const optionalNames = new Set();
  for (const record of records) {
    for (const name of Object.keys(record.optionalDefects || {})) optionalNames.add(name);
  }
  const awal = TYPE_DEFS.find((type) => type.key === 'awal');
  const neto = TYPE_DEFS.find((type) => type.key === 'neto');
  const defects = TYPE_DEFS.filter((type) => type.key !== 'awal' && type.key !== 'neto');
  return [
    awal,
    neto,
    { key: '__total', label: 'Total Defect', total: true },
    ...defects,
    ...[...optionalNames].sort().map((name) => ({ key: name, label: name, optional: true })),
  ];
}

// Total semua defect tetap + optional defect pada satu karung.
function totalDefectValues(record) {
  let qty = 0;
  let kg = 0;
  let hasAny = false;
  const add = (valueQty, valueKg) => {
    if (valueQty !== null && valueQty !== undefined) {
      qty += Number(valueQty) || 0;
      hasAny = true;
    }
    if (valueKg !== null && valueKg !== undefined) {
      kg += Number(valueKg) || 0;
      hasAny = true;
    }
  };
  for (const type of TYPE_DEFS) {
    if (type.key === 'awal' || type.key === 'neto') continue;
    add(record[type.qtyField], record[type.kgField]);
  }
  for (const value of Object.values(record.optionalDefects || {})) {
    add(value?.qty, value?.kg);
  }
  return hasAny ? { qty, kg } : { qty: null, kg: null };
}

function groupValues(record, group) {
  if (group.total) return totalDefectValues(record);
  if (group.optional) {
    const value = (record.optionalDefects || {})[group.key] || {};
    return { qty: value.qty ?? null, kg: value.kg ?? null };
  }
  return {
    qty: group.qtyField ? (record[group.qtyField] ?? null) : null,
    kg: record[group.kgField] ?? null,
  };
}

function renderDetail(records) {
  const groups = detailGroups(records);
  const headTop = ['<th rowspan="2">Karung</th>'];
  const headSub = [];
  for (const group of groups) {
    const columns = groupColumns(group);
    headTop.push(`<th colspan="${columns.length}">${escapeHtml(group.label)}</th>`);
    for (const column of columns) {
      headSub.push(`<th>${column === 'qty' ? 'Qty' : column === 'kg' ? 'Kg' : 'Foto'}</th>`);
    }
  }
  detailHead.innerHTML = `<tr>${headTop.join('')}</tr><tr>${headSub.join('')}</tr>`;
  // Tinggi baris tipe dipakai agar baris Qty/Kg/Foto menempel tepat di bawahnya saat scroll.
  const firstGroup = detailHead.querySelector('tr:first-child th:not([rowspan])');
  if (firstGroup) {
    detailHead.style.setProperty('--detail-head-top', `${Math.round(firstGroup.getBoundingClientRect().height)}px`);
  }

  detailRows.innerHTML = records.map((record) => {
    const cells = [`<td>${escapeHtml(record.SackNo)}</td>`];
    for (const group of groups) {
      const values = groupValues(record, group);
      const hasData = values.qty !== null || values.kg !== null;
      for (const column of groupColumns(group)) {
        if (column === 'photo') {
          cells.push(`<td class="center">${hasData
            ? `<button type="button" class="icon-btn" data-photo-sack="${escapeHtml(record.SackNo)}" data-photo-type="${escapeHtml(group.key)}" data-photo-label="${escapeHtml(group.label)}" title="Lihat Gambar" aria-label="Lihat Gambar">${PHOTO_ICON}</button>`
            : '—'}</td>`);
        } else {
          cells.push(`<td class="num">${escapeHtml(column === 'qty' ? formatQty(values[column]) : formatKg(values[column]))}</td>`);
        }
      }
    }
    return `<tr>${cells.join('')}</tr>`;
  }).join('');

  detailEmpty.hidden = records.length > 0;
  detailSummary.textContent = `${records.length} karung · ${groups.length} tipe`;
}

async function openDetail(item) {
  detailContainerNo = item.ContainerNo;
  detailTitle.textContent = `Detail Container ${item.ContainerNo}`;
  detailSummary.textContent = 'Memuat…';
  detailHead.innerHTML = '';
  detailRows.innerHTML = '';
  detailEmpty.hidden = true;
  photoCache.clear();
  hidePhotoViewer();
  detailPanel.hidden = false;
  detailPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  try {
    const body = await request(`/api/arrival-checks?palletNo=${encodeURIComponent(item.ContainerNo)}&limit=5000`);
    renderDetail(body.records || []);
  } catch (error) {
    detailSummary.textContent = 'Gagal memuat';
    detailEmpty.textContent = `Gagal memuat detail: ${error.message}`;
    detailEmpty.hidden = false;
  }
}

async function showPhoto(sackNo, type, label) {
  // Hanya satu gambar ditampilkan; membuka gambar lain otomatis menutup yang lama.
  photoViewer.hidden = false;
  photoViewerTitle.textContent = `${detailContainerNo} / karung ${sackNo} - ${label}`;
  photoViewerImage.hidden = true;
  photoViewerImage.src = '';
  photoViewerMessage.textContent = 'Memuat gambar…';
  photoViewerMessage.hidden = false;
  photoViewer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  const cacheKey = `${detailContainerNo}#${sackNo}`;
  try {
    if (!photoCache.has(cacheKey)) {
      const body = await request(`/api/arrival-checks/${encodeURIComponent(detailContainerNo)}/${encodeURIComponent(sackNo)}/photos`);
      photoCache.set(cacheKey, body.photos || []);
    }
    const wanted = String(type).trim().toLowerCase();
    const photo = photoCache.get(cacheKey)
      .find((entry) => String(entry.Type).trim().toLowerCase() === wanted);
    if (!photo) {
      photoViewerMessage.textContent = `Gambar ${label} tidak tersedia di server.`;
      return;
    }
    photoViewerImage.src = `data:${photo.Mime};base64,${photo.Base64}`;
    photoViewerImage.alt = `${detailContainerNo} / ${sackNo} - ${label}`;
    photoViewerImage.hidden = false;
    photoViewerMessage.hidden = true;
  } catch (error) {
    photoViewerMessage.textContent = `Gagal memuat gambar: ${error.message}`;
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ZIP sederhana (metode store, tanpa kompresi) agar semua foto bisa diunduh sekaligus.
function createZip(files) {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = file.data;
    const crc = crc32(data);

    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, dosTime, true);
    localView.setUint16(12, dosDate, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    local.set(name, 30);
    chunks.push(local, data);

    const entry = new Uint8Array(46 + name.length);
    const entryView = new DataView(entry.buffer);
    entryView.setUint32(0, 0x02014b50, true);
    entryView.setUint16(4, 20, true);
    entryView.setUint16(6, 20, true);
    entryView.setUint16(8, 0x0800, true);
    entryView.setUint16(10, 0, true);
    entryView.setUint16(12, dosTime, true);
    entryView.setUint16(14, dosDate, true);
    entryView.setUint32(16, crc, true);
    entryView.setUint32(20, data.length, true);
    entryView.setUint32(24, data.length, true);
    entryView.setUint16(28, name.length, true);
    entryView.setUint16(30, 0, true);
    entryView.setUint16(32, 0, true);
    entryView.setUint16(34, 0, true);
    entryView.setUint16(36, 0, true);
    entryView.setUint32(38, 0, true);
    entryView.setUint32(42, offset, true);
    entry.set(name, 46);
    central.push(entry);

    offset += local.length + data.length;
  }

  const centralSize = central.reduce((sum, entry) => sum + entry.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);

  return new Blob([...chunks, ...central, end], { type: 'application/zip' });
}

async function downloadPhotos(item) {
  showMessage(`Mengambil foto ${item.ContainerNo}…`);
  try {
    const body = await request(`/api/arrival-checks?palletNo=${encodeURIComponent(item.ContainerNo)}&limit=5000`);
    const records = body.records || [];
    const files = [];
    for (const record of records) {
      const photosBody = await request(`/api/arrival-checks/${encodeURIComponent(item.ContainerNo)}/${encodeURIComponent(record.SackNo)}/photos`);
      for (const photo of photosBody.photos || []) {
        const mime = photo.Mime || 'image/jpeg';
        const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
        const typeName = String(photo.Type || 'foto').replace(/[^A-Za-z0-9._-]+/g, '_');
        files.push({
          name: `${item.ContainerNo}/${record.SackNo}_${typeName}.${ext}`,
          data: base64ToBytes(photo.Base64),
        });
      }
    }
    if (!files.length) {
      showMessage('Tidak ada foto untuk container ini.');
      return;
    }
    const url = URL.createObjectURL(createZip(files));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${item.ContainerNo}_Foto.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showMessage(`${files.length} foto diunduh sebagai ${item.ContainerNo}_Foto.zip.`, 'success');
  } catch (error) {
    showMessage(`Gagal mengunduh foto: ${error.message}`, 'error');
  }
}

rowsElement.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const item = containers.find((entry) => entry.ContainerNo === button.dataset.no);
  if (!item) return;
  const action = button.dataset.action;
  if (action === 'detail') {
    openDetail(item);
    return;
  }
  if (action === 'edit') {
    openContainerModal(item);
    return;
  }
  if (action === 'download') {
    button.disabled = true;
    downloadPhotos(item).finally(() => { button.disabled = false; });
    return;
  }
  if (action === 'delete') {
    if (!window.confirm(`Apakah anda yakin menghapus data Container ini?\n\n${item.ContainerNo}`)) return;
    if (!window.confirm('Data foto dan optional defect container ini juga akan ikut terhapus. Lanjutkan?')) return;
  }
  button.disabled = true;
  try {
    if (action === 'activate') {
      await request(`/api/containers/${encodeURIComponent(item.ContainerNo)}/activate`, { method: 'POST' });
      showMessage(`${item.ContainerNo} sekarang menjadi container aktif.`, 'success');
    } else if (action === 'deactivate') {
      await request(`/api/containers/${encodeURIComponent(item.ContainerNo)}/deactivate`, { method: 'POST' });
      showMessage(`${item.ContainerNo} tidak lagi aktif.`, 'success');
    } else if (action === 'delete') {
      const body = await request(`/api/containers/${encodeURIComponent(item.ContainerNo)}`, { method: 'DELETE' });
      if (editingNo === item.ContainerNo) closeContainerModal();
      if (detailContainerNo === item.ContainerNo) closeDetail();
      showMessage(
        `Container ${item.ContainerNo} berhasil dihapus (${body.photosDeleted ?? 0} foto, ${body.optionalDefectsDeleted ?? 0} optional defect).`,
        'success',
      );
    }
    await loadContainers();
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

detailRows.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-photo-type]');
  if (!button) return;
  showPhoto(button.dataset.photoSack, button.dataset.photoType, button.dataset.photoLabel);
});

detailClose.addEventListener('click', closeDetail);
photoViewerClose.addEventListener('click', hidePhotoViewer);

loadContainers();

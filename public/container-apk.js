'use strict';

const rowsElement = document.getElementById('apkRows');
const emptyState = document.getElementById('emptyState');
const countLabel = document.getElementById('countLabel');
const pendingLabel = document.getElementById('pendingLabel');
const message = document.getElementById('message');
const refreshButton = document.getElementById('refreshButton');
const approveSelected = document.getElementById('approveSelected');
const checkAll = document.getElementById('checkAll');
let containers = [];
const selected = new Set();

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

function pendingItems() {
  return containers.filter((item) => Number(item.IsApproved) !== 1);
}

function syncSelection() {
  const pendingIds = new Set(pendingItems().map((item) => item.PalletNo));
  for (const id of [...selected]) {
    if (!pendingIds.has(id)) selected.delete(id);
  }
}

function render() {
  syncSelection();
  const pending = pendingItems();
  countLabel.textContent = `${containers.length} container`;
  pendingLabel.textContent = `${pending.length} belum disetujui`;
  emptyState.hidden = containers.length > 0;
  approveSelected.disabled = selected.size === 0;
  approveSelected.textContent = selected.size
    ? `Approve Terpilih (${selected.size})`
    : 'Approve Terpilih';
  checkAll.checked = pending.length > 0 && pending.every((item) => selected.has(item.PalletNo));
  checkAll.disabled = pending.length === 0;

  rowsElement.innerHTML = containers.map((item) => {
    const id = escapeHtml(item.PalletNo);
    const approved = Number(item.IsApproved) === 1;
    const inContainers = Number(item.InContainers) === 1;
    return `<tr>
      <td class="center">${approved
        ? '—'
        : `<input type="checkbox" class="row-check" data-id="${id}" aria-label="Pilih ${id}" ${selected.has(item.PalletNo) ? 'checked' : ''}>`}</td>
      <td><strong>${id}</strong></td>
      <td>${escapeHtml(item.UserID)}</td>
      <td>${inContainers
        ? '<span class="active-badge">Sudah</span>'
        : '<span class="pending-badge">Belum</span>'}</td>
      <td>${inContainers ? 'Ya' : 'Tidak'}</td>
      <td>${inContainers
        ? '-'
        : approved
          ? '<span class="active-badge">Disetujui</span>'
          : '<span class="pending-badge">Menunggu</span>'}</td>
      <td>${escapeHtml(item.ApprovedBy || '—')}</td>
      <td>${escapeHtml(item.ApprovedAt || '—')}</td>
      <td>${escapeHtml(item.Addtime || '—')}</td>
      <td><div class="row-actions">
        ${approved
          ? `<button type="button" class="btn" data-action="unapprove" data-id="${id}">Batalkan Approval</button>`
          : inContainers
            ? ''
            : `<button type="button" class="btn btn--primary" data-action="approve" data-id="${id}">Approve</button>`}
        <button type="button" class="btn btn--danger" data-action="delete" data-id="${id}">Hapus</button>
      </div></td>
    </tr>`;
  }).join('');
}

async function loadContainers() {
  countLabel.textContent = 'Memuat…';
  try {
    const body = await request('/api/container-apk');
    containers = body.containers || [];
    render();
  } catch (error) {
    countLabel.textContent = 'Gagal memuat';
    showMessage(`Gagal mengambil daftar: ${error.message}`, 'error');
  }
}

async function approve(ids, userId) {
  const body = await request('/api/container-apk/approve', {
    method: 'POST',
    body: JSON.stringify({ pallets: ids, UserID: userId }),
  });
  selected.clear();
  showMessage(`${body.count} container disetujui (${body.inserted} container baru masuk Master Container).`, 'success');
  await loadContainers();
}

async function currentUserId() {
  try {
    const response = await fetch('/api/session', { headers: { Accept: 'application/json' } });
    const body = await response.json();
    return body && body.loggedIn ? body.userId : '';
  } catch {
    return '';
  }
}

rowsElement.addEventListener('change', (event) => {
  const checkbox = event.target.closest('input.row-check');
  if (!checkbox) return;
  if (checkbox.checked) selected.add(checkbox.dataset.id);
  else selected.delete(checkbox.dataset.id);
  render();
});

rowsElement.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.dataset.id;
  const userId = await currentUserId();
  button.disabled = true;
  try {
    if (button.dataset.action === 'approve') {
      await approve([id], userId);
      return;
    }
    if (button.dataset.action === 'unapprove') {
      await request(`/api/container-apk/${encodeURIComponent(id)}/unapprove`, { method: 'POST' });
      showMessage(`Approval ${id} dibatalkan.`, 'success');
      await loadContainers();
      return;
    }
    if (button.dataset.action === 'delete') {
      if (!window.confirm(`Hapus container APK ini dari daftar?\n\n${id}`)) return;
      await request(`/api/container-apk/${encodeURIComponent(id)}`, { method: 'DELETE' });
      showMessage(`Container APK ${id} dihapus dari daftar.`, 'success');
      await loadContainers();
    }
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

checkAll.addEventListener('change', () => {
  selected.clear();
  if (checkAll.checked) {
    for (const item of pendingItems()) selected.add(item.PalletNo);
  }
  render();
});

approveSelected.addEventListener('click', async () => {
  if (selected.size === 0) return;
  const ids = [...selected];
  const userId = await currentUserId();
  approveSelected.disabled = true;
  try {
    await approve(ids, userId);
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    approveSelected.disabled = false;
  }
});

refreshButton.addEventListener('click', loadContainers);

loadContainers();

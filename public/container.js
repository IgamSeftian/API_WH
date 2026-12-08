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
let containers = [];
let activeContainer = null;
let editingNo = null;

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

function render() {
  const activeNo = activeContainer?.ContainerNo;
  activeLabel.innerHTML = activeContainer
    ? `Aktif: <strong>${escapeHtml(activeNo)}</strong> · ${escapeHtml(activeContainer.UserID)}`
    : 'Belum ada container aktif';
  countLabel.textContent = `${containers.length} container`;
  emptyState.hidden = containers.length > 0;
  rowsElement.innerHTML = containers.map((item) => {
    const number = escapeHtml(item.ContainerNo);
    const isActive = item.ContainerNo === activeNo;
    return `<tr>
      <td><strong>${number}</strong></td>
      <td>${escapeHtml(item.UserID)}</td>
      <td>${escapeHtml(item.Addtime || '—')}</td>
      <td>${escapeHtml(item.UpdateTime || '—')}</td>
      <td>${Number(item.IsArrivalCheck) === 1 ? '<span class="active-badge">Sudah</span>' : '<span class="pending-badge">Belum</span>'}</td>
      <td>${isActive ? '<span class="active-badge">Aktif</span>' : '—'}</td>
      <td><div class="row-actions">
        <button type="button" class="btn" data-action="edit" data-no="${number}">Edit</button>
        ${isActive ? '' : `<button type="button" class="btn btn--primary" data-action="activate" data-no="${number}">Jadikan Aktif</button>`}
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
    activeContainer = body.active || null;
    render();
  } catch (error) {
    countLabel.textContent = 'Gagal memuat';
    showMessage(`Gagal mengambil daftar: ${error.message}`, 'error');
  }
}

function resetForm() {
  editingNo = null;
  form.reset();
  formTitle.textContent = 'Tambah Container';
  saveButton.textContent = 'Tambah';
  cancelButton.hidden = true;
  containerNoInput.disabled = false;
  showMessage('');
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
      await request(`/api/containers/${encodeURIComponent(editingNo)}`, {
        method: 'PUT', body: JSON.stringify({ ContainerNo: containerNo, UserID: userId }),
      });
      showMessage('Container berhasil diperbarui.', 'success');
    } else {
      await request('/api/containers', {
        method: 'POST', body: JSON.stringify({ ContainerNo: containerNo, UserID: userId }),
      });
      showMessage('Container berhasil ditambahkan.', 'success');
    }
    resetForm();
    await loadContainers();
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    saveButton.disabled = false;
  }
});

cancelButton.addEventListener('click', resetForm);
document.getElementById('refreshButton').addEventListener('click', loadContainers);

rowsElement.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const item = containers.find((entry) => entry.ContainerNo === button.dataset.no);
  if (!item) return;
  const action = button.dataset.action;
  if (action === 'edit') {
    editingNo = item.ContainerNo;
    containerNoInput.value = item.ContainerNo;
    userIdInput.value = item.UserID;
    formTitle.textContent = `Edit ${item.ContainerNo}`;
    saveButton.textContent = 'Simpan Perubahan';
    cancelButton.hidden = false;
    containerNoInput.disabled = false;
    containerNoInput.focus();
    return;
  }
  if (action === 'delete' && !window.confirm(`Hapus container ${item.ContainerNo}?`)) return;
  button.disabled = true;
  try {
    if (action === 'activate') {
      await request(`/api/containers/${encodeURIComponent(item.ContainerNo)}/activate`, { method: 'POST' });
      showMessage(`${item.ContainerNo} sekarang menjadi container aktif.`, 'success');
    } else if (action === 'delete') {
      await request(`/api/containers/${encodeURIComponent(item.ContainerNo)}`, { method: 'DELETE' });
      if (editingNo === item.ContainerNo) resetForm();
      showMessage(`Container ${item.ContainerNo} berhasil dihapus.`, 'success');
    }
    await loadContainers();
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

loadContainers();

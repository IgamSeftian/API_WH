'use strict';

const form = document.getElementById('userForm');
const userIdInput = document.getElementById('userId');
const passwordInput = document.getElementById('password');
const levelInput = document.getElementById('level');
const whatappsNoInput = document.getElementById('whatappsNo');
const fonnteTokenInput = document.getElementById('fonnteToken');
const formTitle = document.getElementById('formTitle');
const saveButton = document.getElementById('saveButton');
const cancelButton = document.getElementById('cancelButton');
const countLabel = document.getElementById('countLabel');
const rowsElement = document.getElementById('userRows');
const emptyState = document.getElementById('emptyState');
const message = document.getElementById('message');
const addButton = document.getElementById('addButton');
const userModal = document.getElementById('userModal');
const modalClose = document.getElementById('modalClose');
let users = [];
let editingId = null;
const LEVEL_LABELS = {
  1: 'Full Akses',
  2: 'Full Akses (tanpa Menu User)',
  5: 'Hanya View (tanpa Menu User)',
};

function levelBadge(level) {
  const value = Number(level) || 1;
  const label = LEVEL_LABELS[value] || `Level ${value}`;
  const cls = value === 1 ? 'active-badge' : (value === 2 ? 'pending-badge' : 'pending-badge');
  return `<span class="${cls}" title="${escapeHtml(label)}">${value} · ${escapeHtml(label)}</span>`;
}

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
  countLabel.textContent = `${users.length} user`;
  emptyState.hidden = users.length > 0;
  rowsElement.innerHTML = users.map((item) => {
    const id = escapeHtml(item.UserID);
    return `<tr>
      <td><strong>${id}</strong></td>
      <td>${levelBadge(item.Level)}</td>
      <td>${escapeHtml(item.WhatappsNo || '—')}</td>
      <td>${item.HasFonnteToken ? '<span class="active-badge">Terisi</span>' : '—'}</td>
      <td>${escapeHtml(item.Addtime || '—')}</td>
      <td>${escapeHtml(item.UpdateTime || '—')}</td>
      <td><div class="row-actions">
        <button type="button" class="btn" data-action="edit" data-id="${id}">Edit / Password</button>
        <button type="button" class="btn btn--danger" data-action="delete" data-id="${id}">Hapus</button>
      </div></td>
    </tr>`;
  }).join('');
}

async function loadUsers() {
  countLabel.textContent = 'Memuat…';
  try {
    const body = await request('/api/users');
    users = body.users || [];
    render();
  } catch (error) {
    countLabel.textContent = 'Gagal memuat';
    showMessage(`Gagal mengambil daftar user: ${error.message}`, 'error');
  }
}

function openUserModal(item = null) {
  editingId = item ? item.UserID : null;
  form.reset();
  fonnteTokenInput.value = '';
  if (item) {
    userIdInput.value = item.UserID;
    passwordInput.value = item.Password || '';
    levelInput.value = String(Number(item.Level) || 1);
    whatappsNoInput.value = item.WhatappsNo || '';
    formTitle.textContent = `Edit ${item.UserID}`;
    saveButton.textContent = 'Simpan Perubahan';
    cancelButton.hidden = false;
  } else {
    levelInput.value = '1';
    formTitle.textContent = 'Tambah User';
    saveButton.textContent = 'Tambah';
    cancelButton.hidden = true;
  }
  // No. WhatsApp wajib hanya saat menambah user baru.
  whatappsNoInput.required = !item;
  userModal.hidden = false;
  passwordInput.focus();
}

function closeUserModal() {
  userModal.hidden = true;
  editingId = null;
  form.reset();
  formTitle.textContent = 'Tambah User';
  saveButton.textContent = 'Tambah';
  cancelButton.hidden = true;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const userId = userIdInput.value.trim();
  const password = passwordInput.value;
  const level = Number(levelInput.value) || 1;
  const whatappsNo = whatappsNoInput.value.trim();
  const fonnteToken = fonnteTokenInput.value.trim();
  if (!userId || !password) {
    showMessage('UserID dan Password wajib diisi.', 'error');
    return;
  }
  if (!editingId && !whatappsNo) {
    showMessage('No. WhatsApp wajib diisi saat menambah user.', 'error');
    return;
  }
  saveButton.disabled = true;
  try {
    const payload = { UserID: userId, Password: password, Level: level, WhatappsNo: whatappsNo };
    if (fonnteToken) payload.FonnteTokenWA = fonnteToken;
    if (editingId) {
      await request(`/api/users/${encodeURIComponent(editingId)}`, {
        method: 'PUT', body: JSON.stringify(payload),
      });
      showMessage('User berhasil diperbarui.', 'success');
    } else {
      await request('/api/users', {
        method: 'POST', body: JSON.stringify(payload),
      });
      showMessage('User berhasil ditambahkan.', 'success');
    }
    closeUserModal();
    await loadUsers();
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    saveButton.disabled = false;
  }
});

addButton.addEventListener('click', () => openUserModal());
modalClose.addEventListener('click', closeUserModal);
cancelButton.addEventListener('click', closeUserModal);
userModal.addEventListener('click', (event) => {
  if (event.target === userModal) closeUserModal();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !userModal.hidden) closeUserModal();
});
document.getElementById('refreshButton').addEventListener('click', loadUsers);

rowsElement.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const item = users.find((entry) => entry.UserID === button.dataset.id);
  if (!item) return;
  if (button.dataset.action === 'edit') {
    openUserModal(item);
    return;
  }
  if (button.dataset.action === 'delete') {
    if (!window.confirm(`Apakah anda yakin menghapus user ini?\n\n${item.UserID}`)) return;
    button.disabled = true;
    try {
      await request(`/api/users/${encodeURIComponent(item.UserID)}`, { method: 'DELETE' });
      if (editingId === item.UserID) closeUserModal();
      showMessage(`User ${item.UserID} berhasil dihapus.`, 'success');
      await loadUsers();
    } catch (error) {
      showMessage(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }
});

loadUsers();

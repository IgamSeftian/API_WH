'use strict';

const form = document.getElementById('controlForm');
const fonnteTokenInput = document.getElementById('fonnteToken');
const versionInput = document.getElementById('scanWhVersion');
const loginVersionInput = document.getElementById('loginVersion');
const waStatus = document.getElementById('waStatus');
const message = document.getElementById('message');
const saveButton = document.getElementById('saveButton');

let users = [];
const state = { mulai: new Set(), selesai: new Set() };

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function showMessage(text, kind = '') {
  message.textContent = text;
  message.className = `form-message ${kind}`;
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  let body;
  try { body = await response.json(); } catch { throw new Error(`Respons tidak valid (${response.status})`); }
  if (!response.ok || body.ok === false) throw new Error(body.error || `Permintaan gagal (${response.status})`);
  return body;
}

function splitNumbers(value) {
  return String(value || '').split(/[,;]+/).map((item) => item.trim()).filter(Boolean);
}

// Nomor tersedia dari tabel Users (kolom WhatappsNo), dikelompokkan per nomor.
function availableNumbers() {
  const map = new Map();
  for (const user of users) {
    const number = String(user.WhatappsNo || '').trim();
    if (!number) continue;
    if (!map.has(number)) map.set(number, []);
    map.get(number).push(user.UserID);
  }
  return map;
}

function emptyRow(text) {
  return `<tr><td colspan="3" class="summary">${escapeHtml(text)}</td></tr>`;
}

function rowHtml(number, userLabel, action, list, buttonLabel, buttonClass) {
  return `<tr>
    <td>${escapeHtml(number)}</td>
    <td>${escapeHtml(userLabel)}</td>
    <td><button type="button" class="btn ${buttonClass}" data-action="${action}"
      data-list="${list}" data-number="${escapeHtml(number)}">${buttonLabel}</button></td>
  </tr>`;
}

// Grid atas: nomor yang belum dimasukkan (tombol Add).
// Grid bawah: nomor yang sudah dimasukkan (tombol Hapus).
function renderList(list) {
  const map = availableNumbers();
  const selected = state[list];
  const availableRows = [];
  for (const [number, userIds] of map) {
    if (selected.has(number)) continue;
    availableRows.push(rowHtml(number, userIds.join(', '), 'add', list, 'Add', 'btn--primary'));
  }
  const selectedRows = [];
  for (const number of selected) {
    const userIds = map.get(number);
    selectedRows.push(rowHtml(
      number,
      userIds ? userIds.join(', ') : 'tidak ada di tabel Users',
      'remove', list, 'Hapus', 'btn--danger',
    ));
  }
  document.getElementById(`${list}Available`).innerHTML = availableRows.length
    ? availableRows.join('')
    : emptyRow('Tidak ada nomor tersedia. Isi kolom WhatsApp di halaman Master Users.');
  document.getElementById(`${list}Selected`).innerHTML = selectedRows.length
    ? selectedRows.join('')
    : emptyRow('Belum ada nomor dimasukkan.');
}

function applySettings(body) {
  const settings = body.settings || {};
  state.mulai = new Set(splitNumbers(settings.WaNotifMulai));
  state.selesai = new Set(splitNumbers(settings.WaNotifSelesai));
  fonnteTokenInput.value = settings.FonnteToken || '';
  versionInput.value = settings.ScanWhVersion || '';
  loginVersionInput.value = settings.LoginVersionAllowed || '';
  renderList('mulai');
  renderList('selesai');
  if (settings.FonnteToken) {
    waStatus.textContent = 'Pengiriman WA: Fonnte';
  } else if (body.waConfigured) {
    waStatus.textContent = 'Pengiriman WA: WhatsApp Cloud API (Meta)';
  } else {
    waStatus.textContent = 'Pengiriman WA: belum dikonfigurasi (isi token Fonnte)';
  }
}

async function loadSettings() {
  waStatus.textContent = 'Memuat…';
  try {
    const [settingsBody, usersBody] = await Promise.all([
      request('/api/settings'),
      request('/api/users'),
    ]);
    users = usersBody.users || [];
    applySettings(settingsBody);
  } catch (error) {
    waStatus.textContent = 'Gagal memuat';
    showMessage(`Gagal mengambil pengaturan: ${error.message}`, 'error');
  }
}

form.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, list, number } = button.dataset;
  if (!state[list]) return;
  if (action === 'add') state[list].add(number);
  else state[list].delete(number);
  renderList(list);
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  saveButton.disabled = true;
  try {
    const body = await request('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        FonnteToken: fonnteTokenInput.value.trim(),
        WaNotifMulai: [...state.mulai].join(', '),
        WaNotifSelesai: [...state.selesai].join(', '),
        ScanWhVersion: versionInput.value.trim(),
        LoginVersionAllowed: loginVersionInput.value.trim(),
      }),
    });
    applySettings(body);
    showMessage('Pengaturan berhasil disimpan.', 'success');
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById('refreshButton').addEventListener('click', loadSettings);

loadSettings();

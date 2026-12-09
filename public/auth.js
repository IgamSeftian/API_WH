'use strict';

// Token API untuk halaman web. Saat server memakai API_TOKEN, semua permintaan /api/*
// (kecuali health) wajib membawa header Authorization. Token disimpan di localStorage
// browser ini saja; tombol "Token API" di header untuk mengganti/menghapus.
// Dialog dibuat dengan elemen HTML (bukan window.prompt) karena beberapa browser
// tertanam/WebView tidak mendukung prompt().
(function setupAuth() {
  const STORAGE_KEY = 'scanwh.apiToken';
  let dismissed = false;
  let pendingAsk = null;
  let button = null;

  function getToken() {
    try { return localStorage.getItem(STORAGE_KEY) || ''; } catch (error) { return ''; }
  }

  function setToken(value) {
    const token = String(value || '').trim();
    try {
      if (token) localStorage.setItem(STORAGE_KEY, token);
      else localStorage.removeItem(STORAGE_KEY);
    } catch (error) { /* localStorage tidak tersedia */ }
    updateButton();
    return token;
  }

  // Menampilkan dialog token. Resolve: token baru (string, '' = dihapus) atau null bila batal.
  function showDialog(reason) {
    return new Promise((resolve) => {
      const backdrop = document.createElement('div');
      backdrop.className = 'token-dialog';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      const form = document.createElement('form');
      form.className = 'token-dialog__box';
      const title = document.createElement('h2');
      title.textContent = 'Token API';
      const text = document.createElement('p');
      text.textContent = `${reason} Isi sama dengan API_TOKEN di server. `
        + 'Kosongkan lalu Simpan untuk menghapus token tersimpan.';
      const input = document.createElement('input');
      input.type = 'password';
      input.autocomplete = 'off';
      input.placeholder = 'token API';
      input.value = getToken();
      const actions = document.createElement('div');
      actions.className = 'token-dialog__actions';
      const save = document.createElement('button');
      save.type = 'submit';
      save.className = 'btn btn--primary';
      save.textContent = 'Simpan';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn';
      cancel.textContent = 'Batal';
      actions.append(save, cancel);
      form.append(title, text, input, actions);
      backdrop.append(form);

      const close = (result) => {
        backdrop.remove();
        resolve(result);
      };
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        close(setToken(input.value));
      });
      cancel.addEventListener('click', () => close(null));
      backdrop.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') close(null);
      });
      document.body.append(backdrop);
      input.focus();
    });
  }

  // Satu dialog untuk semua permintaan yang mendapat 401 bersamaan.
  function askToken(reason) {
    if (!pendingAsk) {
      pendingAsk = showDialog(reason).finally(() => { pendingAsk = null; });
    }
    return pendingAsk;
  }

  function withToken(options, token) {
    const headers = new Headers(options.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    else headers.delete('Authorization');
    return { ...options, headers };
  }

  // Pengganti fetch(): menambahkan token, dan meminta token bila server menjawab 401.
  async function apiFetch(path, options = {}) {
    const usedToken = getToken();
    let response = await fetch(path, withToken(options, usedToken));
    if (response.status !== 401) return response;

    // Permintaan lain mungkin sudah mendapat token baru selama permintaan ini berjalan.
    let token = getToken();
    if (!token || token === usedToken) {
      if (dismissed) return response;
      token = await askToken(usedToken ? 'Token API ditolak server.' : 'Server meminta token API.');
      if (!token) {
        dismissed = true;
        return response;
      }
    }
    response = await fetch(path, withToken(options, token));
    if (response.status === 401) dismissed = true;
    return response;
  }

  function updateButton() {
    if (!button) return;
    button.textContent = getToken() ? 'Token API ✓' : 'Token API';
  }

  function addButton() {
    const header = document.querySelector('.topbar');
    if (!header) return;
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.title = 'Atur token API untuk browser ini';
    button.addEventListener('click', async () => {
      const token = await askToken('Token API browser ini.');
      if (token === null) return;
      dismissed = false;
      window.location.reload();
    });
    const actions = header.querySelector('.topbar-actions');
    if (actions) actions.prepend(button);
    else header.insertBefore(button, header.lastElementChild);
    updateButton();
  }

  window.ScanWHAuth = { apiFetch, getToken, setToken };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addButton);
  } else {
    addButton();
  }
}());

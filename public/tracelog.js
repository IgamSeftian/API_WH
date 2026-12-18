'use strict';

const rowsElement = document.getElementById('logRows');
const emptyState = document.getElementById('emptyState');
const countLabel = document.getElementById('countLabel');
const message = document.getElementById('message');
const refreshButton = document.getElementById('refreshButton');
const clearAllButton = document.getElementById('clearAllButton');
const typeFilter = document.getElementById('typeFilter');
const searchInput = document.getElementById('searchInput');
const limitSelect = document.getElementById('limitSelect');
const prevButton = document.getElementById('prevButton');
const nextButton = document.getElementById('nextButton');
const pageLabel = document.getElementById('pageLabel');
const detailCard = document.getElementById('detailCard');
const detailTitle = document.getElementById('detailTitle');
const detailBody = document.getElementById('detailBody');
const detailClose = document.getElementById('detailClose');

let logs = [];
let total = 0;
let offset = 0;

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

function limit() {
  return Number(limitSelect.value) || 100;
}

function typeClass(tipe) {
  const map = { PUSH: 'trace-type--push', UPDATE: 'trace-type--update', DELETE: 'trace-type--delete' };
  return map[tipe] || '';
}

function render() {
  emptyState.hidden = logs.length > 0;
  countLabel.textContent = `${total} log`;
  const pageSize = limit();
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + logs.length, total);
  pageLabel.textContent = `${from}–${to} dari ${total}`;
  prevButton.disabled = offset <= 0;
  nextButton.disabled = offset + pageSize >= total;

  rowsElement.innerHTML = logs.map((item, index) => {
    const firstLine = String(item.Deskripsi || '').split('\n')[0];
    return `<tr data-index="${index}">
      <td class="dim">${escapeHtml(item.Id)}</td>
      <td>${escapeHtml(item.Addtime || '—')}</td>
      <td><span class="trace-type ${typeClass(item.Tipe)}">${escapeHtml(item.Tipe)}</span></td>
      <td><span class="trace-preview">${escapeHtml(firstLine)}</span></td>
    </tr>`;
  }).join('');
}

async function load(resetOffset = false) {
  if (resetOffset) offset = 0;
  countLabel.textContent = 'Memuat…';
  showMessage('');
  const params = new URLSearchParams({ limit: String(limit()), offset: String(offset) });
  if (typeFilter.value) params.set('tipe', typeFilter.value);
  const search = searchInput.value.trim();
  if (search) params.set('q', search);
  try {
    const body = await request(`/api/tracelog?${params.toString()}`);
    logs = body.logs || [];
    total = Number(body.total) || 0;
    render();
  } catch (error) {
    countLabel.textContent = 'Gagal memuat';
    showMessage(`Gagal mengambil Trace Log: ${error.message}`, 'error');
  }
}

function showDetail(index) {
  const item = logs[index];
  if (!item) return;
  detailTitle.textContent = `Log #${item.Id} · ${item.Tipe} · ${item.Addtime || ''}`;
  detailBody.textContent = item.Deskripsi || '(kosong)';
  detailCard.hidden = false;
  detailCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

rowsElement.addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-index]');
  if (!row) return;
  rowsElement.querySelectorAll('tr.selected').forEach((item) => item.classList.remove('selected'));
  row.classList.add('selected');
  showDetail(Number(row.dataset.index));
});

refreshButton.addEventListener('click', () => load());

clearAllButton.addEventListener('click', async () => {
  if (!window.confirm('Hapus SEMUA data TraceLog? Tindakan ini tidak bisa dibatalkan.')) return;
  if (!window.confirm(`Konfirmasi terakhir: ${total} log akan dihapus permanen. Lanjutkan?`)) return;
  clearAllButton.disabled = true;
  try {
    const body = await request('/api/tracelog', { method: 'DELETE' });
    offset = 0;
    await load();
    showMessage(`${body.deleted} log dihapus.`, 'success');
  } catch (error) {
    showMessage(`Gagal menghapus TraceLog: ${error.message}`, 'error');
  } finally {
    clearAllButton.disabled = false;
  }
});
typeFilter.addEventListener('change', () => load(true));
limitSelect.addEventListener('change', () => load(true));
searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') load(true);
});
prevButton.addEventListener('click', () => {
  offset = Math.max(offset - limit(), 0);
  load();
});
nextButton.addEventListener('click', () => {
  offset += limit();
  load();
});
detailClose.addEventListener('click', () => { detailCard.hidden = true; });

load();

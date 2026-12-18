'use strict';

const sqlInput = document.getElementById('sqlInput');
const runButton = document.getElementById('runButton');
const clearButton = document.getElementById('clearButton');
const message = document.getElementById('message');
const resultWrap = document.getElementById('resultWrap');
const resultInfo = document.getElementById('resultInfo');
const copyButton = document.getElementById('copyButton');
let lastRows = null;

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

function formatCell(value) {
  if (value === null || value === undefined) return '<span class="query-null">NULL</span>';
  if (typeof value === 'object' && value.type === 'Buffer' && Array.isArray(value.data)) {
    return escapeHtml(`[BLOB ${value.data.length} byte]`);
  }
  if (typeof value === 'object') return escapeHtml(JSON.stringify(value));
  return escapeHtml(value);
}

function renderRows(body) {
  const columns = body.columns || [];
  const rows = body.rows || [];
  lastRows = rows.length ? { columns, rows } : null;
  copyButton.disabled = !lastRows;
  resultInfo.textContent = `${body.count} baris · ${body.duration} ms`;
  if (rows.length === 0) {
    resultWrap.innerHTML = '<p class="empty">Query berhasil, tidak ada baris hasil.</p>';
    return;
  }
  const head = columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('');
  const bodyRows = rows.map((row) => {
    const cells = columns.map((column) => `<td class="query-cell">${formatCell(row[column])}</td>`).join('');
    return `<tr>${cells}</tr>`;
  }).join('');
  resultWrap.innerHTML = `<table><thead><tr>${head}</tr></thead><tbody>${bodyRows}</tbody></table>`;
}

function renderOk(body) {
  lastRows = null;
  copyButton.disabled = true;
  resultInfo.textContent = `${body.duration} ms`;
  const parts = [`${body.affectedRows} baris terpengaruh`];
  if (body.insertId) parts.push(`insertId ${body.insertId}`);
  if (body.info) parts.push(body.info);
  resultWrap.innerHTML = `<p class="empty">Perintah berhasil dijalankan. ${escapeHtml(parts.join(' · '))}</p>`;
}

async function run() {
  const sql = sqlInput.value.trim();
  if (!sql) {
    showMessage('Tulis SQL dulu.', 'error');
    sqlInput.focus();
    return;
  }
  runButton.disabled = true;
  showMessage('Menjalankan query…');
  resultInfo.textContent = '';
  try {
    const body = await request('/api/query', { method: 'POST', body: JSON.stringify({ sql }) });
    showMessage('Query berhasil.', 'success');
    if (body.kind === 'rows') renderRows(body);
    else renderOk(body);
  } catch (error) {
    showMessage(error.message, 'error');
    resultInfo.textContent = '';
    lastRows = null;
    copyButton.disabled = true;
    resultWrap.innerHTML = '<p class="empty">Query gagal. Perbaiki SQL lalu coba lagi.</p>';
  } finally {
    runButton.disabled = false;
  }
}

// Salin hasil (header + baris) sebagai teks tab-separated agar bisa ditempel di Excel.
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object' && value.type === 'Buffer' && Array.isArray(value.data)) {
    return `[BLOB ${value.data.length} byte]`;
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

async function copyResult() {
  if (!lastRows) return;
  const lines = [lastRows.columns.join('\t')];
  for (const row of lastRows.rows) {
    lines.push(lastRows.columns.map((column) => cellText(row[column])).join('\t'));
  }
  const text = lines.join('\r\n');
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    showMessage('Hasil disalin. Tempel (Ctrl+V) di Excel.', 'success');
  } catch (error) {
    showMessage(`Gagal menyalin: ${error.message}`, 'error');
  }
}

runButton.addEventListener('click', run);
copyButton.addEventListener('click', copyResult);
clearButton.addEventListener('click', () => {
  sqlInput.value = '';
  showMessage('');
  resultInfo.textContent = '';
  lastRows = null;
  copyButton.disabled = true;
  resultWrap.innerHTML = '<p class="empty">Belum ada hasil. Tulis SQL lalu tekan Jalankan.</p>';
  sqlInput.focus();
});
sqlInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    run();
  }
});

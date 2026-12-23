'use strict';

// Halaman Doc Import: kumpulkan isian form lalu minta server membuat file .doc.
const FIELD_IDS = [
  'nomorSurat', 'tanggalSurat', 'namaMt', 'koli',
  'blNo', 'blTgl', 'invNo', 'invTgl', 'nilai', 'penerbit',
  'phytoNo', 'phytoTgl', 'cooNo', 'cooTgl', 'kepNo', 'kepTgl',
];
const STORAGE_KEY = 'scanwh-doc-import-last';
const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

const message = document.getElementById('message');
const nomorPreview = document.getElementById('nomorPreview');
const buttons = Array.from(document.querySelectorAll('[data-doc-type]'));
let viewOnly = false;

const el = (id) => document.getElementById(id);

function setMessage(text, kind) {
  if (!message) return;
  message.textContent = text;
  message.className = `form-message${kind ? ` ${kind}` : ''}`;
}

function collectFields() {
  const fields = {};
  for (const id of FIELD_IDS) {
    const element = el(id);
    fields[id] = element ? element.value.trim() : '';
  }
  return fields;
}

// --- Default isian: tanggal hari ini, nomor surat lanjut tahun berjalan,
// --- dan No./Tgl. KEPMENTAN dari proses sebelumnya (localStorage). ---
function todayValue() {
  const now = new Date();
  const bulan = String(now.getMonth() + 1).padStart(2, '0');
  const hari = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${bulan}-${hari}`;
}

function readSaved() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
}

function writeSaved(data) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch { /* abaikan */ }
}

function tahunSurat() {
  const tanggal = el('tanggalSurat') ? el('tanggalSurat').value : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? tanggal.slice(2, 4) : todayValue().slice(2, 4);
}

function updateNomorPreview() {
  if (!nomorPreview) return;
  const tanggal = el('tanggalSurat') ? el('tanggalSurat').value : '';
  const nomor = el('nomorSurat') && el('nomorSurat').value.trim() ? el('nomorSurat').value.trim() : '…';
  const bulan = /^\d{4}-(\d{2})-\d{2}$/.test(tanggal) ? ROMAWI[Number(tanggal.slice(5, 7)) - 1] : '…';
  const tahun = /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? tanggal.slice(2, 4) : '…';
  nomorPreview.textContent = `Nomor: ${nomor} /ADM-IMP/MARL/ ${bulan} /${tahun}`;
}

const saved = readSaved();
if (el('tanggalSurat')) el('tanggalSurat').value = todayValue();
if (el('nomorSurat') && saved.nomorSurat !== undefined && saved.nomorSurat !== null && saved.nomorSurat !== '') {
  // Masih tahun yang sama: nomor surat berikutnya; beda tahun: mulai dari 1.
  el('nomorSurat').value = String(saved.tahun) === tahunSurat()
    ? String(Number(saved.nomorSurat) + 1)
    : '1';
}
if (el('kepNo') && saved.kepNo) el('kepNo').value = saved.kepNo;
if (el('kepTgl') && saved.kepTgl) el('kepTgl').value = saved.kepTgl;
updateNomorPreview();
['nomorSurat', 'tanggalSurat'].forEach((id) => {
  if (el(id)) el(id).addEventListener('input', updateNomorPreview);
});

// Simpan nomor surat terpakai (tidak pernah mundur) dan KEPMENTAN untuk default
// berikutnya. Nomor hanya disimpan dari Surat Kuasa Pabean (satu-satunya surat
// yang memakai baris Nomor).
function saveLastUsed(docType, fields) {
  const previous = readSaved();
  const tahun = tahunSurat();
  let nomor = Number(previous.tahun) === Number(tahun) ? Number(previous.nomorSurat) || 0 : 0;
  if (docType === 'surat-kuasa-pabean' && fields.nomorSurat) {
    nomor = Math.max(nomor, Number(fields.nomorSurat) || 0);
  }
  writeSaved({
    tahun,
    nomorSurat: nomor || undefined,
    kepNo: fields.kepNo || previous.kepNo || '',
    kepTgl: fields.kepTgl || previous.kepTgl || '',
  });
  // Nomor tetap bisa diedit; setelah dokumen dibuat isinya naik ke nomor berikutnya.
  if (docType === 'surat-kuasa-pabean' && fields.nomorSurat && el('nomorSurat')) {
    el('nomorSurat').value = String(nomor + 1);
    updateNomorPreview();
  }
}

async function generate(docType) {
  buttons.forEach((button) => { button.disabled = true; });
  setMessage('Membuat dokumen…');
  const fields = collectFields();
  try {
    const response = await fetch('/api/doc-import/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ docType, fields }),
    });
    if (!response.ok) {
      let error = `Gagal membuat dokumen (HTTP ${response.status})`;
      try {
        const body = await response.json();
        if (body && body.error) error = body.error;
      } catch { /* response bukan JSON */ }
      throw new Error(error);
    }
    const blob = await response.blob();
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const filename = match ? match[1] : `${docType}.doc`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    saveLastUsed(docType, fields);
    setMessage(`Dokumen dibuat: ${filename}`, 'success');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    buttons.forEach((button) => { button.disabled = viewOnly; });
  }
}

for (const button of buttons) {
  button.addEventListener('click', () => generate(button.dataset.docType));
}

// Level 5 = hanya view: pembuatan dokumen (POST) ditolak server, tombol dinonaktifkan.
fetch('/api/session', { headers: { Accept: 'application/json' }, cache: 'no-store' })
  .then((response) => response.json())
  .then((body) => {
    if (body && Number(body.level) === 5) {
      viewOnly = true;
      buttons.forEach((button) => { button.disabled = true; });
      setMessage('Level Anda hanya bisa melihat (view): pembuatan dokumen dinonaktifkan.', 'error');
    }
  })
  .catch(() => {});

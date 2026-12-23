const fs = require('node:fs');
const path = require('node:path');

// Generator dokumen impor (halaman /DocImport).
// Template RTF diambil dari dokumen contoh (Word) yang bagian variabelnya sudah
// diganti token @@NAMA@@; saat generate token diganti nilai dari form.
const TEMPLATE_DIR = path.join(__dirname, 'doc-templates');

const DOC_TYPES = {
  'surat-kuasa-pabean': { file: 'surat-kuasa-pabean.rtf', label: 'Surat Kuasa Pabean' },
  'surat-kuasa-karantina': { file: 'surat-kuasa-karantina.rtf', label: 'Surat Kuasa Karantina' },
  'surat-tugas-karantina': { file: 'surat-tugas-karantina.rtf', label: 'Surat Tugas Karantina' },
};

const BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const BULAN_SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

// YYYY-MM-DD -> "3 Desember 2026" (panjang) atau "1-Okt-2026" (singkat, seperti contoh).
function formatTanggal(value, { singkat = false } = {}) {
  const text = String(value ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return text;
  const tahun = Number(match[1]);
  const bulan = Number(match[2]);
  const hari = Number(match[3]);
  if (bulan < 1 || bulan > 12 || hari < 1 || hari > 31) return text;
  if (singkat) return `${hari}-${BULAN_SINGKAT[bulan - 1]}-${tahun}`;
  return `${hari} ${BULAN[bulan - 1]} ${tahun}`;
}

// Field form -> token template. `tanggal` berarti nilai YYYY-MM-DD diformat dulu.
const FIELDS = {
  nomorSurat: { token: 'NOMOR_SURAT' },
  tanggalSurat: { token: 'TANGGAL_SURAT', tanggal: true },
  namaMt: { token: 'NAMA_MT' },
  koli: { token: 'KOLI' },
  blNo: { token: 'BL_NO' },
  blTgl: { token: 'BL_TGL', tanggal: true },
  invNo: { token: 'INV_NO' },
  invTgl: { token: 'INV_TGL', tanggal: true },
  nilai: { token: 'NILAI' },
  penerbit: { token: 'PENERBIT' },
  phytoNo: { token: 'PHYTO_NO' },
  phytoTgl: { token: 'PHYTO_TGL', tanggal: true },
  cooNo: { token: 'COO_NO' },
  cooTgl: { token: 'COO_TGL', tanggal: true },
  kepNo: { token: 'KEP_NO' },
  kepTgl: { token: 'KEP_TGL', tanggal: true, singkat: true },
};

// Escape teks agar aman sebagai isi RTF: karakter khusus RTF di-escape dan
// karakter non-ASCII ditulis sebagai \uN (kode 16-bit bertanda).
function escapeRtf(text) {
  let out = '';
  for (const ch of String(text ?? '')) {
    const code = ch.codePointAt(0);
    if (ch === '\\') out += '\\\\';
    else if (ch === '{') out += '\\{';
    else if (ch === '}') out += '\\}';
    else if (ch === '\r') continue;
    else if (ch === '\n') out += '\\line ';
    else if (code >= 32 && code <= 126) out += ch;
    else if (code <= 0xffff) out += `\\u${code > 32767 ? code - 65536 : code}?`;
    else out += '?';
  }
  return out;
}

const templateCache = new Map();
function readTemplate(file) {
  if (!templateCache.has(file)) {
    templateCache.set(file, fs.readFileSync(path.join(TEMPLATE_DIR, file), 'utf8'));
  }
  return templateCache.get(file);
}

class DocImportError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

// Buat isi dokumen (.doc berisi RTF) untuk satu tipe surat dengan nilai form.
// Bulan (romawi) dan tahun 2 digit pada baris Nomor diambil dari tanggal surat.
function createDoc(docType, values = {}) {
  const type = DOC_TYPES[docType];
  if (!type) throw new DocImportError('Jenis dokumen tidak dikenal');
  const replacements = {};
  for (const [name, field] of Object.entries(FIELDS)) {
    const raw = values[name];
    const text = raw === undefined || raw === null || String(raw).trim() === ''
      ? ''
      : (field.tanggal ? formatTanggal(raw, { singkat: field.singkat }) : String(raw).trim());
    replacements[field.token] = escapeRtf(text);
  }
  const tanggal = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(values.tanggalSurat ?? '').trim());
  replacements.BULAN_SURAT = escapeRtf(tanggal ? ROMAWI[Number(tanggal[2]) - 1] : '');
  replacements.TAHUN_SURAT = escapeRtf(tanggal ? tanggal[1].slice(-2) : '');
  let rtf = readTemplate(type.file);
  for (const [token, text] of Object.entries(replacements)) {
    rtf = rtf.split(`@@${token}@@`).join(text);
  }
  if (/@@[A-Z_]+@@/.test(rtf)) throw new DocImportError('Template masih memiliki token yang belum terisi');
  return { content: Buffer.from(rtf, 'utf8'), label: type.label };
}

module.exports = { DOC_TYPES, FIELDS, formatTanggal, escapeRtf, createDoc, DocImportError };

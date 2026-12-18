const PDFDocument = require('pdfkit');

const MAX_SACKS = 20;
const BORDER = '#334155';
const INK = '#0f172a';

// Kolom defect tetap pada Report Arrival Check (urutan sama dengan halaman /DataArrival).
const FIXED_TYPES = [
  { label: 'STANDARD', qty: 'ngNetoQty', kg: 'ngNetoKg' },
  { label: 'OVER SIZE', qty: 'ngOsQty', kg: 'ngOsKg' },
  { label: 'UNDERSIZE', qty: 'ngUsQty', kg: 'ngUsKg' },
  { label: 'DRY ROT', qty: 'ngDrQty', kg: 'ngDrKg' },
  { label: 'WET ROT', qty: 'ngWrQty', kg: 'ngWrKg' },
  { label: 'MECH. DMG', qty: 'ngMgQty', kg: 'ngMgKg' },
  { label: 'CRACK', qty: 'ngCrQty', kg: 'ngCrKg' },
  { label: 'MALFORMATION', qty: 'ngMfQty', kg: 'ngMfKg' },
  { label: 'SCABIES', qty: 'ngScQty', kg: 'ngScKg' },
  { label: 'NEMATODE', qty: 'ngNemQty', kg: 'ngNemKg' },
  { label: 'INSECT', qty: 'ngIsQty', kg: 'ngIsKg' },
];

function pad2(value) {
  return String(value).padStart(2, '0');
}

function reportDate() {
  const now = new Date();
  return `${pad2(now.getDate())}/${pad2(now.getMonth() + 1)}/${now.getFullYear()}`;
}

function formatQty(value) {
  if (value === null || value === undefined || value === '') return '';
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString('id-ID', { maximumFractionDigits: 0 }) : String(value);
}

function formatKg(value) {
  if (value === null || value === undefined || value === '') return '';
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : String(value);
}

function truncate(text, max) {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, Math.max(1, max - 1))}…` : value;
}

// --- PDF Report (Arrival Check + Berat Awal) ---

function drawCell(doc, x, y, w, h, text, { bold = false, size = 6 } = {}) {
  doc.rect(x, y, w, h).stroke(BORDER);
  const value = truncate(text, Math.max(1, Math.floor((w - 2) / (size * 0.52))));
  if (!value) return;
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(INK)
    .text(value, x + 1, y + Math.max(1, (h - size) / 2 - 0.5), {
      width: w - 2,
      height: h,
      align: 'center',
      lineBreak: false,
    });
}

function drawArrivalReport(doc, containerNo, records) {
  const bySack = new Map(records.map((record) => [Number(record.SackNo), record]));
  const optionals = [...new Set(records.flatMap((record) => Object.keys(record.optionalDefects || {})))].sort();
  const groups = [
    ...FIXED_TYPES.map((type) => ({ label: type.label, qty: type.qty, kg: type.kg })),
    ...optionals.map((name) => ({ label: name, optional: true })),
  ];
  const userIds = [...new Set(records.map((record) => String(record.UserID ?? '').trim()).filter(Boolean))];

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;

  let y = doc.page.margins.top;
  doc.font('Helvetica-Bold').fontSize(13).fillColor(INK)
    .text('ARRIVAL CHECK', left, y, { width, align: 'center' });
  y += 18;
  doc.font('Helvetica').fontSize(8).fillColor(INK);
  doc.text(`CONTAINER NUMBER : ${containerNo}`, left, y, { width: width * 0.6 });
  doc.text(`Date : ${reportDate()}`, left + width * 0.6, y, { width: width * 0.4, align: 'right' });
  y += 14;

  const footerHeight = 96;
  const headTop = 15;
  const headSub = 13;
  const rowHeight = Math.max(
    10,
    Math.min(22, (doc.page.height - doc.page.margins.bottom - footerHeight - y - headTop - headSub) / MAX_SACKS),
  );
  const noWidth = 20;
  const colWidth = (width - noWidth) / (groups.length * 2);
  const cellSize = Math.max(4.5, Math.min(6.5, colWidth / 4.6));

  doc.strokeColor(BORDER);
  drawCell(doc, left, y, noWidth, headTop + headSub, 'No', { bold: true, size: cellSize });
  let x = left + noWidth;
  for (const group of groups) {
    drawCell(doc, x, y, colWidth * 2, headTop, group.label, { bold: true, size: cellSize });
    drawCell(doc, x, y + headTop, colWidth, headSub, 'Tubers', { bold: true, size: cellSize });
    drawCell(doc, x + colWidth, y + headTop, colWidth, headSub, 'KG', { bold: true, size: cellSize });
    x += colWidth * 2;
  }
  y += headTop + headSub;

  for (let sack = 1; sack <= MAX_SACKS; sack += 1) {
    const record = bySack.get(sack);
    drawCell(doc, left, y, noWidth, rowHeight, sack, { size: cellSize });
    let cx = left + noWidth;
    for (const group of groups) {
      let qty = '';
      let kg = '';
      if (record) {
        if (group.optional) {
          const value = (record.optionalDefects || {})[group.label] || {};
          qty = value.qty;
          kg = value.kg;
        } else {
          qty = record[group.qty];
          kg = record[group.kg];
        }
      }
      drawCell(doc, cx, y, colWidth, rowHeight, formatQty(qty), { size: cellSize });
      drawCell(doc, cx + colWidth, y, colWidth, rowHeight, formatKg(kg), { size: cellSize });
      cx += colWidth * 2;
    }
    y += rowHeight;
  }

  const footerY = y + 14;
  const checkBy = userIds.join(', ') || '..................................';
  doc.font('Helvetica').fontSize(8).fillColor(INK);
  doc.text(`(${checkBy})`, left + 70, footerY, { width: width * 0.5 });
  doc.text('Check by :', left, footerY + 16, { width: 60 });
  doc.save();
  doc.dash(1, { space: 2 }).moveTo(left + 60, footerY + 22).lineTo(left + 60 + 160, footerY + 22)
    .stroke(BORDER);
  doc.restore();
}

function drawBeratAwalReport(doc, containerNo, records) {
  const bySack = new Map(records.map((record) => [Number(record.SackNo), record]));
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;

  let y = doc.page.margins.top;
  doc.font('Helvetica-Bold').fontSize(13).fillColor(INK)
    .text('ARRIVAL CHECK', left, y, { width, align: 'center' });
  y += 18;
  doc.font('Helvetica').fontSize(9)
    .text(`Date : ${reportDate()}`, left, y, { width, align: 'center' });
  y += 16;
  doc.text(`No. Cont : ${containerNo}`, left, y, { width });
  y += 14;

  const noWidth = 40;
  const rawWidth = (width - noWidth) / 2;
  const kgWidth = width - noWidth - rawWidth;
  const rowHeight = Math.min(24, Math.max(12, (doc.page.height - doc.page.margins.bottom - y - 14) / (MAX_SACKS + 1)));

  doc.strokeColor(BORDER);
  drawCell(doc, left, y, noWidth, rowHeight, 'No', { bold: true, size: 9 });
  drawCell(doc, left + noWidth, y, rawWidth, rowHeight, 'RAW', { bold: true, size: 9 });
  drawCell(doc, left + noWidth + rawWidth, y, kgWidth, rowHeight, 'KG', { bold: true, size: 9 });
  y += rowHeight;
  for (let sack = 1; sack <= MAX_SACKS; sack += 1) {
    const record = bySack.get(sack);
    drawCell(doc, left, y, noWidth, rowHeight, sack, { size: 9 });
    drawCell(doc, left + noWidth, y, rawWidth, rowHeight, '', { size: 9 });
    drawCell(doc, left + noWidth + rawWidth, y, kgWidth, rowHeight, record ? formatKg(record.grossKg) : '', { size: 10 });
    y += rowHeight;
  }
}

// Satu PDF berisi Report Arrival Check (landscape) dan Report Berat Awal (portrait).
function createReportPdf({ containerNo, records }) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margin: 24,
        info: { Title: `Report ${containerNo}`, Creator: 'ScanWH API' },
      });
      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      drawArrivalReport(doc, containerNo, records);
      doc.addPage({ size: 'A4', layout: 'portrait', margin: 24 });
      drawBeratAwalReport(doc, containerNo, records);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

// --- ZIP foto (metode store, tanpa library) ---

function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function createZip(files) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, file.data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);

    offset += local.length + name.length + file.data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

// ZIP berisi semua foto container dengan nama sama seperti tombol Download
// di halaman /MasterContainers: {ContainerNo}/{SackNo}_{Type}.{ext}
function createPhotosZip(containerNo, photos) {
  const files = photos.map((photo) => {
    const mime = String(photo.Mime || 'image/jpeg').toLowerCase();
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const typeName = String(photo.Type || 'foto').replace(/[^A-Za-z0-9._-]+/g, '_');
    const base64 = String(photo.Base64 || '').replace(/^data:[^;]+;base64,/, '');
    return {
      name: `${containerNo}/${photo.SackNo}_${typeName}.${ext}`,
      data: Buffer.from(base64, 'base64'),
    };
  });
  return createZip(files);
}

module.exports = { createReportPdf, createPhotosZip };

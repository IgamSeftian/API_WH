'use strict';

const containerSelect = document.getElementById('containerSelect');
const showButton = document.getElementById('showButton');
const refreshButton = document.getElementById('refreshButton');
const exportButton = document.getElementById('exportButton');
const copyButton = document.getElementById('copyButton');
const countLabel = document.getElementById('countLabel');
const message = document.getElementById('message');
const gridTitle = document.getElementById('gridTitle');
const gridSummary = document.getElementById('gridSummary');
const tableHead = document.getElementById('tableHead');
const tableBody = document.getElementById('tableBody');
const dataTable = document.getElementById('dataTable');
const emptyState = document.getElementById('emptyState');
const summaryTable = document.getElementById('summaryTable');
const summaryHead = document.getElementById('summaryHead');
const summaryBody = document.getElementById('summaryBody');
const totalsWrap = document.getElementById('totalsWrap');
const dataWrap = document.querySelector('.data-arrival-wrap');
const averageBar = document.getElementById('averageBar');
const avgTuberPerKg = document.getElementById('avgTuberPerKg');
const reportArrivalButton = document.getElementById('reportArrivalButton');
const reportBeratAwalButton = document.getElementById('reportBeratAwalButton');
const reportCard = document.getElementById('reportCard');
const reportTitle = document.getElementById('reportTitle');
const reportBody = document.getElementById('reportBody');
const printReportButton = document.getElementById('printReportButton');
const downloadReportButton = document.getElementById('downloadReportButton');
const closeReportButton = document.getElementById('closeReportButton');
const beratAwalModal = document.getElementById('beratAwalModal');
const beratAwalSelects = [
  document.getElementById('beratAwal1'),
  document.getElementById('beratAwal2'),
  document.getElementById('beratAwal3'),
];
const beratAwalMessage = document.getElementById('beratAwalMessage');
const beratAwalShow = document.getElementById('beratAwalShow');
const beratAwalCancel = document.getElementById('beratAwalCancel');
const beratAwalClose = document.getElementById('beratAwalClose');
const MAX_SACKS = 20;
let containerNames = [];
let reportFileBase = 'Report';

// Kolom tetap sesuai skema Arrival_Check_Tmp; key sama dengan field API.
const FIXED_TYPES = [
  { key: 'neto', label: 'STANDARD', qty: 'ngNetoQty', kg: 'ngNetoKg' },
  { key: 'os', label: 'OVER SIZE', qty: 'ngOsQty', kg: 'ngOsKg' },
  { key: 'us', label: 'UNDERSIZE', qty: 'ngUsQty', kg: 'ngUsKg' },
  { key: 'dr', label: 'DRY ROT', qty: 'ngDrQty', kg: 'ngDrKg' },
  { key: 'wr', label: 'WET ROT', qty: 'ngWrQty', kg: 'ngWrKg' },
  { key: 'mg', label: 'MECH. DMG', qty: 'ngMgQty', kg: 'ngMgKg' },
  { key: 'cr', label: 'CRACK', qty: 'ngCrQty', kg: 'ngCrKg' },
  { key: 'mf', label: 'MALFORMATION', qty: 'ngMfQty', kg: 'ngMfKg' },
  { key: 'sc', label: 'SCABIES', qty: 'ngScQty', kg: 'ngScKg' },
  { key: 'nem', label: 'NEMATODE', qty: 'ngNemQty', kg: 'ngNemKg' },
  { key: 'is', label: 'INSECT', qty: 'ngIsQty', kg: 'ngIsKg' },
];

let currentContainer = '';
let tableData = []; // array baris: { no, cells: [{qty, kg}...], total: {qty, kg} }
let headerGroups = []; // [{label, kind:'type'|'optional'|'total', sub:[{label, kind}]}]

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

async function request(path) {
  const response = await fetch(path, { headers: { Accept: 'application/json' } });
  let body;
  try { body = await response.json(); } catch { throw new Error(`Respons tidak valid (${response.status})`); }
  if (!response.ok || body.ok === false) throw new Error(body.error || `Permintaan gagal (${response.status})`);
  return body;
}

function showMessage(text, kind = '') {
  message.textContent = text;
  message.className = `form-message ${kind}`;
}

function num(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatQty(value) {
  if (value === null || value === undefined || value === '') return '—';
  return num(value).toLocaleString('id-ID', { maximumFractionDigits: 0 });
}

function formatKg(value) {
  if (value === null || value === undefined || value === '') return '—';
  return num(value).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

async function loadContainers() {
  countLabel.textContent = 'Memuat…';
  try {
    const [listing, containers, pallets] = await Promise.all([
      request('/api/listing-pallets'),
      request('/api/containers').catch(() => ({ containers: [] })),
      request('/api/pallets').catch(() => ({ pallets: [] })),
    ]);
    const names = new Set(listing.pallets || []);
    for (const item of containers.containers || []) names.add(item.ContainerNo);
    for (const item of pallets.pallets || []) names.add(item.PalletNo);
    const sorted = [...names].filter(Boolean).sort();
    const previous = containerSelect.value;
    containerSelect.innerHTML = '<option value="">— Pilih container —</option>'
      + sorted.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
    if (previous && sorted.includes(previous)) containerSelect.value = previous;
    countLabel.textContent = `${sorted.length} container tersedia`;
    containerNames = sorted;
    reportBeratAwalButton.disabled = sorted.length === 0;
    reportArrivalButton.disabled = !containerSelect.value;
  } catch (error) {
    countLabel.textContent = 'Gagal memuat';
    containerSelect.innerHTML = '<option value="">Gagal memuat container</option>';
    showMessage(`Gagal mengambil daftar container: ${error.message}`, 'error');
  }
}

function optionalNames(records) {
  const names = new Set();
  for (const record of records) {
    for (const [name, value] of Object.entries(record.optionalDefects || {})) {
      if (value && (value.qty !== null && value.qty !== undefined || value.kg !== null && value.kg !== undefined)) {
        names.add(name);
      }
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

function buildHeader(optionals) {
  headerGroups = [
    { label: 'NO', sub: [{ label: 'No. Sack' }], fixed: true },
    ...FIXED_TYPES.map((type) => ({ label: type.label, kind: 'type', sub: [{ label: 'Tuber' }, { label: 'Kg' }] })),
    ...(optionals.length
      ? [{ label: 'Optional', kind: 'optional', sub: optionals.map((name) => ({ label: name })), names: optionals }]
      : []),
    { label: 'TOTAL', kind: 'total', sub: [{ label: 'Tuber' }, { label: 'Kg' }] },
  ];
  const groupClass = (group) => (group.kind
    ? `type-col ${group.kind === 'optional' ? 'opt-col' : ''} ${group.kind === 'total' ? 'total-col' : ''}`
    : '');
  // Kolom NO memakai rowspan=2 dan sticky kiri agar tetap terlihat saat grid digeser.
  tableHead.innerHTML = [
    `<tr><th rowspan="2" class="sticky-col">NO<br><span class="sub-label">No. Sack</span></th>${headerGroups.slice(1).map((group) => {
      return `<th colspan="${group.sub.length}" class="${groupClass(group)}">${escapeHtml(group.label)}</th>`;
    }).join('')}</tr>`,
    `<tr>${headerGroups.slice(1).flatMap((group) => group.sub.map((sub) => {
      return `<th class="${groupClass(group)}">${escapeHtml(sub.label)}</th>`;
    })).join('')}</tr>`,
  ].join('');
  // Offset baris header kedua mengikuti tinggi baris pertama (untuk sticky top).
  requestAnimationFrame(() => {
    const firstRow = tableHead.querySelector('tr');
    if (firstRow) document.documentElement.style.setProperty('--data-head-top', `${firstRow.offsetHeight}px`);
  });
}

function buildRows(records, optionals) {
  const bySack = new Map();
  for (const record of records) bySack.set(Number(record.SackNo), record);

  const rows = [];
  const totals = new Map();
  for (let sack = 1; sack <= MAX_SACKS; sack += 1) {
    const record = bySack.get(sack);
    const cells = [];
    let totalQty = 0;
    let totalKg = 0;
    if (record) {
      for (const type of FIXED_TYPES) {
        const qty = record[type.qty];
        const kg = record[type.kg];
        cells.push({ qty, kg });
        totalQty += num(qty);
        totalKg += num(kg);
      }
      for (const name of optionals) {
        const value = (record.optionalDefects || {})[name] || {};
        cells.push({ qty: value.qty, kg: value.kg });
        totalQty += num(value.qty);
        totalKg += num(value.kg);
      }
    } else {
      for (const type of FIXED_TYPES) cells.push({ qty: null, kg: null });
      for (const name of optionals) cells.push({ qty: null, kg: null });
    }
    rows.push({ no: sack, hasData: Boolean(record), cells, total: { qty: totalQty, kg: totalKg } });

    // Ringkasan per tipe (hanya dari karung yang ada datanya)
    FIXED_TYPES.forEach((type, index) => {
      const entry = totals.get(type.label) || { qty: 0, kg: 0 };
      entry.qty += num(cells[index].qty);
      entry.kg += num(cells[index].kg);
      totals.set(type.label, entry);
    });
    optionals.forEach((name, index) => {
      const cell = cells[FIXED_TYPES.length + index];
      const entry = totals.get(`Optional: ${name}`) || { qty: 0, kg: 0 };
      entry.qty += num(cell.qty);
      entry.kg += num(cell.kg);
      totals.set(`Optional: ${name}`, entry);
    });
    const totalEntry = totals.get('TOTAL') || { qty: 0, kg: 0 };
    totalEntry.qty += totalQty;
    totalEntry.kg += totalKg;
    totals.set('TOTAL', totalEntry);
  }

  tableData = rows;
  return totals;
}

function render() {
  const rows = tableData;
  emptyState.hidden = rows.length > 0;
  tableBody.innerHTML = rows.map((row) => {
    const cells = row.cells.map((cell) => `<td class="type-col num">${formatQty(cell.qty)}</td><td class="num">${formatKg(cell.kg)}</td>`).join('');
    const isTotal = row.hasData;
    return `<tr${isTotal ? '' : ' class="row-empty"'}>
      <td class="num">${row.no}</td>
      ${cells}
      <td class="type-col total-col num">${isTotal ? formatQty(row.total.qty) : '—'}</td>
      <td class="total-col num">${isTotal ? formatKg(row.total.kg) : '—'}</td>
    </tr>`;
  }).join('');
}

// Hitung ringkasan dari baris yang terisi: total per kolom, total keseluruhan, jumlah karung.
function computeSummary() {
  const filled = tableData.filter((row) => row.hasData);
  const pairCount = tableData[0] ? tableData[0].cells.length : 0;
  const sums = Array.from({ length: pairCount }, () => ({ qty: 0, kg: 0 }));
  let totalQty = 0;
  let totalKg = 0;
  for (const row of filled) {
    row.cells.forEach((cell, index) => {
      sums[index].qty += num(cell.qty);
      sums[index].kg += num(cell.kg);
    });
    totalQty += row.total.qty;
    totalKg += row.total.kg;
  }
  return { n: filled.length, sums, totalQty, totalKg };
}

// Ringkasan mengikuti struktur kolom grid Data Arrival.
// Baris: TOTAL, AVERAGE (per karung terisi), dan PERCENT (% Kg dari TOTAL).
function renderSummary() {
  summaryHead.innerHTML = tableHead.innerHTML;
  const { n, sums, totalQty, totalKg } = computeSummary();
  const qtyValue = (value) => (n
    ? value.toLocaleString('id-ID', { maximumFractionDigits: 2 })
    : '—');
  const kgValue = (value) => (n
    ? value.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '—');
  const percent = (value, total) => (total
    ? `${((value / total) * 100).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`
    : '—');

  const buildRow = (label, cells, totalCell) => {
    const pairCells = cells.flatMap((cell) => [
      `<td class="type-col num">${cell.qty}</td>`,
      `<td class="num">${cell.kg}</td>`,
    ]).join('');
    return `<tr><td class="summary-label">${label}</td>${pairCells}`
      + `<td class="type-col total-col num">${totalCell.qty}</td>`
      + `<td class="total-col num">${totalCell.kg}</td></tr>`;
  };

  summaryBody.innerHTML = [
    buildRow(
      'TOTAL',
      sums.map((sum) => ({ qty: qtyValue(sum.qty), kg: kgValue(sum.kg) })),
      { qty: qtyValue(totalQty), kg: kgValue(totalKg) },
    ),
    buildRow(
      'AVERAGE',
      sums.map((sum) => ({ qty: n ? qtyValue(sum.qty / n) : '—', kg: n ? kgValue(sum.kg / n) : '—' })),
      { qty: n ? qtyValue(totalQty / n) : '—', kg: n ? kgValue(totalKg / n) : '—' },
    ),
    buildRow(
      'PERCENT',
      sums.map((sum) => ({ qty: '', kg: percent(sum.kg, totalKg) })),
      { qty: '', kg: totalKg ? '100%' : '—' },
    ),
  ].join('');
}

// Rata-rata nilai TOTAL per karung yang terisi + rasio Total Tuber per Kg.
function renderAverages() {
  const filled = tableData.filter((row) => row.hasData);
  if (filled.length === 0) {
    averageBar.hidden = true;
    avgTuberPerKg.textContent = '0,00';
    return;
  }
  const sumQty = filled.reduce((total, row) => total + row.total.qty, 0);
  const sumKg = filled.reduce((total, row) => total + row.total.kg, 0);
  const averageQty = sumQty / filled.length;
  const averageKg = sumKg / filled.length;
  // Total Tuber Per Kg = rata-rata Total Tuber dibagi rata-rata Total Kg.
  avgTuberPerKg.textContent = averageKg
    ? (averageQty / averageKg).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '0,00';
  averageBar.hidden = false;
}

async function loadData() {
  const containerNo = containerSelect.value;
  if (!containerNo) {
    showMessage('Pilih No Container terlebih dahulu.', 'error');
    return;
  }
  currentContainer = containerNo;
  showButton.disabled = true;
  message.textContent = '';
  try {
    const body = await request(`/api/arrival-checks?palletNo=${encodeURIComponent(containerNo)}&limit=5000`);
    const records = body.records || [];
    const optionals = optionalNames(records);
    buildHeader(optionals);
    buildRows(records, optionals);
    render();
    renderSummary();
    renderAverages();
    // Semua kolom dipaksa muat 1 layar (tanpa scroll horizontal).
    dataTable.style.minWidth = '';
    summaryTable.style.minWidth = '';
    gridTitle.textContent = `Data Arrival · ${containerNo}`;
    gridSummary.textContent = `${records.length} karung terisi dari ${MAX_SACKS}`;
    exportButton.disabled = records.length === 0;
    copyButton.disabled = records.length === 0;
  } catch (error) {
    showMessage(`Gagal mengambil data: ${error.message}`, 'error');
    exportButton.disabled = true;
    copyButton.disabled = true;
  } finally {
    showButton.disabled = false;
  }
}

// Matriks teks (tab-separated) untuk Copy / Export: header 2 baris, data,
// lalu ringkasan TOTAL, AVERAGE, PERCENT, dan Total Tuber Per Kg.
function buildMatrix() {
  const headerTop = headerGroups.map((group) => {
    const span = group.sub.length;
    const row = [group.label];
    for (let i = 1; i < span; i += 1) row.push('');
    return row;
  });
  const headerBottom = headerGroups.flatMap((group) => group.sub.map((sub) => sub.label));
  const rows = tableData.map((row) => {
    const cells = row.cells.flatMap((cell) => [cell.qty ?? '', cell.kg ?? '']);
    // Total dibulatkan seperti UI: Qty bulat, Kg 2 desimal (hindari artefak floating point).
    const totalQty = row.hasData ? Math.round(row.total.qty) : '';
    const totalKg = row.hasData ? row.total.kg.toFixed(2) : '';
    return [row.no, ...cells, totalQty, totalKg];
  });
  // Baris ringkasan di bawah data: TOTAL, AVERAGE, PERCENT, Total Tuber Per Kg.
  const { n, sums, totalQty, totalKg } = computeSummary();
  const totalLine = [
    'TOTAL',
    ...sums.flatMap((sum) => [String(Math.round(sum.qty)), sum.kg.toFixed(2)]),
    String(Math.round(totalQty)),
    totalKg.toFixed(2),
  ];
  const averageLine = [
    'AVERAGE',
    ...sums.flatMap((sum) => [
      n ? (sum.qty / n).toFixed(2) : '',
      n ? (sum.kg / n).toFixed(2) : '',
    ]),
    n ? (totalQty / n).toFixed(2) : '',
    n ? (totalKg / n).toFixed(2) : '',
  ];
  const percentLine = [
    'PERCENT',
    ...sums.flatMap((sum) => ['', totalKg ? ((sum.kg / totalKg) * 100).toFixed(2) : '']),
    '',
    totalKg ? '100.00' : '',
  ];
  const tuberPerKgLine = [
    'Total Tuber Per Kg',
    totalKg ? (totalQty / totalKg).toFixed(2) : '',
    ...new Array(sums.length * 2 + 1).fill(''),
  ];

  return [
    [`Container: ${currentContainer}`],
    [],
    headerTop.flat(),
    headerBottom,
    ...rows,
    [],
    totalLine,
    averageLine,
    percentLine,
    tuberPerKgLine,
  ];
}

function toClipboardText(matrix) {
  return matrix.map((row) => row.join('\t')).join('\r\n');
}

async function copyToClipboard() {
  const text = toClipboardText(buildMatrix());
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
    showMessage('Data disalin. Tempel (Ctrl+V) di Excel.', 'success');
  } catch (error) {
    showMessage(`Gagal menyalin: ${error.message}`, 'error');
  }
}

function exportExcel() {
  const matrix = buildMatrix();
  const escapeCell = (value) => String(value ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const table = `<table>${matrix.map((row) => `<tr>${row.map((cell) => `<td>${escapeCell(cell)}</td>`).join('')}</tr>`).join('')}</table>`;
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="UTF-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Arrival</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head><body>${table}</body></html>`;
  const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${currentContainer || 'arrival'}_ArrivalCheck.xls`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showMessage(`File Excel diunduh: ${link.download}`, 'success');
}

showButton.addEventListener('click', loadData);
containerSelect.addEventListener('change', () => {
  exportButton.disabled = true;
  copyButton.disabled = true;
  reportArrivalButton.disabled = !containerSelect.value;
});
refreshButton.addEventListener('click', loadContainers);
exportButton.addEventListener('click', exportExcel);
copyButton.addEventListener('click', copyToClipboard);

// --- Report Arrival Check / Report Berat Awal ---
const REPORT_CSS = `
body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 16px; }
.report-row { display: flex; gap: 12px; align-items: flex-start; }
.report-sheet { background: #fff; border: 1px solid #334155; padding: 14px; flex: 1 1 auto; min-width: 0; }
.report-sheet--small { min-width: 250px; }
.report-sheet--a4 { width: 210mm; max-width: 100%; min-height: 297mm; margin: 0 auto; display: flex; flex-direction: column; }
.report-sheet--a4 > .report-title { font-size: 17px; margin-bottom: 4px; }
.report-sheet--a4 > .report-date { text-align: center; font-size: 12px; margin-bottom: 12px; }
.report-sheet .report-row { flex-wrap: nowrap; flex: 1 1 auto; align-items: stretch; }
.report-form { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.report-form .report-meta { flex-direction: column; gap: 2px; font-size: 11px; }
.report-form .report-table { font-size: 11px; flex: 1 1 auto; height: 100%; }
.report-form .report-table th, .report-form .report-table td { padding: 2px 3px; }
.report-form .report-table tbody tr { height: 30px; }
.report-form .report-table td.report-kg { text-align: center; font-size: 14px; font-weight: 600; }
.report-title { margin: 0 0 8px; text-align: center; font-size: 15px; letter-spacing: 1px; }
.report-meta { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; margin-bottom: 8px; flex-wrap: wrap; }
.report-table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
.report-table th, .report-table td { border: 1px solid #334155; padding: 2px 4px; text-align: center; height: 18px; }
.report-table th { background: #e2e8f0; font-weight: 700; }
.report-table td { text-align: right; }
.report-table td.report-no, .report-table th.report-no { text-align: center; width: 26px; }
.report-table tbody tr:last-child td { border-bottom: 1px solid #334155; }
.report-footer { margin-top: 10px; font-size: 12px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
.report-checkby { display: flex; flex-direction: column; gap: 2px; }
.report-checkby .checkby-name { margin-left: 62px; }
.report-barcode-box { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 5px 8px; border: 1px solid #334155; border-radius: 3px; max-width: 260px; }
.report-qr { display: block; width: 120px; height: 120px; }
.report-barcode-caption { font-size: 8px; letter-spacing: .6px; text-align: center; word-break: break-all; }
.dotted { display: inline-block; min-width: 110px; border-bottom: 1px dotted #334155; }
`;

function reportDate() {
  return new Date().toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function reportQty(value) {
  if (value === null || value === undefined || value === '') return '';
  return num(value).toLocaleString('id-ID', { maximumFractionDigits: 0 });
}

function reportKg(value) {
  if (value === null || value === undefined || value === '') return '';
  return num(value).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// QR Code (library qrcode-generator di public/vendor) dengan logo di tengah.
// Logo dibaca sekali sebagai data URI agar ikut terekspor di file HTML.
let logoDataUrlPromise = null;
function loadLogoDataUrl() {
  if (!logoDataUrlPromise) {
    logoDataUrlPromise = fetch('/Logo.png')
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => new Promise((resolve) => {
        if (!blob) return resolve('');
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        return reader.readAsDataURL(blob);
      }))
      .catch(() => '');
  }
  return logoDataUrlPromise;
}

function qrSvg(text, logoUrl) {
  const qr = qrcode(0, 'H');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 2;
  const size = count + quiet * 2;
  let pathData = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) pathData += `M${col + quiet} ${row + quiet}h1v1h-1z`;
    }
  }
  let logo = '';
  if (logoUrl) {
    const logoSize = Math.round(count * 0.24);
    const logoPos = quiet + (count - logoSize) / 2;
    const pad = Math.max(1, Math.round(count * 0.02));
    logo = `<rect x="${logoPos - pad}" y="${logoPos - pad}" width="${logoSize + pad * 2}" height="${logoSize + pad * 2}" fill="#fff" rx="1"></rect>`
      + `<image href="${logoUrl}" x="${logoPos}" y="${logoPos}" width="${logoSize}" height="${logoSize}" preserveAspectRatio="xMidYMid meet"></image>`;
  }
  return `<svg class="report-qr" viewBox="0 0 ${size} ${size}" role="img" aria-label="QR Code ${escapeHtml(text)}">`
    + `<rect width="${size}" height="${size}" fill="#fff"></rect>`
    + `<path d="${pathData}" fill="#000"></path>${logo}</svg>`;
}

function reportDateCompact() {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
}

// Form Arrival Check (semua jenis defect + optional, Tubers/KG, 20 baris).
function arrivalReportSheet(containerNo, records, logoUrl) {
  const bySack = new Map();
  for (const record of records) bySack.set(Number(record.SackNo), record);
  const optionals = optionalNames(records);
  // Check by diisi UserID dari Arrival_Check_Tmp (unik, dipisah koma).
  const userIds = [...new Set(
    records.map((record) => String(record.UserID ?? '').trim()).filter(Boolean),
  )];
  const checkBy = userIds.join(', ') || '..................................';
  // QR Code: ContainerNo + UserID + Tanggal (YYYYMMDD).
  const qrText = `${containerNo}-${userIds.join('+') || 'NOUSER'}-${reportDateCompact()}`;
  const groups = [
    ...FIXED_TYPES.map((type) => ({ label: type.label, qty: type.qty, kg: type.kg })),
    ...optionals.map((name) => ({ label: name, optional: true })),
  ];
  const headTop = `<tr><th rowspan="2" class="report-no">No</th>${
    groups.map((group) => `<th colspan="2">${escapeHtml(group.label)}</th>`).join('')}</tr>`;
  const headBottom = `<tr>${groups.map(() => '<th>Tubers</th><th>KG</th>').join('')}</tr>`;
  const rows = [];
  for (let sack = 1; sack <= MAX_SACKS; sack += 1) {
    const record = bySack.get(sack);
    const cells = groups.map((group) => {
      if (!record) return '<td></td><td></td>';
      if (group.optional) {
        const value = (record.optionalDefects || {})[group.label] || {};
        return `<td>${reportQty(value.qty)}</td><td>${reportKg(value.kg)}</td>`;
      }
      return `<td>${reportQty(record[group.qty])}</td><td>${reportKg(record[group.kg])}</td>`;
    }).join('');
    rows.push(`<tr><td class="report-no">${sack}</td>${cells}</tr>`);
  }
  return `<div class="report-sheet">
    <h3 class="report-title">ARRIVAL CHECK</h3>
    <div class="report-meta">
      <span>CONTAINER NUMBER : <strong>${escapeHtml(containerNo)}</strong></span>
      <span>Date : <strong>${reportDate()}</strong></span>
    </div>
    <table class="report-table"><thead>${headTop}${headBottom}</thead><tbody>${rows.join('')}</tbody></table>
    <div class="report-footer">
      <div class="report-checkby">
        <div class="checkby-name">(${escapeHtml(checkBy)})</div>
        <div>Check by : <i class="dotted"></i></div>
      </div>
      <div class="report-barcode-box">
        ${qrSvg(qrText, logoUrl)}
        <div class="report-barcode-caption">${escapeHtml(qrText)}</div>
      </div>
    </div>
  </div>`;
}

// Form Berat Awal: kolom RAW dan KG terpisah; hanya KG (grossKg) yang berisi.
function beratAwalReportForm(containerNo, records) {
  const bySack = new Map();
  for (const record of records) bySack.set(Number(record.SackNo), record);
  const rows = [];
  for (let sack = 1; sack <= MAX_SACKS; sack += 1) {
    const record = bySack.get(sack);
    rows.push(`<tr><td class="report-no">${sack}</td><td></td><td class="report-kg">${record ? reportKg(record.grossKg) : ''}</td></tr>`);
  }
  return `<div class="report-form">
    <div class="report-meta">
      <span>No. Cont : <strong>${escapeHtml(containerNo)}</strong></span>
    </div>
    <table class="report-table">
      <thead><tr><th class="report-no">No</th><th>RAW</th><th>KG</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
  </div>`;
}

let reportPortrait = false;
let printPageStyle = null;

// Ukuran kertas saat print mengikuti jenis report (Arrival = landscape, Berat Awal = portrait).
function setPrintPageOrientation(portrait) {
  if (!printPageStyle) {
    printPageStyle = document.createElement('style');
    document.head.appendChild(printPageStyle);
  }
  printPageStyle.textContent = `@media print { @page { size: A4 ${portrait ? 'portrait' : 'landscape'}; margin: 8mm; } }`;
}

function showReport(title, html, fileBase, portrait = false) {
  reportTitle.textContent = title;
  reportBody.innerHTML = html;
  reportFileBase = fileBase || 'Report';
  reportPortrait = portrait;
  setPrintPageOrientation(portrait);
  reportCard.hidden = false;
  reportCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

reportArrivalButton.addEventListener('click', async () => {
  const containerNo = containerSelect.value;
  if (!containerNo) {
    showMessage('Pilih No Container terlebih dahulu.', 'error');
    return;
  }
  reportArrivalButton.disabled = true;
  try {
    const [body, logoUrl] = await Promise.all([
      request(`/api/arrival-checks?palletNo=${encodeURIComponent(containerNo)}&limit=5000`),
      loadLogoDataUrl(),
    ]);
    showReport(
      `Report Arrival Check · ${containerNo}`,
      arrivalReportSheet(containerNo, body.records || [], logoUrl),
      `${containerNo}_ReportArrivalCheck`,
    );
  } catch (error) {
    showMessage(`Gagal membuat report: ${error.message}`, 'error');
  } finally {
    reportArrivalButton.disabled = false;
  }
});

function fillBeratAwalSelects() {
  const options = '<option value="">— Pilih container —</option>'
    + containerNames.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  beratAwalSelects.forEach((select) => { select.innerHTML = options; });
  // Default: container pertama; container lain opsional (bisa 1-3).
  if (containerNames[0]) beratAwalSelects[0].value = containerNames[0];
}

function closeBeratAwalModal() {
  beratAwalModal.hidden = true;
  beratAwalMessage.textContent = '';
}

reportBeratAwalButton.addEventListener('click', () => {
  if (containerNames.length === 0) {
    showMessage('Belum ada container yang bisa dipilih.', 'error');
    return;
  }
  fillBeratAwalSelects();
  beratAwalModal.hidden = false;
});

beratAwalShow.addEventListener('click', async () => {
  // User bisa memilih 1-3 container; yang kosong diabaikan.
  const picks = beratAwalSelects.map((select) => select.value).filter(Boolean);
  if (picks.length === 0) {
    beratAwalMessage.textContent = 'Pilih minimal 1 No Container.';
    beratAwalMessage.className = 'form-message error';
    return;
  }
  if (new Set(picks).size !== picks.length) {
    beratAwalMessage.textContent = 'No Container tidak boleh sama.';
    beratAwalMessage.className = 'form-message error';
    return;
  }
  beratAwalShow.disabled = true;
  try {
    const results = await Promise.all(picks.map((containerNo) => (
      request(`/api/arrival-checks?palletNo=${encodeURIComponent(containerNo)}&limit=5000`)
    )));
    const forms = picks.map((containerNo, index) => (
      beratAwalReportForm(containerNo, results[index].records || [])
    )).join('');
    closeBeratAwalModal();
    // 3 container dalam satu lembar A4 portrait; judul & tanggal hanya sekali di tengah.
    showReport(
      'Report Berat Awal',
      `<div class="report-sheet report-sheet--a4">
        <h3 class="report-title">ARRIVAL CHECK</h3>
        <div class="report-date">Date : <strong>${reportDate()}</strong></div>
        <div class="report-row">${forms}</div>
      </div>`,
      'ReportBeratAwal',
      true,
    );
  } catch (error) {
    beratAwalMessage.textContent = `Gagal membuat report: ${error.message}`;
    beratAwalMessage.className = 'form-message error';
  } finally {
    beratAwalShow.disabled = false;
  }
});

beratAwalCancel.addEventListener('click', closeBeratAwalModal);
beratAwalClose.addEventListener('click', closeBeratAwalModal);
beratAwalModal.addEventListener('click', (event) => {
  if (event.target === beratAwalModal) closeBeratAwalModal();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !beratAwalModal.hidden) closeBeratAwalModal();
});

closeReportButton.addEventListener('click', () => {
  reportCard.hidden = true;
  reportBody.innerHTML = '';
});

printReportButton.addEventListener('click', () => {
  window.print();
});

downloadReportButton.addEventListener('click', () => {
  const pageCss = `@page { size: A4 ${reportPortrait ? 'portrait' : 'landscape'}; margin: 8mm; }`;
  const html = `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8">`
    + `<title>${escapeHtml(reportTitle.textContent)}</title><style>${pageCss}${REPORT_CSS}</style></head>`
    + `<body>${reportBody.innerHTML}</body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${reportFileBase}.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showMessage(`File report diunduh: ${link.download}`, 'success');
});

// Ringkasan Container ikut bergerak saat grid Data Arrival di-scroll horizontal.
if (dataWrap && totalsWrap) {
  dataWrap.addEventListener('scroll', () => {
    totalsWrap.scrollLeft = dataWrap.scrollLeft;
  });
}

loadContainers();

// Buat parameter q terenkripsi untuk URL /api/Download (dipakai barcode).
// Contoh: node tools/encrypt-link.js "ContainerNo=CXRU1589061&Type=Report"
const config = require('../src/config');
const { encryptPayload } = require('../src/linkcrypt');

const text = process.argv.slice(2).join(' ').trim() || 'ContainerNo=CXRU1589061&Type=Report';
const token = encryptPayload(text, config.downloadSalt);
console.log(`Isi    : ${text}`);
console.log(`q      : ${token}`);
console.log(`URL    : http://<server>:${config.port}/api/Download?q=${token}`);

const config = require('./config');

// Normalisasi nomor Indonesia ke format internasional tanpa '+':
// '0812-3456' -> '628123456', '+62 812 3456' -> '628123456'.
function normalizeWhatsAppNo(value) {
  let digits = String(value ?? '').replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

// Daftar nomor dipisah koma/titik koma; nomor yang tidak valid dibuang.
function parseWhatsAppList(value) {
  return String(value ?? '')
    .split(/[,;]+/)
    .map((item) => normalizeWhatsAppNo(item))
    .filter(Boolean);
}

function whatsAppConfigured() {
  return Boolean(config.waToken && config.waPhoneNumberId);
}

// Kirim teks lewat gateway Fonnte (token dari halaman /Control). Melempar error bila gagal.
async function sendFonnteText(token, target, message) {
  const cleanToken = String(token ?? '').trim();
  if (!cleanToken) throw new Error('Token Fonnte belum diisi (halaman /Control)');
  const number = normalizeWhatsAppNo(target);
  if (!number) throw new Error(`Nomor WhatsApp tidak valid: ${target}`);
  const url = `https://api.fonnte.com/send?token=${encodeURIComponent(cleanToken)}`
    + `&target=${encodeURIComponent(number)}&message=${encodeURIComponent(message)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const body = await response.json().catch(() => ({}));
  const failed = body.status === false || String(body.status).toLowerCase() === 'false';
  if (!response.ok || failed) {
    const detail = body.reason || body.message || `HTTP ${response.status}`;
    throw new Error(`Gagal mengirim WhatsApp (Fonnte): ${detail}`);
  }
  return body;
}

// Kirim teks lewat WhatsApp Cloud API (Meta). Melempar error bila gagal.
async function sendWhatsAppText(to, text) {
  if (!whatsAppConfigured()) {
    throw new Error('WhatsApp Cloud API belum dikonfigurasi (WA_TOKEN/WA_PHONE_NUMBER_ID)');
  }
  const number = normalizeWhatsAppNo(to);
  if (!number) throw new Error(`Nomor WhatsApp tidak valid: ${to}`);
  const url = `https://graph.facebook.com/${config.waApiVersion}/${config.waPhoneNumberId}/messages`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.waToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: number,
      type: 'text',
      text: { body: text },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = body?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Gagal mengirim WhatsApp: ${detail}`);
  }
  return body;
}

module.exports = {
  normalizeWhatsAppNo,
  parseWhatsAppList,
  whatsAppConfigured,
  sendWhatsAppText,
  sendFonnteText,
};

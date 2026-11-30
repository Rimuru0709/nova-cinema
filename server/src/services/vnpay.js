import { createHmac, timingSafeEqual } from 'node:crypto';

export const SANDBOX_URL = 'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html';
export function vnpayConfig(env = process.env) {
  const tmnCode = env.VNPAY_TMN_CODE?.trim(), secret = env.VNPAY_HASH_SECRET?.trim();
  if (!tmnCode || !secret || !env.VNPAY_RETURN_URL || !env.CLIENT_URL) {
    throw Object.assign(new Error('Chưa cấu hình VNPAY Sandbox. Cần TmnCode, HashSecret, Return URL và CLIENT_URL trong server/.env.'), { statusCode: 503 });
  }
  const returnUrl = new URL(env.VNPAY_RETURN_URL), clientUrl = new URL(env.CLIENT_URL);
  for (const url of [returnUrl, clientUrl]) {
    if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) throw new Error('URL VNPAY phải dùng HTTPS hoặc localhost.');
  }
  if (returnUrl.hash) throw new Error('VNPAY_RETURN_URL phải trỏ tới API, không chứa #.');
  return { tmnCode, secret, returnUrl: returnUrl.href, clientUrl: clientUrl.href };
}
const encode = value => encodeURIComponent(String(value)).replace(/%20/g, '+');
export function signingText(params) {
  return Object.keys(params).filter(k => k !== 'vnp_SecureHash' && k !== 'vnp_SecureHashType').sort()
    .map(k => `${encode(k)}=${encode(params[k])}`).join('&');
}
export const sign = (params, secret) => createHmac('sha512', secret).update(signingText(params), 'utf8').digest('hex');
export function readSignedQuery(originalUrl, config) {
  const params = {};
  for (const [key, value] of new URL(originalUrl, 'http://localhost').searchParams) {
    if (!key.startsWith('vnp_') || Object.hasOwn(params, key) || value.length > 1000) return null;
    params[key] = value;
  }
  if (!/^[a-f\d]{128}$/i.test(params.vnp_SecureHash || '')) return null;
  if (!timingSafeEqual(Buffer.from(sign(params, config.secret), 'hex'), Buffer.from(params.vnp_SecureHash, 'hex'))) return null;
  if (params.vnp_TmnCode !== config.tmnCode || !/^VN[a-f\d]{32}$/.test(params.vnp_TxnRef || '') || !/^\d+$/.test(params.vnp_Amount || '') || !Number.isSafeInteger(Number(params.vnp_Amount)) || !/^\d{2}$/.test(params.vnp_ResponseCode || '') || !/^\d{2}$/.test(params.vnp_TransactionStatus || '')) return null;
  return params;
}
export function vnDate(date) {
  return new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 19).replace(/[-T:]/g, '');
}
export function paymentUrl({ reference, amount, expiresAt, ip, now = new Date() }, config) {
  if (!Number.isSafeInteger(amount) || amount < 5000 || !Number.isSafeInteger(amount * 100)) throw Object.assign(new Error('VNPAY yêu cầu số tiền hợp lệ từ 5.000 đồng.'), { statusCode: 400 });
  const params = { vnp_Version: '2.1.0', vnp_Command: 'pay', vnp_TmnCode: config.tmnCode,
    vnp_Amount: amount * 100, vnp_CurrCode: 'VND', vnp_TxnRef: reference,
    vnp_OrderInfo: `Thanh toan ve NOVA ${reference}`, vnp_OrderType: 'other',
    vnp_Locale: 'vn', vnp_ReturnUrl: config.returnUrl, vnp_IpAddr: ip,
    vnp_CreateDate: vnDate(now), vnp_ExpireDate: vnDate(expiresAt) };
  return `${SANDBOX_URL}?${signingText(params)}&vnp_SecureHash=${sign(params, config.secret)}`;
}

import { createHmac, timingSafeEqual } from 'node:crypto';

export const MOMO_CREATE_URL = 'https://test-payment.momo.vn/v2/gateway/api/create';
const requestFields = ['accessKey', 'amount', 'extraData', 'ipnUrl', 'orderId', 'orderInfo', 'partnerCode', 'redirectUrl', 'requestId', 'requestType'];
const notificationFields = ['accessKey', 'amount', 'extraData', 'message', 'orderId', 'orderInfo', 'orderType', 'partnerCode', 'payType', 'requestId', 'responseTime', 'resultCode', 'transId'];
const error = message => Object.assign(new Error(message), { statusCode: 503 });

export function momoConfig(env = process.env) {
  const partnerCode = env.MOMO_PARTNER_CODE?.trim(), accessKey = env.MOMO_ACCESS_KEY?.trim(), secret = env.MOMO_SECRET_KEY?.trim();
  if (!partnerCode || !accessKey || !secret || !env.MOMO_IPN_URL || !env.MOMO_REDIRECT_URL || !env.CLIENT_URL) throw error('MoMo Sandbox chưa được cấu hình trên máy chủ.');
  const ipn = new URL(env.MOMO_IPN_URL), redirect = new URL(env.MOMO_REDIRECT_URL), client = new URL(env.CLIENT_URL);
  for (const url of [ipn, redirect, client]) {
    if (url.username || url.password || url.hash || url.search || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) throw error('Địa chỉ MoMo phải dùng HTTPS, không chứa tài khoản, query hoặc hash.');
  }
  // An IPN must be reachable by MoMo, even when the client is tested locally.
  if (ipn.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(ipn.hostname)) throw error('MoMo IPN cần địa chỉ HTTPS công khai.');
  return { partnerCode, accessKey, secret, ipnUrl: ipn.href, redirectUrl: redirect.href, clientUrl: client.href };
}

const hmac = (fields, data, config) => createHmac('sha256', config.secret)
  .update(fields.map(key => `${key}=${key === 'accessKey' ? config.accessKey : data[key]}`).join('&'), 'utf8').digest('hex');
export const signNotification = (data, config) => hmac(notificationFields, data, config);
export const signRequest = (data, config) => hmac(requestFields, data, config);

export function createPayload(reference, amount, config) {
  if (!/^MM[a-f\d]{32}$/.test(reference) || !Number.isSafeInteger(amount) || amount < 1000 || amount > 50000000) throw Object.assign(new Error('MoMo yêu cầu số tiền từ 1.000 đến 50.000.000 đồng.'), { statusCode: 400 });
  return { partnerCode: config.partnerCode, requestId: reference, orderId: reference, amount,
    orderInfo: `Thanh toan ve NOVA ${reference}`, redirectUrl: config.redirectUrl, ipnUrl: config.ipnUrl,
    requestType: 'captureWallet', extraData: '', autoCapture: true, lang: 'vi' };
}

export function readNotification(value, config) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  for (const key of notificationFields.filter(k => k !== 'accessKey')) {
    if (!['string', 'number'].includes(typeof value[key]) || String(value[key]).length > 2000) return null;
  }
  if (!/^[a-f\d]{64}$/i.test(value.signature || '') || value.partnerCode !== config.partnerCode
    || !/^MM[a-f\d]{32}$/.test(value.orderId) || value.requestId !== value.orderId
    || !/^\d+$/.test(String(value.amount)) || !Number.isSafeInteger(Number(value.amount))
    || !/^\d+$/.test(String(value.resultCode)) || !Number.isSafeInteger(Number(value.resultCode))
    || !/^\d+$/.test(String(value.responseTime)) || !Number.isSafeInteger(Number(value.responseTime))
    || !/^\d+$/.test(String(value.transId)) || (typeof value.transId === 'number' && !Number.isSafeInteger(value.transId))) return null;
  if (!timingSafeEqual(Buffer.from(signNotification(value, config), 'hex'), Buffer.from(value.signature, 'hex'))) return null;
  if (Number(value.resultCode) === 0 && !/^[1-9]\d{0,99}$/.test(String(value.transId))) return null;
  return { ...value, amount: Number(value.amount), resultCode: Number(value.resultCode) };
}

export function sandboxPayUrl(value) {
  const url = new URL(value);
  if (url.origin !== 'https://test-payment.momo.vn' || url.username || url.password || !url.pathname.startsWith('/v2/gateway/')) throw error('Địa chỉ thanh toán MoMo Sandbox không hợp lệ.');
  return url.href;
}

export async function createMomoPayment(payload, config, fetcher = fetch) {
  // Only the server calls MoMo. Never send keys or signatures to the client.
  const response = await fetcher(MOMO_CREATE_URL, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ ...payload, signature: signRequest(payload, config) }) });
  let data;
  try { data = await response.json(); }
  catch { throw Object.assign(error('Chưa kết nối được cổng MoMo. Vui lòng thử lại cùng đơn sau; nếu đã thanh toán, hãy kiểm tra Vé của tôi.'), { gatewayHttpStatus: response.status }); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw error('Cổng MoMo trả về kết quả không hợp lệ. Vui lòng kiểm tra đơn trước khi thử lại.');
  if (!response.ok || data.resultCode !== 0) throw error(`MoMo chưa tạo được trang thanh toán${Number.isInteger(data?.resultCode) ? ` (mã ${data.resultCode})` : ''}. Có thể thử lại cùng đơn; không tạo giao dịch mới khi chưa rõ kết quả.`);
  if (data.partnerCode !== payload.partnerCode || data.orderId !== payload.orderId || data.requestId !== payload.requestId || Number(data.amount) !== payload.amount) throw error('Thông tin MoMo trả về không khớp đơn hàng.');
  return sandboxPayUrl(data.payUrl);
}

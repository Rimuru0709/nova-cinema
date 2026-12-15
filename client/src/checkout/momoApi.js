import { paymentError } from './paymentError.js';

export async function momoApi(path, body, signal) {
  const response = await fetch('/api/payments/momo' + path, {
    credentials: 'same-origin', cache: 'no-store', signal,
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const value = await response.json().catch(() => null);
  if (!response.ok || !value?.success) throw Object.assign(new Error(paymentError(value?.message) || 'Không kết nối được dịch vụ thanh toán MoMo.'), { status: response.status });
  return value.data;
}
export function assertMomoSandboxUrl(value) {
  const url = new URL(value);
  if (url.origin !== 'https://test-payment.momo.vn' || url.username || url.password || !url.pathname.startsWith('/v2/gateway/')) throw new Error('Địa chỉ MoMo không hợp lệ.');
  return url.href;
}

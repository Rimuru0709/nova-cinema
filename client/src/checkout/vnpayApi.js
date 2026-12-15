import { paymentError } from './paymentError.js';

export async function vnpayApi(path, body, signal) {
  const response = await fetch('/api/payments/vnpay' + path, {
    credentials: 'same-origin', cache: 'no-store', signal,
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const value = await response.json().catch(() => null);
  if (!response.ok || !value?.success) throw Object.assign(new Error(paymentError(value?.message) || 'Không kết nối được VNPAY.'), { status: response.status });
  return value.data;
}
export function assertSandboxUrl(value) {
  const url = new URL(value);
  if (url.origin !== 'https://sandbox.vnpaytest.vn' || url.pathname !== '/paymentv2/vpcpay.html') throw new Error('Địa chỉ VNPAY không hợp lệ.');
  return url.href;
}

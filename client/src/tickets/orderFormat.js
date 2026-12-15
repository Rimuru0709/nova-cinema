export const money = value => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(value) || 0);
export const dateTime = value => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
  : '—';
export const statusNames = {
  paid: 'Đã thanh toán',
  pending: 'Chờ thanh toán',
  payment_failed: 'Thanh toán thất bại',
  expired: 'Hết hạn giữ ghế',
  cancelled: 'Đã hủy',
  'simulated-success': 'Vé mẫu',
};
export const isManualTransfer = method => method === 'atm_transfer' || method === 'momo_qr';
export const methodNames = {
  atm_transfer: 'Chuyển khoản ATM',
  momo_qr: 'MoMo QR cá nhân', momo_demo: 'Ví MoMo mẫu', momo_sandbox: 'MoMo',
  vnpay_sandbox: 'VNPAY', refund_mock: 'Hoàn tiền đơn mẫu', momo: 'Ví MoMo',
  vnpay: 'VNPAY', card: 'Thẻ quốc tế', mock: 'Giao dịch mẫu',
};

// Older browser receipts saved display labels instead of method IDs.
export function paymentLabel(method) {
  const legacy = { 'Thẻ quốc tế — mô phỏng': 'Thẻ quốc tế', 'VNPAY Sandbox': 'VNPAY', 'MoMo Demo': 'Ví MoMo mẫu', 'MoMo Sandbox': 'MoMo' };
  return methodNames[method] || legacy[method] || method;
}

export function paymentReason(payment) {
  if (payment.method === 'refund_mock') return 'Khách đã hủy vé và trả ghế.';
  if (payment.status === 'pending' && ['momo_sandbox', 'vnpay_sandbox'].includes(payment.method)) {
    return 'Rạp cần đối chiếu giao dịch trước khi phát hành vé.';
  }
  return payment.failure_reason?.replace(/(MoMo|VNPAY) Sandbox/gi, '$1');
}

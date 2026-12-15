// Keep environment names and setup commands in the API diagnostics only.
export function paymentError(message) {
  if (typeof message !== 'string') return '';
  if (/sandbox|thử nghiệm|mô phỏng|\bdemo\b|npm run|server\/\.env/i.test(message)) {
    return 'Phương thức thanh toán này chưa khả dụng. Vui lòng chọn phương thức khác.';
  }
  return message;
}

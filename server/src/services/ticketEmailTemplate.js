import QRCode from 'qrcode';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = value => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(value));
const date = value => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));

export async function ticketEmailMessage(order, { clientUrl, from, recipient, messageKey }) {
  if (order.status !== 'paid' || !/^NOVA-[a-f0-9-]{36}$/i.test(order.qr_token || '')) throw new Error('TICKET_NOT_PAID');
  const link = new URL(clientUrl);
  link.hash = 'xac-nhan-dat-ve/' + encodeURIComponent(order.booking_code);
  const seats = order.seats.map(s => s.seat_label).join(', ');
  const items = order.items.map(i => `${i.quantity} × ${i.product_name} — ${money(Number(i.quantity) * Number(i.unit_price))}`);
  const method = ({ vnpay_sandbox: 'VNPAY', momo: 'MoMo (mô phỏng)', card: 'Thẻ (mô phỏng)', mock: 'Mô phỏng' })[order.method] || order.method;
  const fields = [
    ['Mã đơn', order.booking_code], ['Phim', order.movie_title], ['Rạp', order.cinema_name], ['Phòng', order.room_name],
    ['Suất chiếu', date(order.starts_at) + ' (giờ Việt Nam)'], ['Ghế', seats], ['Phương thức', method],
    ['Thanh toán lúc', date(order.paid_at)], ['Tiền vé', money(order.ticket_subtotal)], ['Bắp nước', money(order.product_subtotal)],
  ];
  const rows = fields.map(([label, value]) => `<tr><td style="padding:8px 0;color:#aabed3;vertical-align:top">${escape(label)}</td><td style="padding:8px 0 8px 16px;text-align:right;color:#e3edfc;overflow-wrap:anywhere">${escape(value)}</td></tr>`).join('');
  return {
    from, to: { address: recipient }, messageId: `<nova-ticket-${messageKey}@${new URL(clientUrl).hostname}>`,
    subject: `NOVA CINEMA • Vé đã xác nhận ${order.booking_code}`,
    text: [`NOVA CINEMA — Đặt vé thành công`, `Xin chào ${order.full_name},`, ...fields.map(([k, v]) => `${k}: ${v}`), ...items,
      `Tổng tiền: ${money(order.total_amount)}`, `Mã vé: ${order.qr_token}`, `Xem vé (đăng nhập tài khoản đặt vé): ${link.href}`,
      'Mã QR vé được đính kèm trong email.'].join('\n'),
    html: `<!doctype html><html lang="vi"><body style="margin:0;background:#031727;font-family:Arial,sans-serif;color:#e3edfc"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#10293f;border-radius:16px"><tr><td style="padding:28px">
      <p style="color:#ffd074;font-weight:bold;letter-spacing:2px;margin:0 0 28px">NOVA CINEMA</p>
      <p style="color:#67dfaa;font-size:32px;margin:0">✓</p><h1 style="font-size:26px;margin:12px 0">Đặt vé thành công!</h1>
      <p style="color:#aabed3;line-height:1.7">Xin chào ${escape(order.full_name)}, vé của bạn đã được xác nhận. Thông tin đặt vé ở bên dưới.</p>
      <table width="100%" cellspacing="0" cellpadding="0" style="font-size:14px">${rows}</table>
      ${items.length ? `<p style="color:#ffd074">Bắp nước đi kèm</p><ul style="padding-left:20px;line-height:1.8;font-size:14px">${items.map(i => `<li>${escape(i)}</li>`).join('')}</ul>` : ''}
      <p style="border-top:1px solid #30485e;padding-top:20px">Tổng tiền <strong style="float:right;color:#ffd074;font-size:22px">${escape(money(order.total_amount))}</strong></p>
      <div style="text-align:center;padding:20px 0"><img src="cid:nova-ticket-qr" width="220" height="220" alt="Mã QR vé điện tử" style="background:white;border-radius:8px;max-width:100%;height:auto" /><p style="font-size:12px;overflow-wrap:anywhere;color:#aabed3">${escape(order.qr_token)}</p>
      <a href="${escape(link.href)}" style="display:inline-block;background:#ffd074;color:#30220b;padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:bold">Xem vé của tôi</a></div>
      <p style="color:#aabed3;font-size:12px;line-height:1.7">Đăng nhập đúng tài khoản đặt vé để xem chi tiết. Nếu không thấy ảnh QR, bạn có thể mở ảnh đính kèm hoặc xem vé trên website.</p>
      </td></tr></table></td></tr></table></body></html>`,
    attachments: [{ filename: 'NOVA-QR.png', content: await QRCode.toBuffer(order.qr_token, { width: 300, margin: 4, errorCorrectionLevel: 'M' }), contentType: 'image/png', cid: 'nova-ticket-qr' }],
  };
}

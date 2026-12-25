import QRCode from 'qrcode';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = value => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(value));
const date = value => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));

export async function ticketEmailMessage(order, { clientUrl, from, recipient, messageKey }) {
  if (order.status !== 'paid' || !/^NOVA-[a-f0-9-]{36}$/i.test(order.qr_token || '')) throw new Error('TICKET_NOT_PAID');
  const link = new URL(clientUrl);
  // Use a unique Content-ID per message, including resends of the same ticket.
  const qrCid = `qr-${messageKey}@novacinema.id.vn`;
  link.hash = 'xac-nhan-dat-ve/' + encodeURIComponent(order.booking_code);
  const seats = order.seats.map(s => s.seat_label).join(', ');
  const items = order.items.map(i => `${i.quantity} × ${i.product_name} — ${money(Number(i.quantity) * Number(i.unit_price))}`);
  const method = ({ vnpay_sandbox: 'VNPAY', momo_sandbox: 'MoMo', atm_transfer: 'Chuyển khoản ATM', momo_qr: 'Chuyển khoản QR cá nhân', momo_demo: 'Ví MoMo mẫu', card: 'Thẻ mẫu', mock: 'Giao dịch mẫu' })[order.method] || order.method;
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
      'Nếu không thấy mã QR, hãy mở Vé của tôi trên NOVA Cinema.'].join('\n'),
    html: `<!doctype html><html lang="vi"><body style="margin:0;background:#031727;font-family:Arial,sans-serif;color:#e3edfc"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#10293f;border-radius:16px"><tr><td style="padding:28px">
      <p style="color:#ffd074;font-weight:bold;letter-spacing:2px;margin:0 0 28px">NOVA CINEMA</p>
      <p style="color:#67dfaa;font-size:32px;margin:0">✓</p><h1 style="font-size:26px;margin:12px 0">Đặt vé thành công!</h1>
      <p style="color:#aabed3;line-height:1.7">Xin chào ${escape(order.full_name)}, vé của bạn đã được xác nhận. Thông tin đặt vé ở bên dưới.</p>
      <table width="100%" cellspacing="0" cellpadding="0" style="font-size:14px">${rows}</table>
      ${items.length ? `<p style="color:#ffd074">Bắp nước đi kèm</p><ul style="padding-left:20px;line-height:1.8;font-size:14px">${items.map(i => `<li>${escape(i)}</li>`).join('')}</ul>` : ''}
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #30485e;table-layout:fixed">
        <tr><td style="padding-top:18px" width="36%">Tổng tiền</td>
          <td align="right" style="padding-top:18px;color:#ffd074;font-weight:bold;font-size:22px">${escape(money(order.total_amount))}</td></tr>
        <tr><td colspan="2" align="center" style="padding:24px 0 0;text-align:center">
          <img src="cid:${qrCid}" width="222" height="222" alt="Mã QR vé điện tử" style="display:block;margin:0 auto;width:100%;max-width:222px;height:auto;border:0;background:#fff;color:#10293f;border-radius:8px" />
        </td></tr>
        <tr><td colspan="2" align="center" style="padding:12px 0 16px;font-size:12px;word-break:break-all;color:#aabed3">${escape(order.qr_token)}</td></tr>
        <tr><td colspan="2" align="center" style="padding-bottom:16px"><a href="${escape(link.href)}" style="display:inline-block;background:#ffd074;color:#30220b;padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:bold">Xem vé của tôi</a></td></tr>
      </table>
      <p style="color:#aabed3;font-size:12px;line-height:1.7">Nếu ảnh QR chưa hiển thị, hãy đăng nhập NOVA Cinema bằng tài khoản đặt vé và mở mục Vé của tôi.</p>
      </td></tr></table></td></tr></table></body></html>`,
    attachments: [{
      filename: false, contentType: 'image/png', contentDisposition: 'inline',
      cid: qrCid, headers: { 'X-Attachment-Id': qrCid },
      content: await QRCode.toBuffer(order.qr_token, { scale: 12, margin: 4, errorCorrectionLevel: 'M' }),
    }],
  };
}

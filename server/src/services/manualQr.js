import pool from '../config/db.js';
import { issueTicket, validateHeldSeats } from '../controllers/checkoutController.js';

export const manualQr = () => process.env.MOMO_MODE === 'manual';
const fail = (statusCode, message) => { throw Object.assign(new Error(message), { statusCode }); };

export async function qrPayload(req, res) {
  if (!manualQr() || !process.env.MOMO_QR_PAYLOAD) fail(503, 'Chưa cấu hình QR cá nhân.');
  const [[row]] = await pool.query(`SELECT b.total_amount FROM bookings b JOIN seat_holds h ON h.id=b.hold_id
    JOIN showtimes s ON s.id=b.showtime_id
    WHERE b.booking_code=? AND b.user_id=? AND b.status IN ('pending','payment_failed')
      AND h.status='active' AND h.expires_at>NOW() AND s.status='scheduled' AND s.starts_at>NOW()
      AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id=b.id
        AND p.method IN ('momo_qr','atm_transfer','momo_sandbox','vnpay_sandbox'))`, [req.params.code, res.locals.account.id]);
  if (!row) fail(409, 'Đơn không còn mở thanh toán QR. Hãy kiểm tra Vé của tôi.');
  res.json({ success: true, data: { payload: process.env.MOMO_QR_PAYLOAD, total: Number(row.total_amount) } });
}

// The role-protected route decides which action to take, never a client-supplied flag.
export const reportQr = (req, res) => recordTransfer(req, res, 'momo_qr', false);
export const approveQr = (req, res) => recordTransfer(req, res, 'momo_qr', true);
export const reportAtm = (req, res) => recordTransfer(req, res, 'atm_transfer', false);
export const approveAtm = (req, res) => recordTransfer(req, res, 'atm_transfer', true);

function readAtmReport({ bankName, cardLast4, cardholderName, phone }) {
  const bank = typeof bankName === 'string' ? bankName.trim() : '';
  const holder = typeof cardholderName === 'string' ? cardholderName.trim() : '';
  const contact = typeof phone === 'string' ? phone.replace(/[\s.-]/g, '') : '';
  if (bank.length > 100 || !/\p{L}/u.test(bank) || /[\r\n]/.test(bank) || bank.replace(/\D/g, '').length > 6) {
    fail(400, 'Tên ngân hàng không hợp lệ.');
  }
  if (typeof cardLast4 !== 'string' || !/^\d{4}$/.test(cardLast4)) fail(400, 'Chỉ nhập 4 số cuối của thẻ.');
  if (holder.length > 100 || !/\p{L}/u.test(holder) || /[\d\r\n]/.test(holder)) fail(400, 'Tên chủ thẻ không hợp lệ.');
  if (!/^(?:0|\+84)\d{9}$/.test(contact)) fail(400, 'Số điện thoại không hợp lệ.');
  return { bank, cardLast4, holder, contact };
}

async function recordTransfer(req, res, method, approving) {
  if (!req.is('application/json')) fail(415, 'Cần gửi dữ liệu JSON.');
  if (method === 'momo_qr' && !approving && (!manualQr() || !process.env.MOMO_QR_PAYLOAD)) fail(409, 'Chưa bật QR cá nhân.');
  const [[found]] = await pool.query('SELECT id,user_id,hold_id FROM bookings WHERE booking_code=?', [req.params.code]);
  if (!found || (!approving && String(found.user_id) !== String(res.locals.account.id))) fail(404, 'Không tìm thấy đơn.');
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [[hold]] = await db.query('SELECT *, expires_at>NOW() AS valid FROM seat_holds WHERE id=? FOR UPDATE', [found.hold_id]);
    const [[order]] = await db.query('SELECT * FROM bookings WHERE id=? FOR UPDATE', [found.id]);
    const [payments] = await db.query(`SELECT * FROM payments WHERE booking_id=?
      AND method IN ('momo_qr','atm_transfer','momo_sandbox','vnpay_sandbox') FOR UPDATE`, [order.id]);
    if (payments.some(p => p.method !== method)) fail(409, 'Đơn đã gửi cổng khác. Không chuyển thêm tiền.');
    const payment = payments[0];
    if (Number(order.total_amount) !== req.body?.expectedTotal) fail(409, 'Số tiền đã thay đổi. Vui lòng kiểm tra lại.');
    if (payment?.status === 'succeeded' && order.status === 'paid') {
      await db.commit();
      return res.json({ success: true, data: { status: 'paid' } });
    }
    if (!hold?.valid || hold.status !== 'active' || !['pending','payment_failed'].includes(order.status)) {
      fail(409, 'Đã hết hạn hoặc đơn đã xử lý. Nếu đã chuyển tiền, hãy liên hệ NOVA để đối soát.');
    }
    if (approving) {
      if (!payment || payment.status !== 'pending' || Number(payment.amount) !== Number(order.total_amount)) fail(409, 'Không có giao dịch khớp với đơn.');
      await validateHeldSeats(db, order, hold);
      await db.query("UPDATE payments SET status='succeeded', completed_at=NOW() WHERE id=?", [payment.id]);
      await issueTicket(db, order, hold);
    } else if (!payment) {
      const report = method === 'atm_transfer' ? readAtmReport(req.body) : null;
      await validateHeldSeats(db, order, hold);
      const [inserted] = await db.query(`INSERT INTO payments (booking_id,transaction_code,method,is_mock,amount,status)
        VALUES (?,?,?,FALSE,?,'pending')`, [order.id, (method === 'atm_transfer' ? 'ATM-' : 'QR-') + order.booking_code, method, order.total_amount]);
      if (report) {
        await db.query('INSERT INTO atm_transfer_reports (payment_id,bank_name,card_last4,cardholder_name,contact_phone) VALUES (?,?,?,?,?)',
          [inserted.insertId, report.bank, report.cardLast4, report.holder, report.contact]);
      }
      await db.query("UPDATE bookings SET status='pending' WHERE id=?", [order.id]);
    }
    await db.commit();
    res.json({ success: true, data: { status: approving ? 'paid' : 'pending' } });
  } catch (error) { await db.rollback(); throw error; }
  finally { db.release(); }
}

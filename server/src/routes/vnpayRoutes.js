import express from 'express';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import pool from '../config/db.js';
import { requireSession } from './auth.js';
import { paymentUrl, readSignedQuery, vnpayConfig } from '../services/vnpay.js';
import { enqueueTicketEmail } from '../services/ticketEmail.js';

const router = express.Router();
const fail = (statusCode, message) => { throw Object.assign(new Error(message), { statusCode }); };
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/config', (_req, res) => {
  try { vnpayConfig(); res.json({ success: true, data: { configured: true, environment: 'sandbox' } }); }
  catch { res.json({ success: true, data: { configured: false, environment: 'sandbox' } }); }
});

router.post('/create', requireSession, async (req, res) => {
  const config = vnpayConfig();
  const id = req.body?.bookingId;
  if (!Number.isSafeInteger(Number(id)) || Number(id) < 1) fail(400, 'Mã đơn không hợp lệ.');
  const [found] = await pool.query('SELECT hold_id FROM bookings WHERE id=? AND user_id=?', [id, res.locals.account.id]);
  if (!found[0]) fail(404, 'Không tìm thấy đơn hàng của bạn.');
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [[hold]] = await db.query('SELECT *, expires_at > NOW() AS valid FROM seat_holds WHERE id=? FOR UPDATE', [found[0].hold_id]);
    const [[order]] = await db.query('SELECT * FROM bookings WHERE id=? FOR UPDATE', [id]);
    const [otherGateway] = await db.query("SELECT id FROM payments WHERE booking_id=? AND method IN ('momo_sandbox','momo_qr','atm_transfer') LIMIT 1", [id]);
    if (otherGateway.length) fail(409, 'Đơn đã gửi MoMo. Hãy hoàn tất hoặc kiểm tra đơn đó trước; chọn lại ghế nếu muốn đổi cổng.');
    if (order.status === 'paid') fail(409, 'Đơn đã thanh toán. Vui lòng xem Vé của tôi.');
    if (!hold?.valid || hold.status !== 'active' || !['pending', 'payment_failed'].includes(order.status)) fail(409, 'Phiên giữ ghế đã hết hạn hoặc bị hủy.');
    const [[show]] = await db.query("SELECT id FROM showtimes WHERE id=? AND status='scheduled' AND starts_at>NOW() FOR SHARE", [order.showtime_id]);
    if (!show) fail(409, 'Suất chiếu không còn mở đặt vé.');
    const [prior] = await db.query(`SELECT a.* FROM vnpay_attempts a JOIN payments p ON p.id=a.payment_id
      WHERE p.booking_id=? ORDER BY p.id DESC FOR UPDATE`, [id]);
    const active = prior.find(a => a.processing_status === 'pending');
    if (prior.some(a => a.processing_status === 'needs_review')) fail(409, 'Giao dịch đang cần kiểm tra. Không thanh toán lại đơn này.');
    if (active) {
      await db.commit();
      return res.json({ success: true, data: { paymentUrl: active.pay_url, reference: active.txn_ref } });
    }
    const reference = 'VN' + randomUUID().replaceAll('-', '');
    // Do not trust arbitrary X-Forwarded-For headers; configure trusted proxies at deployment if needed.
    const address = (req.ip || '').replace(/^::ffff:/, '');
    const url = paymentUrl({ reference, amount: Number(order.total_amount), expiresAt: new Date(hold.expires_at), ip: isIP(address) ? address : '127.0.0.1' }, config);
    const [payment] = await db.query("INSERT INTO payments (booking_id,transaction_code,method,is_mock,amount,status) VALUES (?,?,'vnpay_sandbox',TRUE,?,'pending')", [id, reference, order.total_amount]);
    await db.query('INSERT INTO vnpay_attempts(txn_ref,payment_id,pay_url,expires_at) VALUES (?,?,?,?)', [reference, payment.insertId, url, hold.expires_at]);
    await db.query("UPDATE bookings SET status='pending' WHERE id=?", [id]);
    await db.commit();
    res.json({ success: true, data: { paymentUrl: url, reference } });
  } catch (error) { await db.rollback(); throw error; }
  finally { db.release(); }
});

// Public server-to-server endpoint. Authentication is VNPAY's HMAC, not a browser session.
router.get('/ipn', async (req, res) => {
  const reply = (RspCode, Message) => res.json({ RspCode, Message });
  let db;
  try {
    const params = readSignedQuery(req.originalUrl, vnpayConfig());
    if (!params) return reply('97', 'Invalid signature or parameters');
    const [found] = await pool.query(`SELECT p.id,p.booking_id,b.hold_id FROM payments p JOIN bookings b ON b.id=p.booking_id
      WHERE p.transaction_code=? AND p.method='vnpay_sandbox'`, [params.vnp_TxnRef]);
    if (!found[0]) return reply('01', 'Order not found');
    db = await pool.getConnection(); await db.beginTransaction();
    // Same lock order as hold release, expiry and checkout: hold -> booking -> payment.
    const [[hold]] = await db.query('SELECT *, expires_at>NOW() AS valid FROM seat_holds WHERE id=? FOR UPDATE', [found[0].hold_id]);
    const [[order]] = await db.query('SELECT * FROM bookings WHERE id=? FOR UPDATE', [found[0].booking_id]);
    const [[payment]] = await db.query('SELECT * FROM payments WHERE id=? FOR UPDATE', [found[0].id]);
    const [[attempt]] = await db.query('SELECT * FROM vnpay_attempts WHERE payment_id=? FOR UPDATE', [payment.id]);
    if (!attempt) { await db.rollback(); return reply('01', 'Attempt not found'); }
    if (Number(params.vnp_Amount) !== Number(payment.amount) * 100 || Number(payment.amount) !== Number(order.total_amount)) { await db.rollback(); return reply('04', 'Invalid amount'); }
    if (attempt.processing_status !== 'pending') { await db.commit(); return reply('02', 'Already confirmed'); }
    const success = params.vnp_ResponseCode === '00' && params.vnp_TransactionStatus === '00';
    if (success && !/^[1-9]\d{0,99}$/.test(params.vnp_TransactionNo || '')) { await db.rollback(); return reply('99', 'Invalid transaction number'); }
    let state = 'failed', reason = `VNPAY: ${params.vnp_ResponseCode}/${params.vnp_TransactionStatus}`;
    if (success) {
      const [[show]] = await db.query("SELECT id FROM showtimes WHERE id=? AND status='scheduled' AND starts_at>NOW() FOR SHARE", [order.showtime_id]);
      const [seats] = await db.query(`SELECT ss.seat_id FROM showtime_seats ss JOIN booking_seats bs ON bs.showtime_id=ss.showtime_id AND bs.seat_id=ss.seat_id
        WHERE bs.booking_id=? AND ss.state='held' AND ss.hold_id=? AND ss.held_until>NOW() ORDER BY ss.seat_id FOR UPDATE`, [order.id, hold?.id || 0]);
      const [[count]] = await db.query('SELECT COUNT(*) AS total FROM booking_seats WHERE booking_id=?', [order.id]);
      if (hold?.valid && hold.status === 'active' && ['pending', 'payment_failed'].includes(order.status) && show && seats.length > 0 && seats.length === Number(count.total)) {
        state = 'applied'; reason = null;
        await db.query("UPDATE bookings SET status='paid',paid_at=NOW(),qr_token=? WHERE id=?", ['NOVA-' + randomUUID(), order.id]);
        await db.query("UPDATE showtime_seats SET state='booked',booking_id=?,hold_id=NULL,held_until=NULL WHERE hold_id=? AND state='held'", [order.id, hold.id]);
        await db.query("UPDATE seat_holds SET status='converted' WHERE id=?", [hold.id]);
      } else {
        state = 'needs_review'; reason = 'VNPAY Sandbox báo thành công nhưng không thể cấp vé: ghế hết hạn, đã hủy hoặc đơn đã xử lý. Cần đối soát; không thu tiền thật.';
        if (['pending', 'payment_failed'].includes(order.status)) await db.query("UPDATE bookings SET status='expired' WHERE id=?", [order.id]);
      }
    } else if (['pending', 'payment_failed'].includes(order.status)) {
      await db.query("UPDATE bookings SET status=? WHERE id=?", [hold?.valid && hold.status === 'active' ? 'payment_failed' : 'expired', order.id]);
    }
    await db.query(`UPDATE vnpay_attempts SET processing_status=?,gateway_transaction=?,response_code=?,gateway_status=?,notified_at=NOW() WHERE payment_id=?`,
      [state, success ? params.vnp_TransactionNo : null, params.vnp_ResponseCode, params.vnp_TransactionStatus, payment.id]);
    // Keep review cases pending; never report a gateway success as a failed payment or issue a ticket for it.
    await db.query('UPDATE payments SET status=?,failure_reason=?,completed_at=? WHERE id=?',
      [state === 'applied' ? 'succeeded' : state === 'needs_review' ? 'pending' : 'failed', reason, state === 'needs_review' ? null : new Date(), payment.id]);
    if (state === 'applied') await enqueueTicketEmail(db, order.id);
    await db.commit(); return reply('00', 'Confirm success');
  } catch (error) {
    if (db) await db.rollback();
    console.error('VNPAY IPN:', error.code || error.name);
    return reply('99', 'Unable to confirm');
  } finally { db?.release(); }
});

// Return URL only routes the browser; it never marks an order paid.
router.get('/return', (req, res) => {
  const config = vnpayConfig(), params = readSignedQuery(req.originalUrl, config);
  const target = new URL(config.clientUrl);
  target.hash = 'ket-qua-vnpay/' + (params?.vnp_TxnRef || 'invalid');
  res.redirect(303, target.href);
});
router.get('/status/:reference', requireSession, async (req, res) => {
  const [rows] = await pool.query(`SELECT a.txn_ref AS reference,a.processing_status AS processingStatus,a.response_code AS responseCode,
    a.gateway_transaction AS gatewayTransaction,a.expires_at AS expiresAt,b.booking_code AS bookingCode,b.status AS bookingStatus,p.failure_reason AS message
    FROM vnpay_attempts a JOIN payments p ON p.id=a.payment_id JOIN bookings b ON b.id=p.booking_id
    WHERE a.txn_ref=? AND b.user_id=?`, [req.params.reference, res.locals.account.id]);
  if (!rows[0]) fail(404, 'Không tìm thấy giao dịch của bạn.');
  res.json({ success: true, data: rows[0] });
});
router.use((error, _req, res, _next) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : error.code === 'ER_NO_SUCH_TABLE' ? 'Chưa chuẩn bị dữ liệu VNPAY Sandbox. Chạy npm run db:vnpay trong thư mục server.' : 'Chưa xử lý được VNPAY Sandbox. Vui lòng thử lại.' });
});
export default router;

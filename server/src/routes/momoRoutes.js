import express from 'express';
import { randomUUID } from 'node:crypto';
import pool from '../config/db.js';
import { requireSession } from './auth.js';
import { createPayload, createMomoPayment, momoConfig, readNotification } from '../services/momo.js';
import { enqueueTicketEmail } from '../services/ticketEmail.js';
import { manualQr, reportQr, qrPayload } from '../services/manualQr.js';
import { demoEnabled, loginDemo } from '../services/momoDemo.js';

const fail = (statusCode, message) => { throw Object.assign(new Error(message), { statusCode }); };
const payloadOf = row => typeof row.request_payload === 'string' ? JSON.parse(row.request_payload) : row.request_payload;

// Inject only the outbound transport for tests; production always uses MoMo's HTTPS test endpoint.
export function createMomoRouter({ createPayment = createMomoPayment } = {}) {
  const router = express.Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/config', async (_req, res) => {
    if (manualQr()) return res.json({ success: true, data: { configured: Boolean(process.env.MOMO_QR_PAYLOAD), environment: 'manual' } });
    if (demoEnabled()) return res.json({ success: true, data: { configured: true, environment: 'demo' } });
    try {
      momoConfig();
      await pool.query('SELECT order_id FROM momo_attempts LIMIT 0');
      res.json({ success: true, data: { configured: true, environment: 'sandbox' } });
    } catch { res.json({ success: true, data: { configured: false, environment: 'sandbox' } }); }
  });

  router.get('/qr/:code', requireSession, qrPayload);
  router.post('/qr/:code/report', requireSession, reportQr);
  router.post('/demo/login', requireSession, loginDemo);
  router.post('/create', requireSession, async (req, res) => {
    if (manualQr()) fail(409, 'Máy chủ đang dùng QR cá nhân.');
    if (demoEnabled()) fail(409, 'Máy chủ đang dùng ví MoMo demo.');
    const config = momoConfig(), id = Number(req.body?.bookingId);
    if (!Number.isSafeInteger(id) || id < 1) fail(400, 'Mã đơn không hợp lệ.');
    const [[found]] = await pool.query('SELECT hold_id FROM bookings WHERE id=? AND user_id=?', [id, res.locals.account.id]);
    if (!found) fail(404, 'Không tìm thấy đơn hàng của bạn.');
    const db = await pool.getConnection();
    let reference, payload;
    try {
      await db.beginTransaction();
      const [[hold]] = await db.query('SELECT *, expires_at>NOW() AS valid FROM seat_holds WHERE id=? FOR UPDATE', [found.hold_id]);
      const [[order]] = await db.query('SELECT * FROM bookings WHERE id=? FOR UPDATE', [id]);
      if (order.status === 'paid') fail(409, 'Đơn đã thanh toán. Vui lòng xem Vé của tôi.');
      if (!hold?.valid || hold.status !== 'active' || !['pending', 'payment_failed'].includes(order.status)) fail(409, 'Phiên giữ ghế đã hết hạn hoặc bị hủy.');
      const [[show]] = await db.query("SELECT id FROM showtimes WHERE id=? AND status='scheduled' AND starts_at>NOW() FOR SHARE", [order.showtime_id]);
      if (!show) fail(409, 'Suất chiếu không còn mở đặt vé.');
      const [other] = await db.query("SELECT id FROM payments WHERE booking_id=? AND method IN ('vnpay_sandbox','momo_qr','atm_transfer') LIMIT 1", [id]);
      if (other.length) fail(409, 'Đơn đã gửi VNPAY. Hãy hoàn tất hoặc kiểm tra đơn đó trước; chọn lại ghế nếu muốn đổi cổng.');
      const [prior] = await db.query(`SELECT a.*, a.send_after>NOW() AS sending FROM momo_attempts a JOIN payments p ON p.id=a.payment_id
        WHERE p.booking_id=? ORDER BY p.id DESC FOR UPDATE`, [id]);
      if (prior.some(a => a.processing_status === 'needs_review')) fail(409, 'Giao dịch đang cần kiểm tra. Không thanh toán lại đơn này.');
      const active = prior.find(a => a.processing_status === 'pending');
      if (active?.pay_url) {
        await db.commit();
        return res.json({ success: true, data: { paymentUrl: active.pay_url, reference: active.order_id } });
      }
      if (active?.sending) fail(409, 'MoMo đang xử lý yêu cầu này. Vui lòng chờ rồi thử lại cùng đơn.');
      if (active) {
        reference = active.order_id; payload = payloadOf(active);
        if (payload.partnerCode !== config.partnerCode) fail(409, 'Cấu hình merchant đã thay đổi. Cần kiểm tra giao dịch cũ trước.');
        await db.query('UPDATE momo_attempts SET send_after=DATE_ADD(NOW(), INTERVAL 40 SECOND) WHERE order_id=?', [reference]);
      } else {
        reference = 'MM' + randomUUID().replaceAll('-', '');
        payload = createPayload(reference, Number(order.total_amount), config);
        const [payment] = await db.query("INSERT INTO payments(booking_id,transaction_code,method,is_mock,amount,status) VALUES (?,?,'momo_sandbox',TRUE,?,'pending')", [id, reference, order.total_amount]);
        await db.query('INSERT INTO momo_attempts(order_id,payment_id,request_payload,expires_at,send_after) VALUES (?,?,?,?,DATE_ADD(NOW(), INTERVAL 40 SECOND))', [reference, payment.insertId, JSON.stringify(payload), hold.expires_at]);
        await db.query("UPDATE bookings SET status='pending' WHERE id=?", [id]);
      }
      await db.commit();
    } catch (error) { await db.rollback(); throw error; }
    finally { db.release(); }

    // Release SQL locks before the external call so IPN can arrive while creation is in flight.
    // Retrying always reuses the persisted orderId/requestId; a timeout is NOT a failed payment.
    try {
      const paymentUrl = await createPayment(payload, config);
      await pool.query('UPDATE momo_attempts SET pay_url=?,send_after=NULL WHERE order_id=?', [paymentUrl, reference]);
      res.json({ success: true, data: { paymentUrl, reference } });
    } catch (error) {
      await pool.query('UPDATE momo_attempts SET send_after=NULL WHERE order_id=?', [reference]);
      if (error.statusCode) throw error;
      fail(503, 'Chưa nhận được phản hồi tạo thanh toán từ MoMo. Thử lại cùng đơn hoặc kiểm tra Vé của tôi; không thanh toán thêm nếu đã trả tiền.');
    }
  });

  router.post('/ipn', async (req, res) => {
    const data = readNotification(req.body, momoConfig());
    if (!data) return res.status(400).json({ success: false, message: 'Invalid signature or parameters' });
    const [[found]] = await pool.query(`SELECT p.id,p.booking_id,b.hold_id FROM payments p JOIN bookings b ON b.id=p.booking_id
      WHERE p.transaction_code=? AND p.method='momo_sandbox'`, [data.orderId]);
    if (!found) return res.status(404).json({ success: false, message: 'Order not found' });
    const db = await pool.getConnection();
    try {
      await db.beginTransaction();
      // Match lock order used by checkout, cancellation and the hold expiry job.
      const [[hold]] = await db.query('SELECT *,expires_at>NOW() AS valid FROM seat_holds WHERE id=? FOR UPDATE', [found.hold_id]);
      const [[order]] = await db.query('SELECT * FROM bookings WHERE id=? FOR UPDATE', [found.booking_id]);
      const [[payment]] = await db.query('SELECT * FROM payments WHERE id=? FOR UPDATE', [found.id]);
      const [[attempt]] = await db.query('SELECT * FROM momo_attempts WHERE payment_id=? FOR UPDATE', [found.id]);
      if (!attempt) fail(404, 'Không tìm thấy lần thanh toán.');
      const payload = payloadOf(attempt);
      if (data.amount !== Number(payment.amount) || data.amount !== Number(order.total_amount) || data.requestId !== payload.requestId
        || data.partnerCode !== payload.partnerCode || data.orderInfo !== payload.orderInfo || data.extraData !== payload.extraData) fail(400, 'Thông tin giao dịch không khớp.');
      if (attempt.processing_status !== 'pending') {
        // A conflicting late result must never issue another ticket or overwrite a final result.
        if (Number(attempt.response_code) !== data.resultCode || (data.resultCode === 0 && attempt.gateway_transaction !== String(data.transId))) fail(409, 'Kết quả giao dịch không nhất quán.');
        await db.commit(); return res.status(204).end();
      }
      // Initiated/processing/authorized does not mean captured. Wait for a final notification.
      if ([1000, 7000, 7002, 9000].includes(data.resultCode)) { await db.commit(); return res.status(204).end(); }
      let state = 'failed', reason = `MoMo Sandbox: ${data.resultCode}`;
      if (data.resultCode === 0) {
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
          state = 'needs_review'; reason = 'MoMo Sandbox báo thành công nhưng ghế hết hạn, đã hủy hoặc đơn đã xử lý. Cần quản trị kiểm tra; không thu tiền thật.';
          if (['pending', 'payment_failed'].includes(order.status)) await db.query("UPDATE bookings SET status='expired' WHERE id=?", [order.id]);
        }
      } else if (['pending', 'payment_failed'].includes(order.status)) {
        await db.query('UPDATE bookings SET status=? WHERE id=?', [hold?.valid && hold.status === 'active' ? 'payment_failed' : 'expired', order.id]);
      }
      await db.query('UPDATE momo_attempts SET processing_status=?,gateway_transaction=?,response_code=?,notified_at=NOW() WHERE payment_id=?', [state, data.resultCode === 0 ? String(data.transId) : null, data.resultCode, payment.id]);
      await db.query('UPDATE payments SET status=?,failure_reason=?,completed_at=? WHERE id=?', [state === 'applied' ? 'succeeded' : state === 'needs_review' ? 'pending' : 'failed', reason, state === 'needs_review' ? null : new Date(), payment.id]);
      if (state === 'applied') await enqueueTicketEmail(db, order.id);
      await db.commit(); return res.status(204).end();
    } catch (error) { await db.rollback(); throw error; }
    finally { db.release(); }
  });

  // Return redirects the browser only. A valid signature here still cannot mark an order paid.
  router.get('/return', (req, res) => {
    const config = momoConfig(), data = readNotification(req.query, config);
    const target = new URL(config.clientUrl);
    target.hash = 'ket-qua-momo/' + (data?.orderId || 'invalid');
    res.redirect(303, target.href);
  });
  router.get('/status/:reference', requireSession, async (req, res) => {
    const [[row]] = await pool.query(`SELECT a.order_id AS reference,a.processing_status AS processingStatus,a.response_code AS responseCode,
      a.gateway_transaction AS gatewayTransaction,a.expires_at AS expiresAt,b.booking_code AS bookingCode,b.status AS bookingStatus,p.failure_reason AS message
      FROM momo_attempts a JOIN payments p ON p.id=a.payment_id JOIN bookings b ON b.id=p.booking_id WHERE a.order_id=? AND b.user_id=?`, [req.params.reference, res.locals.account.id]);
    if (!row) fail(404, 'Không tìm thấy giao dịch của bạn.');
    res.json({ success: true, data: row });
  });
  router.use((error, _req, res, _next) => {
    res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : error.code === 'ER_NO_SUCH_TABLE' ? 'Chưa chuẩn bị bảng MoMo Sandbox trên máy chủ. Chạy npm run db:momo trong thư mục server.' : 'Chưa xử lý được MoMo Sandbox. Vui lòng thử lại.' });
  });
  return router;
}
export default createMomoRouter();

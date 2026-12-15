import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import pool from '../config/db.js';

// Adapted from momo-payment-demo/demo.js. No MoMo credentials or external calls.
const signingKey = randomBytes(32);
export const demoEnabled = () => process.env.MOMO_MODE === 'demo';
const reject = (statusCode, message) => { throw Object.assign(new Error(message), { statusCode }); };

// Each NOVA member gets a separate daily demo allowance. A cancelled ticket
// no longer counts. The checkout transaction locks the member before reading it.
export async function demoBalance(db, userId) {
  const [[{ spent }]] = await db.query(`SELECT COALESCE(SUM(p.amount),0) AS spent
    FROM bookings b JOIN payments p ON p.booking_id=b.id
    WHERE b.user_id=? AND b.status='paid' AND p.method='momo_demo'
      AND p.status='succeeded' AND p.completed_at>=CURRENT_DATE()`, [userId]);
  return 1000000 - Number(spent);
}

// The hold deadline limits the lifetime of this one-order authorization.
function proof(userId, bookingId, total, requestId) {
  return createHmac('sha256', signingKey)
    .update(JSON.stringify([String(userId), String(bookingId), Number(total), requestId])).digest();
}

export async function loginDemo(req, res) {
  if (!demoEnabled()) reject(403, 'Ví mô phỏng chưa được bật.');
  const { username, password, bookingCode } = req.body || {};
  if (username !== 'demo' || password !== 'Demo@123') reject(401, 'Sai tài khoản hoặc mật khẩu demo.');
  if (typeof bookingCode !== 'string') reject(400, 'Thiếu mã đơn đặt vé.');
  const userId = res.locals.account.id;
  const [[order]] = await pool.query(`SELECT b.id,b.total_amount FROM bookings b
    JOIN seat_holds h ON h.id=b.hold_id WHERE b.booking_code=? AND b.user_id=?
    AND b.status IN ('pending','payment_failed') AND h.status='active' AND h.expires_at>NOW()
    AND NOT EXISTS (SELECT 1 FROM payments WHERE booking_id=b.id AND method IN ('momo_sandbox','vnpay_sandbox','atm_transfer','momo_qr'))`,
  [bookingCode, userId]);
  if (!order) reject(409, 'Đơn đã hết hạn, đã xử lý hoặc đang thanh toán qua cổng khác. Hãy kiểm tra Vé của tôi.');
  const requestId = randomUUID();
  res.json({ success: true, data: {
    requestId, token: proof(userId, order.id, order.total_amount, requestId).toString('hex'),
    balance: await demoBalance(pool, userId), total: Number(order.total_amount),
  } });
}

export function verifyDemo(req, userId) {
  const { token, requestId, expectedTotal, outcome } = req.body;
  if (!demoEnabled() || outcome !== 'success' || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)
    || !timingSafeEqual(Buffer.from(token, 'hex'), proof(userId, req.params.id, expectedTotal, requestId))) {
    reject(403, 'Hãy đăng nhập lại ví demo cho đơn này.');
  }
}

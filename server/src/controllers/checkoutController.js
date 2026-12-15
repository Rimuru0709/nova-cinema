import { randomUUID } from 'node:crypto';
import pool from '../config/db.js';
import { cleanExpiredHolds } from '../services/seatHoldService.js';
import { emailEnabled, enqueueTicketEmail, ticketEmailStatus, validateTicketEmail } from '../services/ticketEmail.js';
import { demoBalance, verifyDemo } from '../services/momoDemo.js';

function reject(statusCode, message) { throw Object.assign(new Error(message), { statusCode }); }

// Preparing an invoice does not sell a seat or extend its hold.
export async function confirmBooking(req, res) {
  const { holdId, items = [], expectedTotal, recipient } = req.body || {};
  const account = res.locals.account;
  const email = account.email;
  if (recipient?.email !== undefined && recipient.email !== email) {
    reject(400, 'Vé chỉ được gửi tới email của tài khoản đặt vé.');
  }
  const name = recipient === undefined ? account.full_name : (typeof recipient?.name === 'string' ? recipient.name.trim() : '');
  const phone = recipient === undefined ? account.phone : recipient?.phone;
  if (!name || name.length > 100 || /[\r\n]/.test(name) ||
    (phone != null && (typeof phone !== 'string' || phone.length > 20))) reject(400, 'Kiểm tra lại thông tin người nhận vé.');
  if (!Number.isSafeInteger(Number(holdId)) || Number(holdId) < 1 || !Array.isArray(items) || items.length > 50
    || items.some(i => !Number.isSafeInteger(i.productId) || i.productId < 1 || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 10)
    || new Set(items.map(i => i.productId)).size !== items.length || !Number.isFinite(expectedTotal) || expectedTotal < 0) reject(400, 'Thông tin đơn hàng chưa hợp lệ.');
  await cleanExpiredHolds();
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [holds] = await db.query('SELECT * FROM seat_holds WHERE id = ? AND user_id = ? FOR UPDATE', [holdId, res.locals.account.id]);
    const hold = holds[0];
    if (!hold) reject(404, 'Không tìm thấy phiên giữ ghế.');
    const [existing] = await db.query('SELECT * FROM bookings WHERE hold_id = ? FOR UPDATE', [holdId]);
    if (existing[0]?.status === 'paid') {
      await db.commit();
      return res.json({ success: true, data: { bookingId: existing[0].id, bookingCode: existing[0].booking_code, status: 'paid' } });
    }
    if (hold.status !== 'active' || new Date(hold.expires_at).getTime() <= Date.now()) reject(409, 'Đã hết thời gian giữ ghế. Hãy chọn lại ghế.');
    if (existing[0]) {
      const [gateway] = await db.query("SELECT id FROM payments WHERE booking_id=? AND method IN ('vnpay_sandbox','momo_sandbox','momo_qr','atm_transfer') LIMIT 1", [existing[0].id]);
      if (gateway.length) {
        const [saved] = await db.query('SELECT product_id,quantity FROM booking_items WHERE booking_id=?', [existing[0].id]);
        if (Number(existing[0].total_amount) !== expectedTotal || saved.length !== items.length || saved.some(s => !items.some(i => Number(i.productId) === Number(s.product_id) && i.quantity === s.quantity))) reject(409, 'Đơn đã gửi cổng thanh toán nên không thể đổi combo hoặc số tiền. Hãy giữ nguyên đơn hoặc chọn lại ghế.');
        await db.commit();
        return res.json({ success: true, data: { bookingId: existing[0].id, bookingCode: existing[0].booking_code, status: existing[0].status } });
      }
    }
    const [shows] = await db.query("SELECT id FROM showtimes WHERE id = ? AND status = 'scheduled' AND starts_at > NOW() FOR SHARE", [hold.showtime_id]);
    if (!shows.length) reject(409, 'Suất chiếu đã bắt đầu hoặc đã bị hủy.');
    const [seats] = await db.query(`SELECT ss.*, s.row_label, s.seat_number FROM showtime_seats ss JOIN seats s ON s.id = ss.seat_id
      WHERE ss.hold_id = ? AND ss.showtime_id = ? AND ss.state = 'held' AND ss.held_until > NOW() ORDER BY ss.seat_id FOR UPDATE`, [holdId, hold.showtime_id]);
    if (!seats.length) reject(409, 'Phiên không còn giữ ghế.');
    const lines = [];
    for (const item of [...items].sort((a, b) => a.productId - b.productId)) {
      const [products] = await db.query('SELECT * FROM products WHERE id = ? AND is_active = TRUE FOR SHARE', [item.productId]);
      if (!products.length) reject(409, 'Một món bắp nước đã ngừng bán. Hãy chọn lại combo.');
      lines.push({ ...products[0], quantity: item.quantity });
    }
    const ticketTotal = seats.reduce((sum, seat) => sum + Number(seat.price), 0);
    const productTotal = lines.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);
    const total = ticketTotal + productTotal;
    if (total !== expectedTotal) reject(409, 'Giá đã thay đổi. Tải lại trang để kiểm tra tổng tiền.');
    let id = existing[0]?.id;
    const code = existing[0]?.booking_code || `NC${randomUUID().replaceAll('-', '').slice(0, 28).toUpperCase()}`;
    if (id) {
      await db.query("UPDATE bookings SET status = 'pending', ticket_subtotal = ?, product_subtotal = ?, total_amount = ? WHERE id = ?", [ticketTotal, productTotal, total, id]);
      await db.query('DELETE FROM booking_items WHERE booking_id = ?', [id]);
      await db.query('DELETE FROM booking_seats WHERE booking_id = ?', [id]);
    } else {
      const [insert] = await db.query('INSERT INTO bookings (booking_code,user_id,showtime_id,hold_id,ticket_subtotal,product_subtotal,total_amount) VALUES (?,?,?,?,?,?,?)', [code, hold.user_id, hold.showtime_id, hold.id, ticketTotal, productTotal, total]);
      id = insert.insertId;
    }
    if (recipient !== undefined || !existing[0]) {
      await db.query(`INSERT INTO booking_recipients (booking_id,recipient_email,recipient_name,recipient_phone)
        VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE recipient_email=?,recipient_name=?,recipient_phone=?`,
        [id, email, name, phone || null, email, name, phone || null]);
    }
    for (const seat of seats) await db.query('INSERT INTO booking_seats (booking_id,showtime_id,seat_id,seat_label,unit_price) VALUES (?,?,?,?,?)', [id, hold.showtime_id, seat.seat_id, `${seat.row_label}${seat.seat_number}`, seat.price]);
    for (const item of lines) await db.query('INSERT INTO booking_items (booking_id,product_id,product_name,quantity,unit_price) VALUES (?,?,?,?,?)', [id, item.id, item.name, item.quantity, item.price]);
    await db.commit();
    res.json({ success: true, data: { bookingId: id, bookingCode: code, totalAmount: total, status: 'pending' } });
  } catch (error) { await db.rollback(); throw error; }
  finally { db.release(); }
}

export async function validateHeldSeats(db, order, hold) {
  const [shows] = await db.query("SELECT id FROM showtimes WHERE id = ? AND status = 'scheduled' AND starts_at > NOW() FOR SHARE", [order.showtime_id]);
  if (!shows.length) reject(409, 'Suất chiếu không còn mở đặt vé.');
  const [seats] = await db.query(`SELECT ss.seat_id FROM showtime_seats ss JOIN booking_seats bs ON bs.showtime_id = ss.showtime_id AND bs.seat_id = ss.seat_id
    WHERE bs.booking_id = ? AND ss.state = 'held' AND ss.hold_id = ? AND ss.held_until > NOW() ORDER BY ss.seat_id FOR UPDATE`, [order.id, hold.id]);
  const [counts] = await db.query('SELECT COUNT(*) AS total FROM booking_seats WHERE booking_id = ?', [order.id]);
  if (!seats.length || seats.length !== Number(counts[0].total)) reject(409, 'Ghế không còn được giữ đầy đủ.');
}

export async function issueTicket(db, order, hold) {
  await db.query("UPDATE bookings SET status = 'paid', paid_at = NOW(), qr_token = ? WHERE id = ?", [`NOVA-${randomUUID()}`, order.id]);
  await db.query("UPDATE showtime_seats SET state = 'booked', booking_id = ?, hold_id = NULL, held_until = NULL WHERE hold_id = ? AND state = 'held'", [order.id, hold.id]);
  await db.query("UPDATE seat_holds SET status = 'converted' WHERE id = ?", [hold.id]);
  await enqueueTicketEmail(db, order.id);
}

export async function processPayment(req, res) {
  const { method = 'mock', outcome = 'success', requestId, expectedTotal } = req.body || {};
  if (!['momo_demo','momo','vnpay','card','mock'].includes(method) || !['success','failure'].includes(outcome) || !/^[a-f0-9-]{36}$/i.test(requestId || '') || !Number.isFinite(expectedTotal)) reject(400, 'Yêu cầu thanh toán chưa hợp lệ.');
  const wallet = method === 'momo_demo';
  if (wallet) verifyDemo(req, res.locals.account.id);
  const [lookup] = await pool.query('SELECT hold_id FROM bookings WHERE id = ? AND user_id = ?', [req.params.id, res.locals.account.id]);
  if (!lookup[0]) reject(404, 'Không tìm thấy đơn hàng.');
  await cleanExpiredHolds();
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    // Lock hold before booking and inventory, matching cancellation and expiry.
    const [holds] = await db.query('SELECT * FROM seat_holds WHERE id = ? FOR UPDATE', [lookup[0].hold_id]);
    const [orders] = await db.query('SELECT * FROM bookings WHERE id = ? AND user_id = ? FOR UPDATE', [req.params.id, res.locals.account.id]);
    const order = orders[0], hold = holds[0];
    // Serialize wallet debits before the first consistent read, including payments in other tabs.
    if (wallet) await db.query('SELECT id FROM users WHERE id=? FOR UPDATE', [order.user_id]);
    const [gateway] = await db.query("SELECT id FROM payments WHERE booking_id=? AND method IN ('vnpay_sandbox','momo_sandbox','momo_qr','atm_transfer') LIMIT 1", [order.id]);
    if (gateway.length) reject(409, 'Đơn đã có giao dịch. Vui lòng kiểm tra Vé của tôi.');
    if (['vnpay', 'momo'].includes(method)) reject(400, 'Hãy thanh toán qua cổng Sandbox để nhận kết quả từ cổng thanh toán.');
    const transactionCode = wallet ? `SIM-${requestId}` : `MOCK-${requestId}`;
    const [prior] = await db.query('SELECT * FROM payments WHERE transaction_code = ?', [transactionCode]);
    if (prior.length) {
      const payment = prior[0];
      if (String(payment.booking_id) !== String(order.id) || payment.method !== method || (payment.status === 'succeeded') !== (outcome === 'success') || Number(payment.amount) !== expectedTotal) reject(409, 'Mã thanh toán đã dùng cho yêu cầu khác.');
      await db.commit();
      return res.json({ success: true, data: { bookingId: order.id, bookingCode: order.booking_code, status: payment.status === 'succeeded' ? 'paid' : 'payment_failed' } });
    }
    if (order.status === 'paid') {
      await db.commit();
      return res.json({ success: true, data: { bookingId: order.id, bookingCode: order.booking_code, status: 'paid' } });
    }
    if (!hold || hold.status !== 'active' || new Date(hold.expires_at).getTime() <= Date.now() || !['pending','payment_failed'].includes(order.status)) reject(409, 'Phiên đặt vé đã hết hạn hoặc bị hủy.');
    if (Number(order.total_amount) !== expectedTotal) reject(409, 'Tổng tiền đơn đã thay đổi. Hãy kiểm tra lại.');
    if (wallet && expectedTotal > await demoBalance(db, order.user_id)) reject(409, 'Số dư ví demo không đủ. Hãy chọn phương thức khác.');
    await validateHeldSeats(db, order, hold);
    const paid = outcome === 'success';
    await db.query('INSERT INTO payments (booking_id,transaction_code,method,is_mock,amount,status,completed_at) VALUES (?,?,?,TRUE,?,?,NOW())', [order.id, transactionCode, method, order.total_amount, paid ? 'succeeded' : 'failed']);
    if (paid) {
      await issueTicket(db, order, hold);
    } else await db.query("UPDATE bookings SET status = 'payment_failed' WHERE id = ?", [order.id]);
    await db.commit();
    res.json({ success: true, data: { bookingId: order.id, bookingCode: order.booking_code, status: paid ? 'paid' : 'payment_failed' } });
  } catch (error) { await db.rollback(); throw error; }
  finally { db.release(); }
}

export async function receiptFor(row) {
  const [seats] = await pool.query('SELECT seat_label,unit_price FROM booking_seats WHERE booking_id = ? ORDER BY seat_label', [row.id]);
  const [items] = await pool.query('SELECT product_id,product_name,quantity,unit_price FROM booking_items WHERE booking_id = ?', [row.id]);
  const [payments] = await pool.query('SELECT method,status,transaction_code,amount,created_at,completed_at,failure_reason FROM payments WHERE booking_id = ? ORDER BY id DESC', [row.id]);
  let atmReport;
  if (payments.some(p => p.method === 'atm_transfer')) {
    [[atmReport]] = await pool.query(`SELECT r.transfer_note AS transferNote, r.contact_phone AS phone,
      r.bank_name AS bankName, r.card_last4 AS cardLast4, r.cardholder_name AS cardholderName
      FROM atm_transfer_reports r JOIN payments p ON p.id = r.payment_id WHERE p.booking_id = ?`, [row.id]);
  }
  return { version: 2, source: 'database', id: row.id, status: row.status, demoBooking: false, isMock: !payments.some(p => ['momo_qr', 'atm_transfer'].includes(p.method)),
    atmReport,
    orderCode: row.booking_code, ticketCode: row.qr_token, confirmedAt: row.paid_at || row.created_at,
    emailDelivery: await ticketEmailStatus(row.id),
    createdAt: row.created_at, paidAt: row.paid_at, method: payments.find(p => p.status === 'succeeded')?.method || payments[0]?.method || 'mock', payments,
    seatLines: seats.map(s => ({ label: s.seat_label, unitPrice: Number(s.unit_price) })),
    booking: { holdId: row.hold_id, showtimeId: row.showtime_id, movieTitle: row.movie_title, poster: row.poster_url, ageRating: row.age_rating,
      cinemaName: row.cinema_name, roomName: row.room_name, startsAt: row.starts_at, format: row.format,
      expiresAt: row.expires_at, seats: seats.map(s => s.seat_label), ticketSubtotal: Number(row.ticket_subtotal) },
    contact: { name: row.full_name, email: row.email, phone: row.phone || '' },
    items: items.map(i => ({productId: i.product_id, name: i.product_name, quantity: i.quantity, unitPrice: Number(i.unit_price), subtotal: Number(i.unit_price) * i.quantity})),
    productSubtotal: Number(row.product_subtotal), total: Number(row.total_amount) };
}
export const receiptSql = `SELECT b.*, s.starts_at, s.format, m.title AS movie_title, m.poster_url, m.age_rating,
  c.name AS cinema_name, r.name AS room_name, h.expires_at,
  COALESCE(br.recipient_name,u.full_name) AS full_name, u.email,
  COALESCE(br.recipient_phone,u.phone) AS phone
  FROM bookings b JOIN showtimes s ON b.showtime_id=s.id JOIN movies m ON m.id=s.movie_id
  JOIN rooms r ON r.id=s.room_id JOIN cinemas c ON c.id=r.cinema_id LEFT JOIN seat_holds h ON h.id=b.hold_id JOIN users u ON u.id=b.user_id
  LEFT JOIN booking_recipients br ON br.booking_id=b.id`;
export async function getBooking(req, res) {
  await cleanExpiredHolds();
  const [rows] = await pool.query(`${receiptSql} WHERE b.booking_code = ? AND b.user_id = ?`, [req.params.id, res.locals.account.id]);
  if (!rows[0]) reject(404, 'Không tìm thấy đơn hàng của bạn.');
  res.set('Cache-Control', 'no-store').json({success: true, data: await receiptFor(rows[0])});
}

// Resend the same QR exclusively to the authenticated booking owner.
export async function resendTicket(req, res) {
  if (!emailEnabled()) reject(503, 'Dịch vụ gửi vé qua email chưa được bật.');
  if (!req.is('application/json')) reject(415, 'Cần gửi dữ liệu JSON.');
  const account = res.locals.account;
  const email = validateTicketEmail(account.email);
  if (req.body?.email !== undefined && req.body.email !== email) {
    reject(400, 'Vé chỉ được gửi tới email của tài khoản đặt vé.');
  }
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [[order]] = await db.query(`SELECT id,status,qr_token FROM bookings
      WHERE booking_code=? AND user_id=? FOR UPDATE`, [req.params.code, account.id]);
    if (!order) reject(404, 'Không tìm thấy vé trong tài khoản của bạn.');
    if (order.status !== 'paid' || !order.qr_token) reject(409, 'Chỉ gửi được vé đã thanh toán và còn hiệu lực.');
    const [[job]] = await db.query('SELECT status,attempts FROM ticket_emails WHERE booking_id=? FOR UPDATE', [order.id]);
    if (job?.status === 'sending' || (job?.status === 'queued' && !job.attempts)) {
      reject(409, 'Vé đang được gửi. Vui lòng kiểm tra lại sau ít phút.');
    }
    // Older bookings have no recipient snapshot for tracking the resend limit.
    await db.query(`INSERT INTO booking_recipients(booking_id,recipient_email,recipient_name,recipient_phone)
      VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE booking_id=booking_recipients.booking_id`,
      [order.id, account.email, account.full_name, account.phone]);
    const [limit] = await db.query(`UPDATE booking_recipients SET resend_count=resend_count+1,last_resend_at=NOW()
      WHERE booking_id=? AND resend_count<3 AND (last_resend_at IS NULL OR last_resend_at<=NOW()-INTERVAL 1 MINUTE)`, [order.id]);
    if (!limit.affectedRows) reject(429, 'Mỗi vé được gửi lại tối đa 3 lần, cách nhau ít nhất 1 phút.');
    const key = randomUUID();
    await db.query(`INSERT INTO ticket_emails(booking_id,recipient,message_key) VALUES (?,?,?)
      ON DUPLICATE KEY UPDATE recipient=?,message_key=?,status='queued',attempts=0,next_attempt_at=NOW(),
        lease_token=NULL,lease_until=NULL,last_error=NULL,sent_at=NULL`, [order.id, email, key, email, key]);
    await db.commit();
    res.status(202).json({ success: true, data: { status: 'queued', recipient: email } });
  } catch (error) { await db.rollback(); throw error; }
  finally { db.release(); }
}
export async function getMemberSummary(_req, res) {
  const pointsStep = 1_000;
  const platinumTarget = 5_000_000;
  const [[summary]] = await pool.execute(
    `SELECT YEAR(CURRENT_DATE()) AS year,
            COALESCE(SUM(total_amount), 0) AS total,
            COALESCE(SUM(FLOOR(total_amount / ?)), 0) AS points,
            COUNT(DISTINCT showtime_id) AS showtimes
     FROM bookings
     WHERE user_id = ? AND status = 'paid'
       AND paid_at >= MAKEDATE(YEAR(CURRENT_DATE()), 1)
       AND paid_at < MAKEDATE(YEAR(CURRENT_DATE()) + 1, 1)`,
    [pointsStep, res.locals.account.id],
  );
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: {
      year: summary.year,
      total: Number(summary.total),
      points: Number(summary.points),
      showtimes: Number(summary.showtimes),
      pointsStep,
      platinumTarget,
    },
  });
}

export async function listBookings(req, res) {
  await cleanExpiredHolds();
  if (req.query.status && !['all', 'paid'].includes(req.query.status)) reject(400, 'Bộ lọc trạng thái không hợp lệ.');
  const [rows] = await pool.query(`${receiptSql} WHERE b.user_id = ? ${req.query.status === 'all' ? '' : "AND b.status = 'paid'"} ORDER BY b.created_at DESC, b.id DESC`, [res.locals.account.id]);
  res.set('Cache-Control', 'no-store').json({success: true, data: await Promise.all(rows.map(receiptFor))});
}

export async function cancelBooking(req, res) {
  const key = String(req.params.id || '').trim();
  if (!key) reject(400, 'Thiếu mã đơn đặt vé.');
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [orders] = await db.query(
      'SELECT * FROM bookings WHERE (id = ? OR booking_code = ?) AND user_id = ? FOR UPDATE',
      [/^\d+$/.test(key) ? Number(key) : 0, key, res.locals.account.id],
    );
    const order = orders[0];
    if (!order) reject(404, 'Không tìm thấy đơn hàng của bạn.');
    if (order.status === 'cancelled') {
      await db.commit();
      const [rows] = await pool.query(`${receiptSql} WHERE b.id = ? AND b.user_id = ?`, [order.id, res.locals.account.id]);
      return res.json({ success: true, data: await receiptFor(rows[0]) });
    }
    if (order.status !== 'paid') reject(409, 'Chỉ có thể hủy vé đã thanh toán.');
    const [manual] = await db.query("SELECT id FROM payments WHERE booking_id=? AND method IN ('momo_qr','atm_transfer') LIMIT 1", [order.id]);
    if (manual.length) reject(409, 'Liên hệ NOVA để đối soát và hoàn tiền chuyển khoản.');
    const [[show]] = await db.query('SELECT starts_at FROM showtimes WHERE id = ? FOR SHARE', [order.showtime_id]);
    if (!show || new Date(show.starts_at).getTime() <= Date.now()) {
      reject(409, 'Suất chiếu đã bắt đầu, không thể hủy vé.');
    }
    await db.query("UPDATE bookings SET status = 'cancelled', paid_at = NULL, qr_token = NULL WHERE id = ?", [order.id]);
    await db.query(
      "UPDATE showtime_seats SET state = 'available', hold_id = NULL, held_until = NULL, booking_id = NULL WHERE booking_id = ? AND state = 'booked'",
      [order.id],
    );
    const refundCode = `REFUND-${randomUUID()}`;
    await db.query(
      `INSERT INTO payments (booking_id, transaction_code, method, is_mock, amount, status, failure_reason, completed_at)
       VALUES (?, ?, 'refund_mock', TRUE, ?, 'failed', ?, NOW())`,
      [order.id, refundCode, order.total_amount, 'Khách hàng hủy vé — hoàn tiền mô phỏng về tài khoản.'],
    );
    await db.commit();
    const [rows] = await pool.query(`${receiptSql} WHERE b.id = ? AND b.user_id = ?`, [order.id, res.locals.account.id]);
    res.json({ success: true, data: await receiptFor(rows[0]) });
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

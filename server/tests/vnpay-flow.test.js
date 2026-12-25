import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import pool from '../src/config/db.js';
import auth from '../src/routes/auth.js';
import bookings from '../src/routes/bookingRoutes.js';
import vnpay from '../src/routes/vnpayRoutes.js';
import { sign, signingText } from '../src/services/vnpay.js';

// Isolated rows and fake signing keys; never calls VNPAY or changes real users/orders.
test('MySQL VNPAY: ownership, return vs IPN, replay, immutable invoices, retries, expiry', async () => {
  const envNames = ['VNPAY_TMN_CODE', 'VNPAY_HASH_SECRET', 'VNPAY_RETURN_URL', 'CLIENT_URL', 'MAIL_ENABLED'];
  const oldEnv = Object.fromEntries(envNames.map(n => [n, process.env[n]]));
  process.env.MAIL_ENABLED = 'true';
  Object.assign(process.env, { VNPAY_TMN_CODE: 'TESTNOVA', VNPAY_HASH_SECRET: randomUUID(), VNPAY_RETURN_URL: 'http://localhost:5000/api/payments/vnpay/return', CLIENT_URL: 'http://localhost:5173' });
  const app = express(); app.use(express.json()); app.use('/api/auth', auth); app.use('/api/bookings', bookings); app.use('/api/payments/vnpay', vnpay);
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const users = []; let showId;
  const request = async (path, body, cookie, redirect = 'follow') => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', redirect, headers: { ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
    return { status: res.status, location: res.headers.get('location'), cookie: res.headers.getSetCookie().find(c => /^nova_session=[^;]/.test(c))?.split(';')[0], body: await res.json().catch(() => null) };
  };
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  let transaction = BigInt(Date.now()) * 100n;
  function query(reference, extra = {}) {
    const p = { vnp_TmnCode: 'TESTNOVA', vnp_TxnRef: reference, vnp_Amount: '9000000', vnp_ResponseCode: '00', vnp_TransactionStatus: '00', vnp_TransactionNo: String(++transaction), ...extra };
    return '?' + signingText(p) + '&vnp_SecureHash=' + sign(p, process.env.VNPAY_HASH_SECRET);
  }
  try {
    for (let i = 0; i < 2; i++) {
      const email = `vnpay-test-${randomUUID()}@example.invalid`, password = randomUUID() + '!';
      assert.equal((await request('auth/register', { fullName: 'VNPAY test', email, password })).status, 201);
      const [[user]] = await pool.query('SELECT id FROM users WHERE email=?', [email]);
      users.push({ ...user, email, cookie: (await request('auth/login', { account: email, password })).cookie });
    }
    const [[fixture]] = await pool.query('SELECT m.id AS movie_id,r.id AS room_id FROM movies m CROSS JOIN rooms r LIMIT 1');
    assert.ok(fixture, 'Import database fixtures first');
    const [show] = await pool.query("INSERT INTO showtimes(movie_id,room_id,starts_at,ends_at,base_price) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 30 DAY),DATE_ADD(NOW(),INTERVAL 30 DAY)+INTERVAL 2 HOUR,90000)", [fixture.movie_id, fixture.room_id]); showId = show.insertId;
    const [seats] = await pool.query('SELECT id FROM seats WHERE room_id=? ORDER BY id LIMIT 3', [fixture.room_id]);
    for (const seat of seats) await pool.query('INSERT INTO showtime_seats(showtime_id,seat_id,room_id,price) VALUES (?,?,?,90000)', [showId, seat.id, fixture.room_id]);
    const cookie = users[0].cookie;
    async function invoice(seat) {
      const hold = ok(await request('bookings/hold-seats', { showtimeId: showId, seatIds: [seat] }, cookie));
      const order = ok(await request('bookings/confirm', { holdId: hold.holdId, expectedTotal: 90000,
        recipient: {name:'VNPAY guest'} }, cookie));
      return { hold, order };
    }
    const { hold, order } = await invoice(seats[0].id);
    assert.equal((await request('payments/vnpay/create', { bookingId: order.bookingId })).status, 401);
    assert.equal((await request('payments/vnpay/create', { bookingId: order.bookingId }, users[1].cookie)).status, 404);
    const key = process.env.VNPAY_HASH_SECRET; delete process.env.VNPAY_HASH_SECRET;
    assert.equal(ok(await request('payments/vnpay/config')).configured, false);
    assert.equal((await request('payments/vnpay/create', { bookingId: order.bookingId }, cookie)).status, 503);
    process.env.VNPAY_HASH_SECRET = key;
    const [first, second] = await Promise.all([1, 2].map(() => request('payments/vnpay/create', { bookingId: order.bookingId }, cookie).then(ok)));
    assert.equal(first.reference, second.reference); assert.match(first.paymentUrl, /^https:\/\/sandbox.vnpaytest.vn\//);
    assert.equal((await request('payments/vnpay/status/' + first.reference, null, users[1].cookie)).status, 404);
    assert.equal((await request('bookings/confirm', { holdId: hold.holdId, expectedTotal: 91000 }, cookie)).status, 409);
    assert.equal(ok(await request('bookings/confirm', { holdId: hold.holdId, expectedTotal: 90000 }, cookie)).bookingId, order.bookingId);
    assert.equal((await request(`bookings/${order.bookingId}/pay`, { method: 'momo', outcome: 'success', requestId: randomUUID(), expectedTotal: 90000 }, cookie)).status, 409);
    const signed = query(first.reference);
    const returned = await request('payments/vnpay/return' + signed, null, null, 'manual');
    assert.equal(returned.status, 303); assert.match(returned.location, /#ket-qua-vnpay\/VN/);
    assert.equal(ok(await request('bookings/' + order.bookingCode, null, cookie)).status, 'pending');
    assert.equal((await request('payments/vnpay/ipn' + signed.replace('9000000', '100'))).body.RspCode, '97');
    assert.equal((await request('payments/vnpay/ipn' + query(first.reference, { vnp_Amount: '100' }))).body.RspCode, '04');
    const replies = await Promise.all([1, 2].map(() => request('payments/vnpay/ipn' + signed)));
    assert.deepEqual(replies.map(r => r.body.RspCode).sort(), ['00', '02']);
    const receipt = ok(await request('bookings/' + order.bookingCode, null, cookie));
    assert.equal(receipt.status, 'paid'); assert.match(receipt.ticketCode, /^NOVA-/); assert.equal(receipt.method, 'vnpay_sandbox');
    assert.equal(receipt.emailDelivery.status, 'queued');
    assert.equal(receipt.emailDelivery.recipient, users[0].email);
    const [[mailCount]] = await pool.query('SELECT COUNT(*) AS n FROM ticket_emails WHERE booking_id=?', [order.bookingId]); assert.equal(mailCount.n, 1);
    assert.equal(ok(await request('payments/vnpay/status/' + first.reference, null, cookie)).processingStatus, 'applied');
    const [[paid]] = await pool.query("SELECT COUNT(*) AS total FROM payments WHERE booking_id=? AND status='succeeded'", [order.bookingId]); assert.equal(Number(paid.total), 1);

    const retryOrder = (await invoice(seats[1].id)).order;
    const failed = ok(await request('payments/vnpay/create', { bookingId: retryOrder.bookingId }, cookie));
    assert.equal((await request('payments/vnpay/ipn' + query(failed.reference, { vnp_ResponseCode: '24', vnp_TransactionStatus: '02' }))).body.RspCode, '00');
    assert.equal(ok(await request('bookings/' + retryOrder.bookingCode, null, cookie)).status, 'payment_failed');
    const retry = ok(await request('payments/vnpay/create', { bookingId: retryOrder.bookingId }, cookie));
    assert.notEqual(retry.reference, failed.reference);
    assert.equal((await request('payments/vnpay/ipn' + query(retry.reference))).body.RspCode, '00');

    const cancelled = await invoice(seats[2].id);
    const late = ok(await request('payments/vnpay/create', { bookingId: cancelled.order.bookingId }, cookie));
    ok(await request('bookings/release-hold', { holdId: cancelled.hold.holdId }, cookie));
    assert.equal((await request('payments/vnpay/ipn' + query(late.reference))).body.RspCode, '00');
    assert.equal(ok(await request('payments/vnpay/status/' + late.reference, null, cookie)).processingStatus, 'needs_review');
    assert.equal(ok(await request('bookings/' + cancelled.order.bookingCode, null, cookie)).ticketCode, null);
    assert.equal(ok(await request('bookings/' + cancelled.order.bookingCode, null, cookie)).emailDelivery.status, 'not_requested');
    const [[inventory]] = await pool.query('SELECT state FROM showtime_seats WHERE showtime_id=? AND seat_id=?', [showId, seats[2].id]); assert.equal(inventory.state, 'available');

    // Build an already expired isolated fixture without changing a real hold or disabling FK checks.
    const [expired] = await pool.query("INSERT INTO seat_holds(user_id,showtime_id,created_at,expires_at) VALUES (?,?,DATE_SUB(NOW(),INTERVAL 4 MINUTE),DATE_SUB(NOW(),INTERVAL 1 MINUTE))", [users[0].id, showId]);
    const code = 'TEST-' + randomUUID().slice(0, 25);
    const [expOrder] = await pool.query('INSERT INTO bookings(booking_code,user_id,showtime_id,hold_id,ticket_subtotal,total_amount) VALUES (?,?,?,?,90000,90000)', [code, users[0].id, showId, expired.insertId]);
    await pool.query("INSERT INTO booking_seats(booking_id,showtime_id,seat_id,seat_label,unit_price) VALUES (?,?,?,'TEST',90000)", [expOrder.insertId, showId, seats[2].id]);
    const expRef = 'VN' + randomUUID().replaceAll('-', '');
    const [expPay] = await pool.query("INSERT INTO payments(booking_id,transaction_code,method,amount) VALUES (?,?,'vnpay_sandbox',90000)", [expOrder.insertId, expRef]);
    await pool.query("INSERT INTO vnpay_attempts(txn_ref,payment_id,pay_url,expires_at) VALUES (?,?,'https://sandbox.vnpaytest.vn/',DATE_SUB(NOW(),INTERVAL 1 MINUTE))", [expRef, expPay.insertId]);
    assert.equal((await request('payments/vnpay/ipn' + query(expRef))).body.RspCode, '00');
    assert.equal(ok(await request('payments/vnpay/status/' + expRef, null, cookie)).processingStatus, 'needs_review');
    assert.equal(ok(await request('bookings/' + code, null, cookie)).status, 'expired');
  } finally {
    if (showId) {
      await pool.query('DELETE a FROM vnpay_attempts a JOIN payments p ON p.id=a.payment_id JOIN bookings b ON b.id=p.booking_id WHERE b.showtime_id=?', [showId]);
      for (const table of ['payments', 'booking_items', 'booking_seats']) await pool.query('DELETE t FROM ' + table + ' t JOIN bookings b ON b.id=t.booking_id WHERE b.showtime_id=?', [showId]);
      await pool.query('DELETE FROM showtime_seats WHERE showtime_id=?', [showId]);
      await pool.query('DELETE FROM bookings WHERE showtime_id=?', [showId]);
      await pool.query('DELETE FROM seat_holds WHERE showtime_id=?', [showId]);
      await pool.query('DELETE FROM showtimes WHERE id=?', [showId]);
    }
    for (const u of users) await pool.query('DELETE FROM users WHERE id=? AND email=?', [u.id, u.email]);
    await new Promise(resolve => server.close(resolve)); await pool.end();
    for (const name of envNames) { if (oldEnv[name] === undefined) delete process.env[name]; else process.env[name] = oldEnv[name]; }
  }
});

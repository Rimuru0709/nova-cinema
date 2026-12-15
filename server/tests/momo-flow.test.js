import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import pool from '../src/config/db.js';
import auth from '../src/routes/auth.js';
import bookings from '../src/routes/bookingRoutes.js';
import vnpay from '../src/routes/vnpayRoutes.js';
import { createMomoRouter } from '../src/routes/momoRoutes.js';
import { momoConfig, signNotification } from '../src/services/momo.js';

// Disposable local fixtures and fake credentials. Never calls MoMo or changes existing orders.
test('MySQL MoMo: ownership, IPN, replay, timeout retry, failed retry, cross-gateway locks and late results', async () => {
  const names = ['MOMO_PARTNER_CODE', 'MOMO_ACCESS_KEY', 'MOMO_SECRET_KEY', 'MOMO_IPN_URL', 'MOMO_REDIRECT_URL', 'CLIENT_URL', 'VNPAY_TMN_CODE', 'VNPAY_HASH_SECRET', 'VNPAY_RETURN_URL', 'MAIL_ENABLED'];
  names.push('MOMO_MODE');
  const saved = Object.fromEntries(names.map(n => [n, process.env[n]]));
  process.env.MOMO_MODE = 'sandbox';
  process.env.MAIL_ENABLED = 'true';
  Object.assign(process.env, { MOMO_PARTNER_CODE: 'NOVA_TEST', MOMO_ACCESS_KEY: 'test-access', MOMO_SECRET_KEY: randomUUID(), MOMO_IPN_URL: 'https://api.example.test/api/payments/momo/ipn', MOMO_REDIRECT_URL: 'https://api.example.test/api/payments/momo/return', CLIENT_URL: 'https://example.test', VNPAY_TMN_CODE: 'TESTNOVA', VNPAY_HASH_SECRET: randomUUID(), VNPAY_RETURN_URL: 'https://api.example.test/api/payments/vnpay/return' });
  const config = momoConfig(), calls = [], payloads = new Map(); let failNext = false;
  const momo = createMomoRouter({ createPayment: async payload => {
    calls.push(payload.orderId); payloads.set(payload.orderId, payload);
    await new Promise(resolve => setTimeout(resolve, 40));
    if (failNext) { failNext = false; throw new Error('Test timeout'); }
    return 'https://test-payment.momo.vn/v2/gateway/pay?t=' + payload.orderId;
  } });
  const app = express(); app.use(express.json()); app.use('/api/auth', auth); app.use('/api/bookings', bookings); app.use('/api/payments/momo', momo); app.use('/api/payments/vnpay', vnpay);
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const users = []; let showId;
  const request = async (path, body, cookie, redirect = 'follow') => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', redirect, headers: { ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
    return { status: res.status, location: res.headers.get('location'), cookie: res.headers.getSetCookie().find(c => /^nova_session=[^;]/.test(c))?.split(';')[0], body: await res.json().catch(() => null) };
  };
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  let transaction = Date.now();
  function notification(reference, extra = {}) {
    const payload = payloads.get(reference);
    const data = { partnerCode: config.partnerCode, orderId: reference, requestId: reference, amount: payload.amount, orderInfo: payload.orderInfo, extraData: '', orderType: 'momo_wallet', resultCode: 0, message: 'Successful.', payType: 'qr', responseTime: Date.now(), transId: ++transaction, ...extra };
    return { ...data, signature: signNotification(data, config) };
  }
  try {
    for (let i = 0; i < 2; i++) {
      const email = `momo-test-${randomUUID()}@example.invalid`, password = randomUUID() + '!';
      assert.equal((await request('auth/register', { fullName: 'MoMo test', email, password })).status, 201);
      const [[user]] = await pool.query('SELECT id FROM users WHERE email=?', [email]);
      users.push({ ...user, email, cookie: (await request('auth/login', { account: email, password })).cookie });
    }
    const cookie = users[0].cookie;
    const [[fixture]] = await pool.query('SELECT m.id AS movie_id,r.id AS room_id FROM movies m CROSS JOIN rooms r LIMIT 1');
    assert.ok(fixture, 'Import local fixtures first');
    const [show] = await pool.query("INSERT INTO showtimes(movie_id,room_id,starts_at,ends_at,base_price) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 30 DAY),DATE_ADD(NOW(),INTERVAL 30 DAY)+INTERVAL 2 HOUR,90000)", [fixture.movie_id, fixture.room_id]); showId = show.insertId;
    const [seats] = await pool.query('SELECT id FROM seats WHERE room_id=? ORDER BY id LIMIT 8', [fixture.room_id]);
    assert.equal(seats.length, 8);
    for (const seat of seats) await pool.query('INSERT INTO showtime_seats(showtime_id,seat_id,room_id,price) VALUES (?,?,?,90000)', [showId, seat.id, fixture.room_id]);
    async function invoice(index) {
      const hold = ok(await request('bookings/hold-seats', { showtimeId: showId, seatIds: [seats[index].id] }, cookie));
      const order = ok(await request('bookings/confirm', { holdId: hold.holdId, expectedTotal: 90000 }, cookie));
      return { hold, order };
    }
    const { hold, order } = await invoice(0);
    assert.equal(ok(await request('payments/momo/config')).configured, true);
    const key = process.env.MOMO_SECRET_KEY; delete process.env.MOMO_SECRET_KEY;
    assert.equal(ok(await request('payments/momo/config')).configured, false);
    assert.equal((await request('payments/momo/create', { bookingId: order.bookingId }, cookie)).status, 503);
    process.env.MOMO_SECRET_KEY = key;
    assert.equal((await request('payments/momo/create', { bookingId: order.bookingId })).status, 401);
    assert.equal((await request('payments/momo/create', { bookingId: order.bookingId }, users[1].cookie)).status, 404);
    const concurrent = await Promise.all([1, 2].map(() => request('payments/momo/create', { bookingId: order.bookingId }, cookie)));
    assert.ok(concurrent.every(r => [200, 409].includes(r.status)), JSON.stringify(concurrent));
    const first = ok(concurrent.find(r => r.status === 200));
    assert.equal(calls.length, 1);
    assert.equal(ok(await request('payments/momo/create', { bookingId: order.bookingId }, cookie)).reference, first.reference);
    assert.equal(calls.length, 1);
    assert.equal((await request('payments/momo/status/' + first.reference, null, users[1].cookie)).status, 404);
    assert.equal((await request('bookings/confirm', { holdId: hold.holdId, expectedTotal: 91000 }, cookie)).status, 409);
    assert.equal(ok(await request('bookings/confirm', { holdId: hold.holdId, expectedTotal: 90000 }, cookie)).bookingId, order.bookingId);
    assert.equal((await request('payments/vnpay/create', { bookingId: order.bookingId }, cookie)).status, 409);
    assert.equal((await request(`bookings/${order.bookingId}/pay`, { method: 'card', outcome: 'success', requestId: randomUUID(), expectedTotal: 90000 }, cookie)).status, 409);
    const signed = notification(first.reference);
    const returned = await request('payments/momo/return?' + new URLSearchParams(signed), null, null, 'manual');
    assert.equal(returned.status, 303); assert.match(returned.location, /^https:\/\/example.test\/#ket-qua-momo\/MM/);
    assert.equal(ok(await request('bookings/' + order.bookingCode, null, cookie)).status, 'pending');
    assert.equal((await request('payments/momo/ipn', { ...signed, amount: 1 })).status, 400);
    assert.equal((await request('payments/momo/ipn', notification(first.reference, { amount: 1 }))).status, 400);
    assert.equal((await request('payments/momo/ipn', notification(first.reference, { resultCode: 9000 }))).status, 204);
    assert.equal(ok(await request('payments/momo/status/' + first.reference, null, cookie)).processingStatus, 'pending');
    const replay = await Promise.all([1, 2].map(() => request('payments/momo/ipn', signed)));
    assert.deepEqual(replay.map(r => r.status), [204, 204]);
    const receipt = ok(await request('bookings/' + order.bookingCode, null, cookie));
    assert.equal(receipt.status, 'paid'); assert.match(receipt.ticketCode, /^NOVA-/); assert.equal(receipt.method, 'momo_sandbox');
    assert.equal(receipt.emailDelivery.status, 'queued');
    assert.equal(receipt.emailDelivery.recipient, users[0].email);
    assert.equal(ok(await request('payments/momo/status/' + first.reference, null, cookie)).processingStatus, 'applied');
    const [[paid]] = await pool.query("SELECT COUNT(*) AS total FROM payments WHERE booking_id=? AND status='succeeded'", [order.bookingId]); assert.equal(Number(paid.total), 1);
    assert.equal((await request('payments/momo/ipn', notification(first.reference, { resultCode: 1006 }))).status, 409);

    const retryOrder = (await invoice(1)).order;
    const failed = ok(await request('payments/momo/create', { bookingId: retryOrder.bookingId }, cookie));
    assert.equal((await request('payments/momo/ipn', notification(failed.reference, { resultCode: 1006 }))).status, 204);
    assert.equal(ok(await request('bookings/' + retryOrder.bookingCode, null, cookie)).status, 'payment_failed');
    const retry = ok(await request('payments/momo/create', { bookingId: retryOrder.bookingId }, cookie));
    assert.notEqual(retry.reference, failed.reference);
    assert.equal((await request('payments/momo/ipn', notification(retry.reference))).status, 204);

    const cancelled = await invoice(2), late = ok(await request('payments/momo/create', { bookingId: cancelled.order.bookingId }, cookie));
    ok(await request('bookings/release-hold', { holdId: cancelled.hold.holdId }, cookie));
    assert.equal((await request('payments/momo/ipn', notification(late.reference))).status, 204);
    assert.equal(ok(await request('payments/momo/status/' + late.reference, null, cookie)).processingStatus, 'needs_review');
    assert.equal(ok(await request('bookings/' + cancelled.order.bookingCode, null, cookie)).ticketCode, null);

    const timed = await invoice(3); failNext = true;
    assert.equal((await request('payments/momo/create', { bookingId: timed.order.bookingId }, cookie)).status, 503);
    const timedRef = calls.at(-1);
    assert.equal(ok(await request('payments/momo/create', { bookingId: timed.order.bookingId }, cookie)).reference, timedRef);
    assert.deepEqual(calls.slice(-2), [timedRef, timedRef]);

    const expired = await invoice(4), expPay = ok(await request('payments/momo/create', { bookingId: expired.order.bookingId }, cookie));
    // Simulate the expiry job on this disposable fixture, respecting the composite hold FK.
    await pool.query("UPDATE showtime_seats SET state='available',hold_id=NULL,held_until=NULL WHERE hold_id=?", [expired.hold.holdId]);
    await pool.query('UPDATE seat_holds SET created_at=DATE_SUB(NOW(),INTERVAL 4 MINUTE),expires_at=DATE_SUB(NOW(),INTERVAL 1 MINUTE) WHERE id=?', [expired.hold.holdId]);
    assert.equal((await request('payments/momo/ipn', notification(expPay.reference))).status, 204);
    assert.equal(ok(await request('payments/momo/status/' + expPay.reference, null, cookie)).processingStatus, 'needs_review');
    assert.equal(ok(await request('bookings/' + expired.order.bookingCode, null, cookie)).ticketCode, null);

    const vnpOrder = (await invoice(5)).order;
    ok(await request('payments/vnpay/create', { bookingId: vnpOrder.bookingId }, cookie));
    assert.equal((await request('payments/momo/create', { bookingId: vnpOrder.bookingId }, cookie)).status, 409);

    const loginPath = 'payments/momo/demo/login';
    const credentials = { username: 'demo', password: 'Demo@123' };
    assert.equal((await request(loginPath, credentials, cookie)).status, 403);
    process.env.MOMO_MODE = 'demo';
    assert.equal(ok(await request('payments/momo/config')).environment, 'demo');
    assert.equal((await request(loginPath, { ...credentials, bookingCode: vnpOrder.bookingCode }, cookie)).status, 409);
    const demo = await invoice(6);
    const login = { ...credentials, bookingCode: demo.order.bookingCode };
    assert.equal((await request(loginPath, login, users[1].cookie)).status, 409);
    assert.equal((await request(loginPath, { ...login, password: 'wrong' }, cookie)).status, 401);
    const wallet = ok(await request(loginPath, login, cookie));
    assert.equal(wallet.balance, 1000000);
    const payPath = 'bookings/' + demo.order.bookingId + '/pay';
    const pay = { method: 'momo_demo', outcome: 'success', expectedTotal: wallet.total, requestId: wallet.requestId, token: wallet.token };
    assert.equal((await request(payPath, { ...pay, expectedTotal: 1 }, cookie)).status, 403);
    assert.equal((await request(payPath, pay, users[1].cookie)).status, 403);
    const results = await Promise.all([request(payPath, pay, cookie), request(payPath, pay, cookie)]);
    results.forEach(r => assert.equal(ok(r).status, 'paid'));
    const ticket = ok(await request('bookings/' + login.bookingCode, null, cookie));
    assert.equal(ticket.method, 'momo_demo');
    assert.equal(ticket.payments.length, 1);
    assert.match(ticket.ticketCode, /^NOVA-/);
    const next = await invoice(7);
    const nextWallet = ok(await request(loginPath, { ...credentials, bookingCode: next.order.bookingCode }, cookie));
    assert.equal(nextWallet.balance, 910000);
    const nextPath = 'bookings/' + next.order.bookingId + '/pay';
    assert.equal((await request(nextPath, pay, cookie)).status, 403);
    ok(await request('bookings/release-hold', { holdId: next.hold.holdId }, cookie));
    assert.equal((await request(nextPath, { ...pay, token: nextWallet.token, requestId: nextWallet.requestId }, cookie)).status, 409);
    assert.equal(ok(await request('bookings/' + next.order.bookingCode, null, cookie)).ticketCode, null);
  } finally {
    if (showId) {
      for (const table of ['momo_attempts', 'vnpay_attempts']) await pool.query('DELETE a FROM ' + table + ' a JOIN payments p ON p.id=a.payment_id JOIN bookings b ON b.id=p.booking_id WHERE b.showtime_id=?', [showId]);
      for (const table of ['payments', 'booking_items', 'booking_seats']) await pool.query('DELETE t FROM ' + table + ' t JOIN bookings b ON b.id=t.booking_id WHERE b.showtime_id=?', [showId]);
      await pool.query('DELETE FROM showtime_seats WHERE showtime_id=?', [showId]);
      await pool.query('DELETE FROM bookings WHERE showtime_id=?', [showId]);
      await pool.query('DELETE FROM seat_holds WHERE showtime_id=?', [showId]);
      await pool.query('DELETE FROM showtimes WHERE id=?', [showId]);
    }
    for (const user of users) await pool.query('DELETE FROM users WHERE id=? AND email=?', [user.id, user.email]);
    await new Promise(resolve => server.close(resolve)); await pool.end();
    for (const name of names) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
  }
});

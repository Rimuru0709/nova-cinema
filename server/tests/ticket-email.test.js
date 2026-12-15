import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import pool from '../src/config/db.js';
import { deliverNextTicketEmail, enqueueTicketEmail, mailConfig, ticketEmailStatus } from '../src/services/ticketEmail.js';
import { ticketEmailMessage } from '../src/services/ticketEmailTemplate.js';

const config = { clientUrl: 'https://novacinema.id.vn', from: { name: 'NOVA CINEMA', address: 'nova@example.invalid' } };
test('Mail config requires credentials and safe ticket links; TLS remains enabled', () => {
  assert.throws(() => mailConfig({}));
  const env = { SMTP_USER: 'nova@example.invalid', SMTP_PASS: 'fake-app-password', CLIENT_URL: config.clientUrl };
  assert.equal(mailConfig(env).smtp.secure, true);
  assert.equal(mailConfig({ ...env, SMTP_PORT: '587' }).smtp.requireTLS, true);
  for (const url of ['javascript:alert(1)', 'https://user:pass@example.com', 'http://example.com']) assert.throws(() => mailConfig({ ...env, CLIENT_URL: url }));
});

test('Email escapes user content, includes inline QR and correct Vietnam time; unpaid orders rejected', async () => {
  const order = { status: 'paid', qr_token: 'NOVA-' + randomUUID(), booking_code: 'NC-TEST', full_name: '<script>alert(1)</script>',
    movie_title: 'A & B', cinema_name: 'NOVA', room_name: '1', starts_at: '2026-12-10T12:00:00Z', paid_at: '2026-12-10T10:00:00Z',
    method: 'vnpay_sandbox', ticket_subtotal: 90000, product_subtotal: 45000, total_amount: 135000, seats: [{ seat_label: 'C7' }],
    items: [{ product_name: '<img onerror=alert(1)>', quantity: 1, unit_price: 45000 }] };
  const message = await ticketEmailMessage(order, { ...config, recipient: 'test@example.invalid', messageKey: randomUUID() });
  assert.doesNotMatch(message.html, /<script>|<img onerror/);
  assert.match(message.html, /&lt;script&gt;/); assert.match(message.html, /19:00/);
  assert.match(message.text, /C7/); assert.match(message.text, /135\.000/);
  assert.match(message.html, /https:\/\/novacinema.id.vn\/#xac-nhan-dat-ve\/NC-TEST/);
  const [qr] = message.attachments;
  assert.match(qr.cid, /^qr-[a-f0-9-]+@novacinema\.id\.vn$/);
  assert.equal(qr.content.subarray(1, 4).toString(), 'PNG');
  assert.match(message.html, /<td [^>]*align="center"[^>]*>\s*<img src="cid:/);
  const resend = await ticketEmailMessage(order, { ...config, recipient: 'test@example.invalid', messageKey: randomUUID() });
  assert.notEqual(resend.attachments[0].cid, qr.cid);
  assert.deepEqual(resend.attachments[0].content, qr.content);
  // Inspect the serialized MIME parts without opening an SMTP connection.
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  const raw = (await transport.sendMail(message)).message.toString();
  assert.match(raw, /Content-Type: multipart\/related;/i);
  assert.equal(raw.match(/Content-Type: image\/png/gi)?.length, 1);
  assert.ok(raw.replace(/=\r?\n/g, '').includes(`cid:${qr.cid}"`));
  assert.ok(raw.includes(`Content-ID: <${qr.cid}>`));
  assert.match(raw, /Content-Disposition: inline\r?\n/i);
  assert.doesNotMatch(raw, /Content-Disposition: attachment|filename=/i);
  await assert.rejects(ticketEmailMessage({ ...order, status: 'pending' }, config));
});

test('MySQL email queue: atomic rollback, deduplication, concurrency, retry, lease recovery and paid-only sending', async () => {
  const previous = process.env.MAIL_ENABLED;
  process.env.MAIL_ENABLED = 'true';
  const ids = []; let userId;
  const recipient = `email-test-${randomUUID()}@example.invalid`;
  const db = await pool.getConnection();
  try {
    const [user] = await pool.query("INSERT INTO users(full_name,email,password_hash) VALUES ('Email test',?,'test-only')", [recipient]); userId = user.insertId;
    const [[show]] = await pool.query('SELECT id FROM showtimes LIMIT 1'); assert.ok(show);
    async function order(paid = true) {
      const [insert] = await pool.query('INSERT INTO bookings(booking_code,user_id,showtime_id,status,ticket_subtotal,total_amount,paid_at,qr_token) VALUES (?,?,?,?,90000,90000,?,?)',
        ['ET-' + randomUUID().slice(0, 28), userId, show.id, paid ? 'paid' : 'pending', paid ? new Date() : null, paid ? 'NOVA-' + randomUUID() : null]);
      ids.push(insert.insertId); return insert.insertId;
    }
    const id = await order();
    await db.beginTransaction(); await enqueueTicketEmail(db, id); await db.rollback();
    assert.equal((await ticketEmailStatus(id)).status, 'not_requested');
    await db.beginTransaction(); await enqueueTicketEmail(db, id); await enqueueTicketEmail(db, id); await db.commit();
    assert.equal((await ticketEmailStatus(id)).recipient, recipient);
    const sent = [];
    const transport = { sendMail: async message => { sent.push(message); await new Promise(r => setTimeout(r, 30)); return { accepted: [message.to.address] }; } };
    const run = (bookingId, customTransport = transport) => deliverNextTicketEmail({ bookingId, transport: customTransport, config });
    await Promise.all([run(id), run(id)]);
    assert.equal(sent.length, 1); assert.equal((await ticketEmailStatus(id)).status, 'sent');
    await enqueueTicketEmail(pool, id); assert.equal(await run(id), false); assert.equal(sent.length, 1);
    const unpaid = await order(false); await enqueueTicketEmail(pool, unpaid);
    assert.equal((await ticketEmailStatus(unpaid)).status, 'not_requested');

    const retry = await order(); await enqueueTicketEmail(pool, retry);
    const messages = [];
    await run(retry, { sendMail: async m => { messages.push(m); throw Object.assign(new Error('secret must not be stored'), { code: 'ETIMEDOUT' }); } });
    assert.equal((await ticketEmailStatus(retry)).status, 'queued');
    assert.equal(await run(retry), false); // backoff respected
    await pool.query('UPDATE ticket_emails SET next_attempt_at=NOW() WHERE booking_id=?', [retry]);
    await run(retry); assert.equal(sent.at(-1).messageId, messages[0].messageId);
    assert.equal((await ticketEmailStatus(retry)).status, 'sent');

    const recovered = await order(); await enqueueTicketEmail(pool, recovered);
    await pool.query("UPDATE ticket_emails SET status='sending',attempts=1,lease_token='old',lease_until=DATE_SUB(NOW(),INTERVAL 1 MINUTE) WHERE booking_id=?", [recovered]);
    await run(recovered); assert.equal((await ticketEmailStatus(recovered)).status, 'sent');
    const rejected = await order(); await enqueueTicketEmail(pool, rejected);
    await pool.query('UPDATE ticket_emails SET attempts=4 WHERE booking_id=?', [rejected]);
    await run(rejected, { sendMail: async () => ({ accepted: [], rejected: [recipient] }) });
    assert.equal((await ticketEmailStatus(rejected)).status, 'failed');
    assert.equal(await run(rejected), false);
    const revoked = await order(); await enqueueTicketEmail(pool, revoked);
    await pool.query("UPDATE bookings SET status='cancelled',paid_at=NULL,qr_token=NULL WHERE id=?", [revoked]);
    await run(revoked); assert.equal((await ticketEmailStatus(revoked)).status, 'cancelled');
    process.env.MAIL_ENABLED = 'false';
    const disabled = await order(); await enqueueTicketEmail(pool, disabled);
    const [[count]] = await pool.query('SELECT COUNT(*) AS n FROM ticket_emails WHERE booking_id=?', [disabled]); assert.equal(count.n, 0);
  } finally {
    await db.rollback(); db.release();
    for (const id of ids) await pool.query('DELETE FROM bookings WHERE id=? AND user_id=?', [id, userId]);
    if (userId) await pool.query('DELETE FROM users WHERE id=? AND email=?', [userId, recipient]);
    if (previous === undefined) delete process.env.MAIL_ENABLED; else process.env.MAIL_ENABLED = previous;
    await pool.end();
  }
});

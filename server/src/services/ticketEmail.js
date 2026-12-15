import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import pool from '../config/db.js';
import { ticketEmailMessage } from './ticketEmailTemplate.js';

export const emailEnabled = () => process.env.MAIL_ENABLED === 'true';
export function validateTicketEmail(value) {
  const email = typeof value === 'string' ? value.trim() : '';
  if (email.length > 254 || !/^[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(email)
    || email.includes('..') || email.startsWith('.') || email.includes('.@') || /^admin@nova\.vn$/i.test(email)) {
    throw Object.assign(new Error('Email tài khoản không hợp lệ. Vui lòng kiểm tra thông tin tài khoản.'), { statusCode: 400 });
  }
  return email;
}
export function mailConfig(env = process.env) {
  const user = (env.SMTP_USER || '').trim(), pass = env.SMTP_PASS || '';
  const host = (env.SMTP_HOST || 'smtp.gmail.com').trim(), port = Number(env.SMTP_PORT || 465);
  if (!/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(user) || !pass || ![465, 587].includes(port)) throw new Error('MAIL_CONFIG_MISSING');
  const client = new URL(env.CLIENT_URL || '');
  if (client.username || client.password || client.search || client.hash || (client.protocol !== 'https:' && !(client.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(client.hostname)))) throw new Error('MAIL_CLIENT_URL_INVALID');
  return { clientUrl: client.href, from: { name: env.MAIL_FROM_NAME || 'NOVA CINEMA', address: user },
    smtp: { host, port, secure: port === 465, requireTLS: true, auth: { user, pass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 45000,
      disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false } };
}

// Call inside the same transaction as issuing the ticket. Duplicate IPNs cannot create another email.
// Opt-in: enabling mail does not send old bookings or browser-only demo orders.
export async function enqueueTicketEmail(db, bookingId) {
  if (!emailEnabled()) return;
  await db.query(`INSERT INTO ticket_emails(booking_id,recipient,message_key)
    SELECT b.id,u.email,? FROM bookings b JOIN users u ON u.id=b.user_id
    WHERE b.id=? AND b.status='paid' AND b.qr_token IS NOT NULL AND u.email <> 'admin@nova.vn'
    ON DUPLICATE KEY UPDATE booking_id=ticket_emails.booking_id`, [randomUUID(), bookingId]);
}

export async function ticketEmailStatus(bookingId) {
  if (!emailEnabled()) return { status: 'disabled' };
  const [[row]] = await pool.query('SELECT status,recipient,sent_at AS sentAt FROM ticket_emails WHERE booking_id=?', [bookingId]);
  return row || { status: 'not_requested' };
}

async function claimEmail(database, bookingId) {
  const db = await database.getConnection();
  try {
    await db.beginTransaction();
    await db.query("UPDATE ticket_emails SET status='failed',lease_token=NULL,lease_until=NULL,last_error='LEASE_EXPIRED' WHERE status='sending' AND lease_until<NOW() AND attempts>=5 AND (? IS NULL OR booking_id=?)", [bookingId ?? null, bookingId ?? null]);
    const [[row]] = await db.query(`SELECT * FROM ticket_emails WHERE attempts<5 AND
      ((status='queued' AND next_attempt_at<=NOW()) OR (status='sending' AND lease_until<NOW()))
      AND (? IS NULL OR booking_id=?) ORDER BY next_attempt_at,booking_id LIMIT 1 FOR UPDATE SKIP LOCKED`, [bookingId ?? null, bookingId ?? null]);
    if (!row) { await db.commit(); return null; }
    const token = randomUUID();
    await db.query("UPDATE ticket_emails SET status='sending',attempts=attempts+1,lease_token=?,lease_until=DATE_ADD(NOW(),INTERVAL 3 MINUTE) WHERE booking_id=?", [token, row.booking_id]);
    await db.commit(); return { ...row, attempts: row.attempts + 1, lease_token: token };
  } catch (error) { await db.rollback(); throw error; }
  finally { db.release(); }
}

// SMTP cannot guarantee exactly-once delivery after a crash between acceptance and recording sent_at.
// A stable Message-ID, durable row and lease prevent normal callback/worker duplicates.
export async function deliverNextTicketEmail({ database = pool, transport, config, bookingId }) {
  const job = await claimEmail(database, bookingId);
  if (!job) return false;
  try {
    const [[order]] = await database.query(`SELECT b.*,
      u.email AS owner_email, u.full_name,
      m.title AS movie_title,s.starts_at,c.name AS cinema_name,r.name AS room_name,
      (SELECT method FROM payments WHERE booking_id=b.id AND status='succeeded' ORDER BY id DESC LIMIT 1) AS method
      FROM bookings b JOIN users u ON u.id=b.user_id JOIN showtimes s ON s.id=b.showtime_id JOIN movies m ON m.id=s.movie_id
      JOIN rooms r ON r.id=s.room_id JOIN cinemas c ON c.id=r.cinema_id WHERE b.id=?`, [job.booking_id]);
    if (!order || order.status !== 'paid' || !order.qr_token) {
      await database.query("UPDATE ticket_emails SET status='cancelled',lease_token=NULL,lease_until=NULL WHERE booking_id=? AND lease_token=?", [job.booking_id, job.lease_token]);
      return true;
    }
    // Recheck the owner even for jobs queued before the account-only delivery change.
    const recipient = validateTicketEmail(order.owner_email);
    if (recipient !== job.recipient) {
      await database.query('UPDATE ticket_emails SET recipient=? WHERE booking_id=? AND lease_token=?',
        [recipient, job.booking_id, job.lease_token]);
    }
    [order.seats] = await database.query('SELECT seat_label FROM booking_seats WHERE booking_id=? ORDER BY seat_label', [job.booking_id]);
    [order.items] = await database.query('SELECT product_name,quantity,unit_price FROM booking_items WHERE booking_id=?', [job.booking_id]);
    const message = await ticketEmailMessage(order, { ...config, recipient, messageKey: job.message_key });
    const result = await transport.sendMail(message);
    if (!result.accepted?.some(value => String(value).toLowerCase() === recipient.toLowerCase())) throw Object.assign(new Error('MAIL_NOT_ACCEPTED'), { code: 'ERECIPIENT' });
    await database.query("UPDATE ticket_emails SET status='sent',sent_at=NOW(),last_error=NULL,lease_token=NULL,lease_until=NULL WHERE booking_id=? AND lease_token=?", [job.booking_id, job.lease_token]);
  } catch (error) {
    // Never persist SMTP responses or credentials: they may contain personal data.
    const code = ['EAUTH','ECONNECTION','ETIMEDOUT','ESOCKET','ERECIPIENT','EENVELOPE','EMESSAGE'].includes(error.code) ? error.code : 'MAIL_DELIVERY_ERROR';
    const minutes = Math.min(60, 2 ** job.attempts);
    await database.query(`UPDATE ticket_emails SET status=?,next_attempt_at=DATE_ADD(NOW(),INTERVAL ? MINUTE),last_error=?,lease_token=NULL,lease_until=NULL
      WHERE booking_id=? AND lease_token=?`, [job.attempts >= 5 ? 'failed' : 'queued', minutes, code, job.booking_id, job.lease_token]);
  }
  return true;
}

export async function startTicketEmailWorker() {
  if (!emailEnabled()) return;
  const config = mailConfig();
  await pool.query('SELECT booking_id FROM ticket_emails LIMIT 0');
  await pool.query('SELECT recipient_email FROM booking_recipients LIMIT 0');
  const transport = nodemailer.createTransport(config.smtp);
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { for (let i = 0; i < 5 && await deliverNextTicketEmail({ transport, config }); i++); }
    catch { console.error('Chưa xử lý được hàng đợi email vé. Kiểm tra MySQL và cấu hình gửi thư.'); }
    finally { running = false; }
  };
  setInterval(tick, 10000).unref();
  void tick();
}

import { readFile } from 'node:fs/promises';
import pool from '../src/config/db.js';
try {
  await pool.query(await readFile(new URL('../../database/006_ticket_emails.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../../database/008_booking_recipients.sql', import.meta.url), 'utf8'));
  console.log('Đã chuẩn bị hàng đợi email vé. Không gửi lại các đơn cũ.');
} catch (error) { console.error('Chưa chuẩn bị được email:', error.code || error.name); process.exitCode = 1; }
finally { await pool.end(); }

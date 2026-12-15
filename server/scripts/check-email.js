import 'dotenv/config';
import nodemailer from 'nodemailer';
import { mailConfig } from '../src/services/ticketEmail.js';
import pool from '../src/config/db.js';
let transport;
try {
  const config = mailConfig();
  await pool.query('SELECT booking_id FROM ticket_emails LIMIT 0');
  await pool.query('SELECT recipient_email FROM booking_recipients LIMIT 0');
  transport = nodemailer.createTransport(config.smtp);
  await transport.verify();
  console.log('Kết nối SMTP và bảng email đã sẵn sàng. Chưa gửi email nào.');
} catch (error) { console.error('Kiểm tra email chưa đạt:', error.code || 'Kiểm tra SMTP_USER, SMTP_PASS, CLIENT_URL và chạy db:email.'); process.exitCode = 1; }
finally { transport?.close(); await pool.end(); }

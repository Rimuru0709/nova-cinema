import { readFile } from 'node:fs/promises';
import pool from '../src/config/db.js';
try {
  await pool.query(await readFile(new URL('../../database/004_vnpay_sandbox.sql', import.meta.url), 'utf8'));
  console.log('Đã chuẩn bị bảng VNPAY Sandbox; giữ nguyên dữ liệu hiện có.');
} catch (error) { console.error('Chưa chuẩn bị được VNPAY:', error.code || error.name); process.exitCode = 1; }
finally { await pool.end(); }

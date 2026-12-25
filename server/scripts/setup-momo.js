import { readFile } from 'node:fs/promises';
import pool from '../src/config/db.js';
try {
  await pool.query(await readFile(new URL('../../database/005_momo_sandbox.sql', import.meta.url), 'utf8'));
  console.log('Đã chuẩn bị bảng MoMo Sandbox; giữ nguyên dữ liệu hiện có.');
} catch (error) { console.error('Chưa chuẩn bị được MoMo:', error.code || error.name); process.exitCode = 1; }
finally { await pool.end(); }

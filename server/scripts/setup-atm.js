import { readFile } from 'node:fs/promises';
import pool from '../src/config/db.js';

try {
  const migration = new URL('../../database/007_atm_transfer_reports.sql', import.meta.url);
  await pool.query(await readFile(migration, 'utf8'));
  // Existing installations keep their original transfer notes.
  const [columns] = await pool.query('SHOW COLUMNS FROM atm_transfer_reports');
  const changes = [];
  if (columns.some(c => c.Field === 'transfer_note' && c.Null === 'NO')) {
    changes.push('MODIFY COLUMN transfer_note VARCHAR(140) NULL');
  }
  for (const [field, type] of Object.entries({ bank_name: 'VARCHAR(100)', card_last4: 'CHAR(4)', cardholder_name: 'VARCHAR(100)' })) {
    if (!columns.some(c => c.Field === field)) changes.push('ADD COLUMN ' + field + ' ' + type + ' NULL');
  }
  if (changes.length) await pool.query('ALTER TABLE atm_transfer_reports ' + changes.join(', '));
  console.log('Đã chuẩn bị bảng thông báo chuyển khoản ATM.');
} catch (error) {
  console.error('Chưa tạo được bảng thông báo ATM:', error.code || error.name);
  process.exitCode = 1;
} finally {
  await pool.end();
}

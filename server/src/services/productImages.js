import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { PNG } from 'pngjs';

export const productImageDir = fileURLToPath(new URL('../../.local/product-images/', import.meta.url));

// The browser sends a bounded PNG thumbnail. Never use a client filename as a path.
export async function storeProductImage(bytes) {
  let png;
  try {
    if (!Buffer.isBuffer(bytes) || bytes.length < 33 || bytes.toString('ascii', 12, 16) !== 'IHDR' ||
        bytes.readUInt32BE(16) > 512 || bytes.readUInt32BE(20) > 512 || bytes[28] !== 0) {
      throw new Error('Invalid image dimensions');
    }
    png = PNG.sync.write(PNG.sync.read(bytes));
  } catch {
    throw Object.assign(new Error('Ảnh không hợp lệ. Hãy chọn lại ảnh PNG, JPG hoặc WebP.'), { statusCode: 400 });
  }
  const filename = createHash('sha256').update(png).digest('hex') + '.png';
  await mkdir(productImageDir, { recursive: true });
  try {
    await writeFile(join(productImageDir, filename), png, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  return '/api/product-images/' + filename;
}

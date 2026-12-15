import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createPayload, momoConfig, MOMO_CREATE_URL, sandboxPayUrl, signRequest } from '../src/services/momo.js';

// Creates a synthetic sandbox payment link only: no charge, booking, QR ticket or database write.
// --sample reads three literal demo credentials; it never executes the downloaded script.
try {
  const args = process.argv.slice(2);
  if (args.length && !(args.length === 2 && args[0] === '--sample')) throw new Error('ARGUMENTS');
  let env = process.env;
  if (args[0] === '--sample') {
    const source = await readFile(args[1], 'utf8');
    const literal = name => {
      const value = source.match(new RegExp(`\\bvar\\s+${name}\\s*=\\s*['"]([^'"\\r\\n]+)['"]`))?.[1];
      if (!value) throw new Error('SAMPLE_FORMAT');
      return value;
    };
    env = { MOMO_PARTNER_CODE: literal('partnerCode'), MOMO_ACCESS_KEY: literal('accessKey'), MOMO_SECRET_KEY: literal('secretkey'),
      MOMO_IPN_URL: 'https://api.novacinema.id.vn/api/payments/momo/ipn', MOMO_REDIRECT_URL: 'https://api.novacinema.id.vn/api/payments/momo/return', CLIENT_URL: 'https://novacinema.id.vn' };
    console.log('Kiểm tra bộ mã demo từ file mẫu, không ghi mã vào .env.');
  }
  const config = momoConfig(env), payload = createPayload('MM' + randomUUID().replaceAll('-', ''), 10000, config);
  const response = await fetch(MOMO_CREATE_URL, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, signature: signRequest(payload, config) }) });
  console.log('Phản hồi cổng:', response.status, response.headers.get('content-type'));
  const body = await response.text();
  let result;
  try { result = JSON.parse(body); }
  catch { console.log('Cổng không trả JSON như API yêu cầu. Chưa thể kết luận bộ mã đúng hay sai.'); process.exitCode = 1; throw new Error('GATEWAY_NON_JSON'); }
  console.log('HTTP:', response.status, '| MoMo resultCode:', Number.isInteger(result.resultCode) ? result.resultCode : 'không hợp lệ');
  if (!response.ok || result.resultCode !== 0) {
    if (result.resultCode === 11) console.log('MoMo từ chối cấu hình truy cập/merchant. Cần bộ mã test được MoMo cấp hoặc kích hoạt.');
    else console.log('MoMo chưa chấp nhận yêu cầu. Kiểm tra mã kết quả trong tài liệu MoMo và cấu hình merchant.');
    process.exitCode = 1;
  } else {
    if (result.partnerCode !== payload.partnerCode || result.orderId !== payload.orderId || result.requestId !== payload.requestId || Number(result.amount) !== payload.amount) throw new Error('RESPONSE_MISMATCH');
    console.log('Đã tạo được link thanh toán thử:');
    console.log(sandboxPayUrl(result.payUrl));
    console.log('Đây chỉ là kiểm tra kết nối. Không có đơn đặt vé để cấp vé; chưa kiểm chứng IPN trên VPS.');
  }
} catch (error) {
  console.error('Kiểm tra MoMo chưa hoàn tất:', error.cause?.code || error.code || error.name);
  process.exitCode = 1;
}

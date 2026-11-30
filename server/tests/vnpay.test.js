import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { paymentUrl, readSignedQuery, sign, signingText, vnDate, vnpayConfig } from '../src/services/vnpay.js';

const config = { tmnCode: 'TESTNOVA', secret: 'test-only-not-a-merchant-key', returnUrl: 'https://nova.example/api/payments/vnpay/return' };
const response = { vnp_TmnCode: config.tmnCode, vnp_TxnRef: 'VN' + 'a'.repeat(32), vnp_Amount: '9000000', vnp_ResponseCode: '00', vnp_TransactionStatus: '00' };
const signed = values => '/ipn?' + signingText(values) + '&vnp_SecureHash=' + sign(values, config.secret);
test('VNPAY canonical encoding, Vietnam timezone, amount multiplier and sandbox-only host', () => {
  const input = { z: 'A B+C', a: 'https://site.test/a?x=1&y=2' };
  const canonical = 'a=https%3A%2F%2Fsite.test%2Fa%3Fx%3D1%26y%3D2&z=A+B%2BC';
  assert.equal(signingText(input), canonical);
  assert.equal(sign(input, config.secret), createHmac('sha512', config.secret).update(canonical).digest('hex'));
  assert.equal(vnDate(new Date('2026-11-30T18:05:09Z')), '20261201010509');
  const url = new URL(paymentUrl({ reference: response.vnp_TxnRef, amount: 90000, now: new Date('2026-11-30T10:00:00Z'), expiresAt: new Date('2026-11-30T10:03:00Z'), ip: '127.0.0.1' }, config));
  assert.equal(url.origin, 'https://sandbox.vnpaytest.vn');
  assert.equal(url.searchParams.get('vnp_Amount'), '9000000');
  assert.equal(url.searchParams.get('vnp_ExpireDate'), '20261130170300');
  assert.equal(url.searchParams.get('vnp_ReturnUrl'), config.returnUrl);
  assert.throws(() => paymentUrl({ amount: 1 }, config));
});
test('IPN rejects tampering, wrong merchant, duplicate parameters, invalid numeric amount', () => {
  const good = signed(response);
  assert.equal(readSignedQuery(good, config).vnp_TxnRef, response.vnp_TxnRef);
  assert.equal(readSignedQuery(good.replace('9000000', '100'), config), null);
  assert.equal(readSignedQuery(good + '&vnp_Amount=9000000', config), null);
  assert.equal(readSignedQuery(good + '&other=1', config), null);
  assert.equal(readSignedQuery(signed({ ...response, vnp_TmnCode: 'OTHER' }), config), null);
  assert.equal(readSignedQuery(signed({ ...response, vnp_Amount: '1e7' }), config), null);
  assert.equal(readSignedQuery('/ipn?vnp_SecureHash=bad', config), null);
});
test('Missing credentials and unsafe callback URL are rejected', () => {
  assert.throws(() => vnpayConfig({}), /Chưa cấu hình/);
  const env = { VNPAY_TMN_CODE: 'TEST', VNPAY_HASH_SECRET: 'secret', CLIENT_URL: 'http://localhost:5173', VNPAY_RETURN_URL: 'http://localhost:5000/api/payments/vnpay/return' };
  assert.equal(vnpayConfig(env).tmnCode, 'TEST');
  assert.throws(() => vnpayConfig({ ...env, VNPAY_RETURN_URL: 'javascript:alert(1)' }));
  assert.throws(() => vnpayConfig({ ...env, VNPAY_RETURN_URL: 'https://site.test/#return' }));
});

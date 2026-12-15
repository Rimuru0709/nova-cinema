import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { momoConfig, createPayload, signRequest, signNotification, readNotification, sandboxPayUrl, createMomoPayment, MOMO_CREATE_URL } from '../src/services/momo.js';

const env = { MOMO_PARTNER_CODE: 'NOVA_TEST', MOMO_ACCESS_KEY: 'fake-access', MOMO_SECRET_KEY: 'fake-secret', MOMO_IPN_URL: 'https://api.example.test/api/payments/momo/ipn', MOMO_REDIRECT_URL: 'https://api.example.test/api/payments/momo/return', CLIENT_URL: 'https://example.test' };
const config = momoConfig(env), reference = 'MM' + 'a'.repeat(32);
test('MoMo configuration requires credentials and public IPN; no live endpoints', () => {
  assert.throws(() => momoConfig({ ...env, MOMO_SECRET_KEY: '' }));
  assert.throws(() => momoConfig({ ...env, MOMO_IPN_URL: 'http://localhost:5000/ipn' }));
  assert.throws(() => momoConfig({ ...env, MOMO_REDIRECT_URL: 'https://api.example.test/#return' }));
  assert.throws(() => momoConfig({ ...env, CLIENT_URL: 'https://user:password@example.test' }));
  for (const url of ['https://payment.momo.vn/v2/gateway/pay', 'https://test-payment.momo.vn.evil.test/v2/gateway/pay', 'javascript:alert(1)', 'http://test-payment.momo.vn/v2/gateway/pay', 'https://test-payment.momo.vn/other', 'https://user@test-payment.momo.vn/v2/gateway/pay']) assert.throws(() => sandboxPayUrl(url));
});
test('MoMo signing matches documented raw field order, amounts use VND units', () => {
  const payload = createPayload(reference, 90000, config);
  const expected = `accessKey=fake-access&amount=90000&extraData=&ipnUrl=https://api.example.test/api/payments/momo/ipn&orderId=${reference}&orderInfo=Thanh toan ve NOVA ${reference}&partnerCode=NOVA_TEST&redirectUrl=https://api.example.test/api/payments/momo/return&requestId=${reference}&requestType=captureWallet`;
  assert.equal(signRequest(payload, config), createHmac('sha256', 'fake-secret').update(expected).digest('hex'));
  for (const amount of [0, 999, 1000.5, 50000001, NaN]) assert.throws(() => createPayload(reference, amount, config));
});
test('MoMo IPN rejects tampering, missing signed fields, unsafe transaction IDs and wrong merchant', () => {
  const n = { ...createPayload(reference, 90000, config), orderType: 'momo_wallet', resultCode: 0, message: 'Successful.', payType: 'qr', responseTime: 1790000000000, transId: 123456 };
  n.signature = signNotification(n, config);
  assert.equal(readNotification(n, config).resultCode, 0);
  for (const patch of [{ amount: 1000 }, { partnerCode: 'other' }, { orderId: 'other' }, { extraData: 'changed' }, { signature: '0'.repeat(64) }, { transId: Number.MAX_SAFE_INTEGER + 1 }, { message: undefined }]) assert.equal(readNotification({ ...n, ...patch }, config), null);
});
test('MoMo creation calls only sandbox, checks matching response and does not send secret', async () => {
  const payload = createPayload(reference, 90000, config), payUrl = 'https://test-payment.momo.vn/v2/gateway/pay?t=sample';
  const response = { partnerCode: payload.partnerCode, orderId: reference, requestId: reference, amount: 90000, resultCode: 0, payUrl };
  const result = await createMomoPayment(payload, config, async (url, options) => {
    assert.equal(url, MOMO_CREATE_URL); assert.equal(options.redirect, 'error');
    assert.doesNotMatch(options.body, /fake-secret/);
    assert.equal(JSON.parse(options.body).signature, signRequest(payload, config));
    return { ok: true, json: async () => response };
  });
  assert.equal(result, payUrl);
  for (const patch of [{ amount: 1 }, { partnerCode: 'wrong' }, { resultCode: 7000 }, { payUrl: 'https://payment.momo.vn/v2/gateway/pay' }]) await assert.rejects(() => createMomoPayment(payload, config, async () => ({ ok: true, json: async () => ({ ...response, ...patch }) })));
});

test('MoMo HTML gateway denial and invalid JSON never return a payment link or report success', async () => {
  const payload = createPayload(reference, 90000, config);
  await assert.rejects(() => createMomoPayment(payload, config, async () => ({ ok: false, status: 403, json: async () => { throw new SyntaxError('HTML'); } })), error => error.statusCode === 503 && error.gatewayHttpStatus === 403);
  for (const data of [null, [], 'unexpected']) await assert.rejects(() => createMomoPayment(payload, config, async () => ({ ok: true, json: async () => data })), error => error.statusCode === 503);
});

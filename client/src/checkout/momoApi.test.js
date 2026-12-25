import test from 'node:test';
import assert from 'node:assert/strict';
import { assertMomoSandboxUrl, momoApi } from './momoApi.js';
test('MoMo checkout refuses live gateways and deceptive redirect URLs', () => {
  const url = 'https://test-payment.momo.vn/v2/gateway/pay?t=test';
  assert.equal(assertMomoSandboxUrl(url), url);
  for (const value of ['https://payment.momo.vn/v2/gateway/pay', 'http://test-payment.momo.vn/v2/gateway/pay', 'https://test-payment.momo.vn.evil.test/v2/gateway/pay', 'https://user@test-payment.momo.vn/v2/gateway/pay', 'javascript:alert(1)']) assert.throws(() => assertMomoSandboxUrl(value));
});
test('MoMo API uses authenticated same-origin backend and reports errors', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, '/api/payments/momo/create');
      assert.equal(options.credentials, 'same-origin'); assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), { bookingId: 3 });
      return { ok: true, json: async () => ({ success: true, data: { reference: 'MM-test' } }) };
    };
    assert.equal((await momoApi('/create', { bookingId: 3 })).reference, 'MM-test');
    globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({ success: false, message: 'Chưa cấu hình' }) });
    await assert.rejects(() => momoApi('/config'), { status: 503, message: 'Chưa cấu hình' });
  } finally { globalThis.fetch = original; }
});

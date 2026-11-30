import test from 'node:test';
import assert from 'node:assert/strict';
import { assertSandboxUrl } from './vnpayApi.js';

test('Checkout only redirects to the VNPAY sandbox payment endpoint', () => {
  const url = 'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_TxnRef=VN123';
  assert.equal(assertSandboxUrl(url), url);
  for (const value of ['https://pay.vnpay.vn/paymentv2/vpcpay.html', 'https://sandbox.vnpaytest.vn.evil.test/paymentv2/vpcpay.html', 'javascript:alert(1)', 'http://sandbox.vnpaytest.vn/paymentv2/vpcpay.html', 'https://sandbox.vnpaytest.vn/other']) assert.throws(() => assertSandboxUrl(value));
});

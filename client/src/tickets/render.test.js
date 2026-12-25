import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createDemoBooking } from '../checkout/checkout.js';
import { saveSimulation } from '../confirmation/confirmation.js';

test('Rendered history retains its rows and links; unpaid orders never offer a QR', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  const previousStorage = globalThis.sessionStorage;
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  globalThis.sessionStorage = storage;
  try {
    const receipt = saveSimulation({ outcome: 'success', booking: createDemoBooking(), demoBooking: true, ready: true, missing: [],
      items: [{ id: 1, name: 'Combo kiểm thử', price: 45000, quantity: 2 }],
      contact: { name: 'Khách kiểm thử', email: 'test@example.invalid', phone: '' }, method: 'MoMo' }, storage);
    const { default: TicketsPage } = await vite.ssrLoadModule('/src/tickets/TicketsPage.jsx');
    const html = renderToStaticMarkup(React.createElement(TicketsPage, { targetOrderCode: receipt.orderCode }));
    assert.match(html, /<table/);
    assert.match(html, /Combo kiểm thử/);
    assert.ok(html.includes(`href="#chi-tiet-ve/${receipt.orderCode}"`));
    assert.match(html, /Lịch sử đặt vé/);
    const { default: OrderDetail } = await vite.ssrLoadModule('/src/tickets/OrderDetail.jsx');
    const atm = renderToStaticMarkup(React.createElement(OrderDetail, { order: {
      ...receipt, source: 'database', status: 'pending', method: 'atm_transfer', ticketCode: null,
      atmReport: { transferNote: 'Chuyển tiền vé NOVA', phone: '0912345678' },
    } }));
    assert.match(atm, /Chờ rạp xác nhận/);
    assert.match(atm, /Chuyển khoản ATM/);
    assert.match(atm, /Chuyển tiền vé NOVA/);
    const bankReport = renderToStaticMarkup(React.createElement(OrderDetail, { order: {
      ...receipt, source: 'database', status: 'pending', method: 'atm_transfer', ticketCode: null,
      atmReport: { bankName: 'MB Bank', cardLast4: '0024', cardholderName: 'Nguyễn Văn A', phone: '0912345678' },
    } }));
    assert.match(bankReport, /MB Bank/);
    assert.match(bankReport, /•••• 0024/);
    assert.match(bankReport, /Nguyễn Văn A/);
    assert.doesNotMatch(bankReport, /Nội dung chuyển khoản/);
    assert.match(atm, /0912345678/);
    assert.doesNotMatch(atm, /class="order-qr"|Hủy vé|SỐ TIỀN CHƯA THANH TOÁN/);
    const history = renderToStaticMarkup(React.createElement(OrderDetail, { order: {
      ...receipt, method: 'Thẻ quốc tế — mô phỏng', payments: [
        { method: 'vnpay_sandbox', status: 'pending', failure_reason: 'VNPAY Sandbox cần đối soát, không thu tiền thật.', transaction_code: 'VN123' },
        { method: 'momo_sandbox', status: 'failed', failure_reason: 'MoMo Sandbox: 1006', transaction_code: 'MM123' },
      ],
    } }));
    assert.match(history, /Thẻ quốc tế/);
    assert.match(history, /MoMo: 1006/);
    assert.doesNotMatch(history, /sandbox|thử nghiệm|mô phỏng|không (thu|chuyển|trừ) tiền/i);
    for (const status of ['pending', 'payment_failed', 'expired', 'cancelled']) {
      const unpaid = renderToStaticMarkup(React.createElement(OrderDetail, { order: { ...receipt, source: 'database', status, ticketCode: null } }));
      assert.match(unpaid, /Chưa phát hành vé/);
      assert.doesNotMatch(unpaid, /class="order-qr"/);
      assert.doesNotMatch(unpaid, /In \/|PDF/);
    }
  } finally {
    if (previousStorage === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previousStorage;
    await vite.close();
  }
});

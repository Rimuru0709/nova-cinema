import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('Main public/account/TV4 routes render without crashing; admin navigation exposes TV4 screens', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  const original = globalThis.window;
  globalThis.window = { location: { hash: '', search: '' }, sessionStorage: { getItem: () => null }, localStorage: { getItem: () => null } };
  try {
    const { default: App } = await vite.ssrLoadModule('/src/App.jsx');
    for (const hash of ['#trang-chu', '#phim', '#phim?q=Dune', '#chi-tiet/dune', '#lich-chieu', '#gioi-thieu', '#lien-he', '#chon-ghe/1', '#dang-nhap', '#dang-ky', '#tai-khoan', '#chon-combo', '#thanh-toan', '#ket-qua-vnpay/VNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '#ket-qua-momo/MMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '#xac-nhan-dat-ve', '#xac-nhan-dat-ve/NC-TEST', '#ve-cua-toi', '#admin']) {
      window.location.hash = hash;
      const html = renderToStaticMarkup(React.createElement(App));
      assert.ok(html.length > 100, `Empty render: ${hash}`);
      if (hash !== '#admin') {
        assert.equal((html.match(/<header class="site-header"/g) || []).length, 1, hash);
        assert.equal((html.match(/<footer class="site-footer"/g) || []).length, 1, hash);
        const header = html.match(/<header class="site-header".*?<\/header>/s)[0];
        assert.doesNotMatch(header, /Bắp nước|#chon-combo/);
        assert.match(header, /href="#ve-cua-toi"[^>]*>Vé của tôi<\/a>/);
      }
      if (hash === '#phim?q=Dune') assert.match(html, /value="Dune"/);
      if (/^#(chon-combo|thanh-toan|ket-qua-|xac-nhan-dat-ve|ve-cua-toi)/.test(hash)) {
        assert.doesNotMatch(html, /sandbox|thử nghiệm|mô phỏng|không (thu|chuyển|trừ) tiền/i, hash);
      }
      if (hash.startsWith('#ket-qua-momo/')) assert.match(html, /Thanh toán qua MoMo/);
      if (hash.startsWith('#ket-qua-vnpay/')) assert.match(html, /Thanh toán qua VNPAY/);
    }
    window.location.hash = '#vi-momo/NC' + 'A'.repeat(28);
    const wallet = renderToStaticMarkup(React.createElement(App));
    assert.match(wallet, /MoMo/);
    assert.match(wallet, /Đang tải đơn hàng/);
    const { default: AdminPage } = await vite.ssrLoadModule('/src/admin/AdminPage.jsx');
    for (const code of ['ad01', 'ad05', 'ad06']) {
      window.location.hash = '#admin/' + code;
      const html = renderToStaticMarkup(React.createElement(AdminPage, { user: { fullName: 'Kiểm thử' } }));
      assert.ok(html.includes(`href="#admin/${code}"`));
      assert.match(html, /aria-current="page"/);
      assert.doesNotMatch(html, /GIAO DỊCH MẪU|DEMO_TODAY/);
    }
  } finally {
    if (original === undefined) delete globalThis.window; else globalThis.window = original;
    await vite.close();
  }
});

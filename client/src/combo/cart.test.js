import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOKING_KEY, CART_KEY, DRAFT_KEY, cleanCart, cartLines, normalizeProducts, bookingContext,
  readCart, writeCart, readSession, writeSession, startHold, clearHold, clearPreviewCart } from './cart.js';

function mockSession(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const values = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous);
    else delete globalThis.sessionStorage;
  });
}

test('A new hold starts empty even if the previous payment did not return to the site', t => {
  mockSession(t);
  startHold({ holdId: 10 });
  writeCart(10, { 4: 1 });
  writeSession(DRAFT_KEY, { booking: { holdId: 10 } });
  assert.deepEqual(readCart('10'), { 4: 1 });
  assert.deepEqual(readCart(11), {});
  assert.deepEqual(readCart(null), {});
  assert.equal(startHold({ holdId: 11 }), true);
  assert.deepEqual(readCart(11), {});
  assert.equal(readSession(DRAFT_KEY, null), null);
  writeCart(11, { 5: 2 });
  clearHold(10);
  assert.deepEqual(readCart(11), { 5: 2 });
  assert.equal(readSession(BOOKING_KEY, null).holdId, 11);
  writeSession(DRAFT_KEY, { booking: { holdId: 11 } });
  clearHold('11');
  for (const key of [CART_KEY, DRAFT_KEY, BOOKING_KEY]) assert.equal(sessionStorage.getItem(key), null);
});

test('Unscoped legacy choices and preview drinks cannot enter a real order', t => {
  mockSession(t);
  writeSession(CART_KEY, { 4: 1 });
  assert.deepEqual(readCart(12), {});
  writeCart(undefined, { 4: 1 });
  assert.deepEqual(readCart(null), { 4: 1 });
  assert.deepEqual(readCart(12), {});
  clearPreviewCart();
  assert.deepEqual(readCart(undefined), {});
  startHold({ holdId: 12 });
  writeCart(12, { 5: 1 });
  clearPreviewCart();
  assert.deepEqual(readCart(12), { 5: 1 });
});

test('Stored quantities cannot be negative, fractional or above the limit', () => {
  assert.deepEqual(cleanCart({ 1: 3, 2: -1, 3: 1.5, 4: '2', 5: 100, bad: 4 }), { 1: 3, 5: 10 });
  assert.deepEqual(cleanCart([]), {});
});
test('Totals use current API prices and exclude removed products', () => {
  const products = normalizeProducts([{ id: 1, name: 'Combo', category: 'combo', price: '110000' }, { id: 2, name: 'Nước', category: 'drink', price: 35000 }]);
  const lines = cartLines(products, { 1: 2, 2: 1, 999: 10 });
  assert.equal(lines.reduce((sum, item) => sum + item.subtotal, 0), 255000);
  assert.equal(lines.length, 2);
  assert.deepEqual(cartLines(products, {}), []);
});
test('Reject malformed API prices and duplicate product IDs', () => {
  const product = { id: 1, name: 'Bắp', category: 'popcorn', price: 45000 };
  for (const price of [-1, null, 'bad']) assert.throws(() => normalizeProducts([{ ...product, price }]));
  assert.throws(() => normalizeProducts([product, product]));
});
test('A hold needs seats, a ticket subtotal, and an explicit timezone', () => {
  const hold = { holdId: 1, showtimeId: 2, seats: ['F07'], ticketSubtotal: 150000, expiresAt: '2026-11-19T18:03:00+07:00' };
  assert.equal(bookingContext(hold), hold);
  assert.equal(bookingContext({ ...hold, expiresAt: '2026-11-19T18:03:00' }), null);
  assert.equal(bookingContext({ ...hold, seats: [] }), null);
  assert.equal(bookingContext({ ...hold, seats: [''] }), null);
  assert.equal(bookingContext({ ...hold, ticketSubtotal: -1 }), null);
  assert.equal(bookingContext(null), null);
});

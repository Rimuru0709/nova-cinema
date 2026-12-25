import { useEffect, useState } from 'react';
import { ArrowLeft, Clock3, Copy, CreditCard, Info, Landmark, LockKeyhole, ShieldCheck, Ticket } from 'lucide-react';
import { clearHold } from '../combo/cart.js';
import { dateTime, isManualTransfer, money } from '../tickets/orderFormat.js';
import { bookingApi } from './bookingApi.js';
import { remainingSeconds } from './checkout.js';
import cardImage from './napas-card.png';
import banksImage from './atm-banks.png';
import './atm.css';

function showTicket(code, holdId) {
  clearHold(holdId);
  window.location.replace('#chi-tiet-ve/' + encodeURIComponent(code));
}

function Invoice({ order, seconds }) {
  const b = order.booking;
  const pad = n => String(n).padStart(2, '0');
  const [copyText, setCopyText] = useState('');
  async function copyCode() {
    try { await navigator.clipboard.writeText(order.orderCode); setCopyText('Đã sao chép mã đơn'); }
    catch { setCopyText('Chọn mã đơn để sao chép thủ công.'); }
  }
  return <aside className="atm-info">
    <section className="atm-box">
      <h2>Thông tin đơn hàng</h2>
      <dl>
        <div><dt>Nhà cung cấp</dt><dd className="atm-merchant"><img src="/nova-icon.png" alt="" />NOVA Cinema</dd></div>
        {order.orderCode && <div><dt className="atm-reference">Mã đơn hàng
          <button type="button" onClick={copyCode} aria-label="Sao chép mã đơn"><Copy size={15} /></button></dt>
          <dd><code>{order.orderCode}</code></dd>
          {copyText && <dd role="status">{copyText}</dd>}</div>}
        <div><dt>Mô tả</dt><dd>{b.movieTitle}</dd><dd className="atm-muted">{b.cinemaName} · {b.roomName}</dd>
          <dd className="atm-muted">{dateTime(b.startsAt)}</dd>
          {order.items.map(i => <dd key={i.productId ?? i.id} className="atm-muted">{i.quantity} × {i.name}</dd>)}</div>
        <div><dt>Số tiền</dt><dd className="atm-total">{money(order.total)}</dd></div>
      </dl>
    </section>
    {seconds > 0 && <div className="atm-time">Thời gian giữ ghế còn lại
      <div role="timer"><span><b>{pad(Math.floor(seconds / 60))}</b>Phút</span><span><b>{pad(seconds % 60)}</b>Giây</span></div>
    </div>}
  </aside>;
}

export default function AtmPaymentPage({ orderCode, draft, onBack }) {
  const [savedOrder, setOrder] = useState(null);
  const order = draft ?? savedOrder;
  const [unsupported, setUnsupported] = useState(false);
  const [error, setError] = useState('');
  const [auth, setAuth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bankName, setBankName] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [cardholderName, setCardholderName] = useState('');
  const [phone, setPhone] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    window.scrollTo(0, 0);
    const controller = new AbortController();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    async function load() {
      try {
        if (!/^NC[A-Z0-9]{28}$/.test(orderCode)) throw new Error('Mã đơn không hợp lệ.');
        const data = await bookingApi('/' + orderCode, null, controller.signal);
        if (controller.signal.aborted) return;
        if (data.status === 'paid' || isManualTransfer(data.method)) {
          showTicket(orderCode, data.booking.holdId);
          return;
        }
        if (data.payments?.some(p => ['vnpay_sandbox', 'momo_sandbox'].includes(p.method))) {
          throw new Error('Đơn đã được gửi đến cổng thanh toán khác. Vui lòng kiểm tra trong Vé của tôi.');
        }
        setOrder(data);
      } catch (e) {
        if (!controller.signal.aborted) { setAuth(e.status === 401); setError(e.message); }
      }
    }
    if (orderCode) load();
    return () => { controller.abort(); clearInterval(timer); };
  }, [orderCode, retry]);

  const seconds = remainingSeconds(order?.booking.expiresAt, now);
  const active = seconds > 0 && (draft != null || ['pending', 'payment_failed'].includes(order?.status));
  async function report(event) {
    event.preventDefault();
    if (busy || !active || !remainingSeconds(order.booking.expiresAt)) return;
    const fields = event.currentTarget.elements;
    const contact = fields.phone.value.replace(/[\s.-]/g, '');
    fields.bankName.setCustomValidity(/\p{L}/u.test(bankName) && bankName.replace(/\D/g, '').length <= 6 ? '' : 'Vui lòng nhập tên ngân hàng.');
    fields.cardLast4.setCustomValidity(/^\d{4}$/.test(cardLast4) ? '' : 'Chỉ nhập 4 số cuối trên thẻ.');
    fields.cardholderName.setCustomValidity(/\p{L}/u.test(cardholderName) && !/\d/.test(cardholderName) ? '' : 'Vui lòng nhập tên chủ thẻ.');
    fields.phone.setCustomValidity(/^(?:0|\+84)\d{9}$/.test(contact) ? '' : 'Nhập số điện thoại gồm 10 chữ số hoặc bắt đầu bằng +84.');
    if (!event.currentTarget.reportValidity()) return;
    if (draft) {
      setUnsupported(true);
      setBankName('');
      setCardLast4('');
      setCardholderName('');
      setPhone('');
      return;
    }
    setBusy(true);
    try {
      await bookingApi('/' + orderCode + '/report-atm', {
        expectedTotal: order.total, bankName: bankName.trim(), cardLast4,
        cardholderName: cardholderName.trim(), phone: contact,
      });
      showTicket(orderCode, order.booking.holdId);
    } catch (e) {
      setAuth(e.status === 401);
      setError(e.message);
      setBusy(false);
    }
  }
  return <div className="atm-page">
    <header><div className="atm-shell"><a href="#trang-chu"><img src="/nova-icon.png" alt="" />NOVA Cinema</a><span>Thanh toán ATM</span>
      <a href="#ve-cua-toi"><Ticket size={17} /> Vé của tôi</a></div></header>
    <main className="atm-shell">
      <p className="atm-notice"><Info size={16} />{draft
        ? 'Chỉ dùng thông tin mẫu. Vui lòng không nhập thông tin thẻ thật hoặc chuyển tiền.'
        : 'Chỉ báo đã thanh toán sau khi ứng dụng ngân hàng xác nhận chuyển khoản thành công.'}</p>
      <div className="atm-layout">
        {order && !auth && <Invoice order={order} seconds={active ? seconds : 0} />}
        <section className="atm-main atm-box">
          {error ? <div className="atm-state" role="alert"><Info /><h1>Chưa thể xác nhận</h1><p>{error}</p>
            {auth ? <a href={'#dang-nhap/atm/' + orderCode}>Đăng nhập lại</a>
              : <button className="atm-submit" onClick={() => { setError(''); setOrder(null); setRetry(n => n + 1); }}>Kiểm tra lại đơn</button>}
          </div> : !order ? <p role="status">Đang tải thông tin đơn hàng…</p>
            : !active && !busy ? <div className="atm-state" role="status"><Clock3 />
              <h1>{order.status === 'cancelled' ? 'Đơn đã hủy' : 'Đã hết thời gian giữ ghế'}</h1>
              {draft ? <a href="#dat-ve">Chọn lại suất và ghế</a> : <>
                <p>Nếu bạn đã chuyển khoản, hãy gửi mã đơn cho rạp để kiểm tra. Vui lòng không chuyển lại.</p><a href="#lien-he">Liên hệ rạp</a>
              </>}
            </div> : unsupported ? <div className="atm-state" role="alert">
              <Info size={36} color="var(--rose)" />
              <h1>Giao dịch không thành công</h1>
              <p>Phương thức thanh toán ATM hiện chưa được hỗ trợ. Vui lòng chọn MoMo hoặc VNPAY.</p>
              <button type="button" className="atm-submit" onClick={onBack}>Chọn phương thức khác</button>
            </div> : <>
              <h1><CreditCard size={25} /> Xác nhận thanh toán ATM</h1>
              <img className="atm-card" src={cardImage} alt="Thẻ ATM NAPAS minh họa" width="357" height="238" />
              <form className="atm-form" autoComplete="off" onSubmit={report}>
                <div className="atm-details">
                  <label><span>Tên ngân hàng</span>
                    <input name="bankName" required maxLength={100} disabled={busy} autoComplete="off"
                      placeholder="Nhập tên ngân hàng" value={bankName}
                      onChange={e => { e.target.setCustomValidity(''); setBankName(e.target.value); }} />
                  </label>
                  <label><span>Số thẻ (4 số cuối)</span>
                    <input name="cardLast4" required inputMode="numeric" pattern="[0-9]{4}" maxLength={4}
                      disabled={busy} autoComplete="off" placeholder="Nhập 4 số cuối" value={cardLast4}
                      onPaste={e => {
                        if (!/^\d{4}$/.test(e.clipboardData.getData('text'))) {
                          e.preventDefault();
                          e.currentTarget.setCustomValidity('Chỉ dán 4 số cuối trên thẻ.');
                          e.currentTarget.reportValidity();
                        }
                      }}
                      onChange={e => { e.target.setCustomValidity(''); setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4)); }} />
                  </label>
                  <label><span>Tên chủ thẻ</span>
                    <input name="cardholderName" required maxLength={100} disabled={busy} autoComplete="off"
                      placeholder="Nhập tên trên thẻ" value={cardholderName}
                      onChange={e => { e.target.setCustomValidity(''); setCardholderName(e.target.value); }} />
                  </label>
                  <label><span>Số điện thoại</span>
                    <input name="phone" type="tel" required autoComplete={draft ? 'off' : 'tel'} maxLength={20} disabled={busy}
                      placeholder="Nhập số điện thoại" value={phone ?? order.contact?.phone ?? ''}
                      onChange={e => { e.target.setCustomValidity(''); setPhone(e.target.value); }} />
                  </label>
                </div>
                <button type="submit" className="atm-submit" disabled={busy}><LockKeyhole size={16} />{draft ? 'Thanh toán' : busy ? 'Đang gửi…' : 'Gửi yêu cầu đối soát'}</button>
              </form>
              {!draft && <p className="atm-muted">Rạp cần xác nhận trước khi hết giờ giữ ghế. Theo dõi trạng thái trong <b>Vé của tôi</b>.</p>}
            </>}
        </section>
        {draft && active && !unsupported && <button className="atm-back" type="button" onClick={onBack}><ArrowLeft size={15} />Chọn phương thức khác</button>}
        {!draft && !busy && <a className="atm-back" href={active ? '#thanh-toan' : '#ve-cua-toi'}><ArrowLeft size={15} />{active ? 'Quay về thanh toán' : 'Về Vé của tôi'}</a>}
        <div className="atm-support">
          {active && !error && !draft && <div className="atm-banks">
            <img src={banksImage} width="938" height="273" alt="Ngân hàng chấp nhận thanh toán: VietcomBank, VIB Bank, MBBank, VietinBank, TPBank, HDBank, Navibank, Maritime Bank, GPBank, VietABank, OceanBank, BacA Bank, ABBank, BIDV, SHB và BaoVietBank" />
          </div>}
          <div className="atm-help"><ShieldCheck size={20} /><div><strong>Thanh toán an toàn</strong>
            <p>Không cung cấp toàn bộ số thẻ, mã bảo mật, PIN hay OTP.</p></div></div>
        </div>
      </div>
    </main>
    <footer><div className="atm-shell"><span>© NOVA Cinema</span><a href="#lien-he"><Landmark size={15} /> Hỗ trợ thanh toán</a></div></footer>
  </div>;
}

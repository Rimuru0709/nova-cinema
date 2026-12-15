import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ArrowLeft, CheckCircle2, Clock3, Mail, QrCode, Ticket, Wallet } from 'lucide-react';
import { clearHold } from '../combo/cart.js';
import { dateTime, money } from '../tickets/orderFormat.js';
import { bookingApi } from './bookingApi.js';
import { momoApi } from './momoApi.js';
import { remainingSeconds } from './checkout.js';
import './momo-demo.css';

const pad = n => String(n).padStart(2, '0');
const pending = order => ['pending', 'payment_failed'].includes(order?.status);

function Mark() {
  return <span className="md-mark" aria-hidden="true">mo<br />mo</span>;
}

function Invoice({ order, seconds, active, busy, onCancel }) {
  const b = order.booking;
  return <aside>
    <section className="md-invoice">
      <h2>Thông tin đơn hàng</h2>
      <dl>
        <div><dt>Nhà cung cấp</dt><dd className="md-cinema"><img src="/nova-icon.png" alt="" />NOVA Cinema</dd></div>
        <div><dt>Mã đơn hàng</dt><dd className="md-code">{order.orderCode}</dd></div>
        <div><dt>Mô tả</dt><dd>{b.movieTitle}</dd>
          <dd className="md-show">{b.cinemaName} · {b.roomName}<br />{dateTime(b.startsAt)} · Ghế {b.seats.join(', ')}</dd>
          {order.items.map(i => <dd className="md-show" key={i.productId}>{i.quantity} × {i.name}</dd>)}
        </div>
        <div><dt>Số tiền</dt><dd className="md-price">{money(order.total)}</dd></div>
      </dl>
    </section>
    {active && <>
      <div className="md-timer">Đơn hàng sẽ hết hạn sau
        <div role="timer"><span><b>{pad(Math.floor(seconds / 60))}</b>Phút</span><span><b>{pad(seconds % 60)}</b>Giây</span></div>
      </div>
      {!busy && <div className="md-links"><a href="#thanh-toan"><ArrowLeft size={15} /> Quay về</a>
        <button type="button" onClick={onCancel}>Hủy đơn và trả ghế</button></div>}
    </>}
  </aside>;
}

function Scan({ code, payload, total, busy, onReport }) {
  const [qr, setQr] = useState('');
  const path = '#vi-momo/' + code + '/xac-nhan';
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  useEffect(() => {
    let disposed = false;
    const target = new URL(window.location.pathname, window.location.origin);
    target.hash = path;
    QRCode.toDataURL(payload || target.href, { errorCorrectionLevel: 'H', margin: 4, scale: 10 })
      .then(image => { if (!disposed) setQr(image); })
      .catch(() => { if (!disposed) setQr(null); });
    return () => { disposed = true; };
  }, [path, payload]);
  return <>
    <div className="md-ribbon"><Ticket size={17} /> Vé xem phim NOVA Cinema</div>
    <h1 className="md-scan-title">Quét mã thanh toán <Mark /></h1>
    <div className="md-frame">
      {qr ? <><img src={qr} alt={payload ? 'Mã QR chuyển tiền đến ví MoMo cá nhân' : 'Mã QR mở ví mẫu của NOVA Cinema'} /><Mark /></>
        : <span role="status">{qr === null ? 'Không tạo được mã QR' : 'Đang tạo mã QR…'}</span>}
    </div>
    {payload ? <>
      <strong className="md-amount">{money(total)}</strong>
      <p className="md-transfer">Kiểm tra người nhận và nhập đúng số tiền trên.<br />Ghi mã đơn vào lời nhắn</p>
      <strong className="md-reference">{code}</strong>
      <button className="md-cta" disabled={busy || !qr} onClick={onReport}>{busy ? 'Đang gửi…' : 'Đã thanh toán bằng QR'}</button>
      <p className="md-transfer">Chỉ bấm sau khi chuyển tiền. Rạp cần xác nhận trước khi hết giờ giữ ghế.</p>
    </> : <>
    <p className="md-instruction"><QrCode size={21} />{local
      ? 'Bấm nút bên dưới để xác nhận trên máy tính.'
      : 'Quét bằng camera điện thoại và đăng nhập cùng tài khoản NOVA để xác nhận.'}</p>
    <a className="md-cta" href={path}>Xác nhận trên thiết bị này</a>
    <details><summary>Hướng dẫn thanh toán</summary>
      <p>Mã này mở ví mẫu của NOVA. {local ? 'Khi dùng localhost, mã chỉ mở được trên máy đang chạy web.' : 'Mở liên kết trong trình duyệt điện thoại.'} Kiểm tra đơn và bấm xác nhận trước khi hết giờ. Trang này sẽ tự cập nhật khi có vé.</p>
    </details>
    </>}
  </>;
}

export default function MomoDemoPage({ orderCode, confirming }) {
  const [order, setOrder] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [mode, setMode] = useState('');
  const [payload, setPayload] = useState('');
  const [error, setError] = useState('');
  const [auth, setAuth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    window.scrollTo(0, 0);
    const controller = new AbortController();
    const { signal } = controller;
    let poll, config, qrTotal;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    async function load(refresh = false) {
      try {
        if (!/^NC[A-Z0-9]{28}$/.test(orderCode)) throw new Error('Mã đơn không hợp lệ.');
        const data = await bookingApi('/' + orderCode, null, signal);
        if (signal.aborted) return;
        setOrder(data);
        if (data.method === 'atm_transfer') {
          clearHold(data.booking.holdId);
          window.location.replace('#chi-tiet-ve/' + orderCode);
          return;
        }
        if (data.status === 'paid') {
          clearHold(data.booking.holdId);
          window.location.replace('#xac-nhan-dat-ve/' + orderCode);
          return;
        }
        if (!pending(data) || !remainingSeconds(data.booking.expiresAt)) return;
        if (data.method === 'momo_qr') {
          clearHold(data.booking.holdId);
          setMode('manual');
          poll = setTimeout(() => load(true), 4000);
          return;
        }
        config ??= await momoApi('/config', null, signal);
        if (signal.aborted) return;
        if (!['manual', 'demo'].includes(config.environment)) throw new Error('Vui lòng quay lại bước thanh toán để chọn phương thức.');
        setMode(config.environment);
        if (config.environment === 'manual') {
          if (qrTotal === undefined) {
            const transfer = await momoApi('/qr/' + orderCode, null, signal);
            if (signal.aborted) return;
            if (!transfer.payload || transfer.total !== data.total) throw new Error('Vui lòng kiểm tra lại mã QR và số tiền của đơn.');
            qrTotal = transfer.total;
            setPayload(transfer.payload);
          } else if (qrTotal !== data.total) {
            throw new Error('Tổng tiền đã thay đổi. Nếu đã chuyển tiền, vui lòng liên hệ rạp và không chuyển lại.');
          }
          // Hide the QR if another tab reports the transfer or cancels the hold.
          poll = setTimeout(() => load(true), 4000);
        } else if (confirming) {
          const session = await momoApi('/demo/login', { bookingCode: orderCode, username: 'demo', password: 'Demo@123' }, signal);
          if (signal.aborted) return;
          if (session.total !== data.total) throw new Error('Tổng tiền đã thay đổi. Hãy tải lại đơn.');
          setWallet(session);
        } else {
          poll = setTimeout(() => load(true), 4000);
        }
      } catch (e) {
        if (signal.aborted) return;
        if (refresh && (!e.status || e.status >= 500)) {
          poll = setTimeout(() => load(true), 5000);
          return;
        }
        setAuth(e.status === 401);
        setError(e.message);
      }
    }
    load();
    return () => { controller.abort(); clearInterval(timer); clearTimeout(poll); };
  }, [orderCode, confirming, retry]);

  const seconds = remainingSeconds(order?.booking.expiresAt, now);
  const active = seconds > 0 && pending(order) && !auth;
  const reported = order?.method === 'momo_qr';
  const manual = mode === 'manual' || reported;
  const insufficient = wallet && wallet.balance < order.total;

  async function act(cancel) {
    if (!active || busy || reported || (!cancel && !(manual ? payload : wallet))) return;
    setBusy(true);
    setError('');
    try {
      if (cancel) {
        await bookingApi('/release-hold', { holdId: order.booking.holdId });
        clearHold(order.booking.holdId);
        setOrder({ ...order, status: 'cancelled' });
        return;
      }
      if (manual) {
        await momoApi('/qr/' + orderCode + '/report', { expectedTotal: order.total });
        clearHold(order.booking.holdId);
        setPayload('');
        setOrder({ ...order, method: 'momo_qr', status: 'pending' });
        setRetry(n => n + 1);
        return;
      }
      const result = await bookingApi('/' + order.id + '/pay', {
        method: 'momo_demo', outcome: 'success', expectedTotal: order.total,
        requestId: wallet.requestId, token: wallet.token,
      });
      if (result.status !== 'paid' || result.bookingCode !== orderCode) throw new Error('Chưa xác nhận được đơn. Hãy kiểm tra Vé của tôi.');
      clearHold(order.booking.holdId);
      window.location.replace('#xac-nhan-dat-ve/' + orderCode);
    } catch (e) {
      setAuth(e.status === 401);
      setError(e.message);
    } finally { setBusy(false); }
  }

  const paid = order?.status === 'paid';
  return <div className="momo-demo-page">
    <header className="md-header"><div><Mark /><span>NOVA Cinema · MoMo</span>
      {manual ? <strong>Chuyển tiền thật · Ví cá nhân</strong> : mode === 'demo' && <strong>Ví mẫu</strong>}</div></header>
    <main className="momo-demo">
      {order && !auth && <Invoice order={order} seconds={seconds} active={active} busy={busy || reported} onCancel={() => act(true)} />}
      <section className="md-panel">
        {error ? <div className="md-dialog" role="alert">
          <h1>{auth ? 'Đăng nhập NOVA Cinema' : 'Chưa thể tiếp tục'}</h1>
          <p>{auth ? 'Dùng tài khoản NOVA đã đặt vé để mở đơn này.' : error}</p>
          {auth ? <a className="md-cta" href={'#dang-nhap/momo/' + orderCode}>Đăng nhập</a>
            : <button className="md-cta" onClick={() => { setError(''); setWallet(null); setPayload(''); setRetry(r => r + 1); }}>Kiểm tra lại</button>}
          <a href="#ve-cua-toi">Vé của tôi</a>
        </div> : !order ? <p role="status">Đang tải đơn hàng…</p>
          : !active ? <div className="md-dialog" role="status">
            {paid ? <CheckCircle2 size={40} /> : <Clock3 size={40} />}
            <h1>{paid ? 'Thanh toán thành công' : order.status === 'cancelled' ? 'Đã hủy đặt vé' : 'Đã hết thời gian giữ ghế'}</h1>
            {paid ? <a className="md-cta" href={'#xac-nhan-dat-ve/' + orderCode}>Xem vé và mã QR</a>
              : manual || (!mode && order.status === 'expired') ? <><p>Nếu đã chuyển tiền, hãy gửi mã đơn cho rạp để đối soát. Không chuyển lại.</p><a href="#lien-he" className="md-cta">Liên hệ rạp</a></>
              : <a className="md-cta" href="#lich-chieu">Chọn lại suất chiếu</a>}
          </div> : reported ? <div className="md-dialog" role="status">
            <Clock3 size={40} /><h1>Đang chờ rạp xác nhận</h1>
            <p>Đã gửi yêu cầu kiểm tra giao dịch {money(order.total)}. Vui lòng không chuyển lại.</p>
            <p>Trang sẽ tự mở vé khi rạp xác nhận. Nếu sắp hết giờ, hãy liên hệ rạp kèm mã đơn.</p>
            <a className="md-cta" href="#ve-cua-toi">Vé của tôi</a>
          </div> : !mode || (manual && !payload) ? <p role="status">Đang tải mã QR…</p>
          : manual ? <Scan code={orderCode} payload={payload} total={order.total} busy={busy} onReport={() => act(false)} />
          : !confirming ? <Scan code={orderCode} /> :
            <div className="md-dialog">
              <Wallet size={36} />
              <h1>Xác nhận thanh toán</h1>
              <strong>{money(order.total)}</strong>
              {wallet ? <>
                {insufficient && <p>Ví mẫu không đủ tiền. Hãy chọn phương thức khác.</p>}
                <button className="md-cta" disabled={busy || insufficient} onClick={() => act(false)}>{busy ? 'Đang xử lý…' : 'Đã thanh toán bằng QR'}</button>
              </> : <p role="status">Đang mở ví mẫu…</p>}
              {!busy && <a href={'#vi-momo/' + orderCode}>Quay lại mã QR</a>}
            </div>}
      </section>
    </main>
    <footer className="md-footer"><div><span>© NOVA Cinema {manual ? '· Xác nhận thủ công' : mode === 'demo' && '· Ví mẫu'}</span>
      <a href="#lien-he"><Mail size={16} /> Hỗ trợ khách hàng</a></div></footer>
  </div>;
}

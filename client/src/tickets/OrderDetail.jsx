import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ticket,
  Copy,
  CheckCircle2
} from 'lucide-react';
import { SiteHeader, SiteFooter } from "../components/SiteLayout.jsx";
import { bookingApi } from '../checkout/bookingApi.js';
import { ticketQrPayload } from './tickets.js';
import { dateTime, isManualTransfer, paymentLabel, paymentReason, money, statusNames } from './orderFormat.js';
import './orders.css';

export function OrderStatus({ status, method }) {
  const pendingReview = status === 'pending' && isManualTransfer(method);
  return <span className={`order-status ${status}`}>{pendingReview ? 'Chờ rạp xác nhận' : statusNames[status] || status}</span>;
}

export function CustomerFrame({ children }) {
  return <div className="tv4-page"><SiteHeader activeNav="tickets" /><main className="tv4-main">{children}</main><SiteFooter /></div>;
}

function TicketMail({ order, onQueued }) {
  const { status, recipient } = order.emailDelivery || {};
  const email = order.contact?.email;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = status === 'queued' || status === 'sending';
  async function send() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const delivery = await bookingApi('/' + encodeURIComponent(order.orderCode) + '/resend-ticket', {});
      onQueued(delivery);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  if (/^admin@nova\.vn$/i.test(email)) {
    return <p className="tv4-muted">Email quản trị này không nhận được thư. Vé QR vẫn được lưu trong tài khoản đặt vé.</p>;
  }
  return <div className="ticket-mail">
    <p className="tv4-muted" role="status">
      {status === 'sent' ? `Đã gửi thư tới ${recipient}. Nếu chưa thấy vé, hãy kiểm tra thư rác.`
        : pending ? `Đang chờ gửi vé đến ${recipient}.`
        : status === 'disabled' ? 'Dịch vụ gửi email chưa được bật. Bạn vẫn có thể xem vé tại đây.'
        : status === 'failed' ? 'Gửi email chưa thành công. Vui lòng kiểm tra địa chỉ nhận vé.'
        : 'Vé đã lưu trong tài khoản. Chưa gửi qua email.'}
    </p>
    {error && <p className="tv4-error" role="alert">{error}</p>}
    {onQueued && !pending && status !== 'disabled' && <>
      {recipient !== email && <p>Email tài khoản đặt vé <strong>{email}</strong></p>}
      <button type="button" className="tv4-secondary" disabled={busy} onClick={send}>
        {busy ? 'Đang gửi…' : recipient ? 'Gửi lại vé qua email' : 'Gửi vé qua email'}
      </button>
    </>}
  </div>;
}

export default function OrderDetail({ order, showPayments = true, onCancel, onEmailQueued }) {
  const [qr, setQr] = useState(''), [qrError, setQrError] = useState(''), [notice, setNotice] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false), [cancelling, setCancelling] = useState(false), [cancelError, setCancelError] = useState('');
  const paid = order.status === 'paid' || order.status === 'simulated-success';
  const demo = order.source !== 'database';
  const refunded = order.status === 'cancelled' && order.payments?.some(p => p.method === 'refund_mock');
  const manual = isManualTransfer(order.method);
  const [now, setNow] = useState(Date.now);
  const startsAt = Date.parse(order.booking?.startsAt);
  const canCancel = Boolean(!manual && onCancel && !demo && order.status === 'paid' && startsAt > now);
  useEffect(() => {
    if (!canCancel) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(startsAt - Date.now(), 2_147_483_647));
    return () => clearTimeout(timer);
  }, [canCancel, startsAt, now]);
  const needsReview = order.payments?.some(p => ['vnpay_sandbox', 'momo_sandbox'].includes(p.method) && p.status === 'pending' && p.failure_reason);
  useEffect(() => {
    let active = true;
    if (paid) {
      Promise.resolve().then(() => QRCode.toDataURL(ticketQrPayload(order), { width: 256, margin: 4, color: { dark: '#00142aff', light: '#ffffffff' } }))
        .then(url => { if (active) { setQr(url); setQrError(''); } })
        .catch(() => { if (active) { setQr(''); setQrError('Chưa tạo được QR. Hãy tải lại trang.'); } });
    }
    return () => { active = false; };
  }, [order, paid]);
  const b = order.booking;
  async function copy() {
    try { await navigator.clipboard.writeText(order.orderCode); setNotice('Đã sao chép mã đơn.'); }
    catch { setNotice('Bạn có thể chọn và sao chép mã đơn bên dưới.'); }
  }
  async function handleCancel() {
    if (cancelling) return;
    setCancelling(true);
    setCancelError('');
    try {
      const updated = await bookingApi('/' + encodeURIComponent(order.orderCode) + '/cancel', { method: 'POST' });
      setConfirmCancel(false);
      onCancel(updated);
    } catch (error) {
      setCancelError(error.message || 'Chưa hủy được vé. Vui lòng thử lại.');
    } finally {
      setCancelling(false);
    }
  }
  return <section className="order-detail" aria-label="Chi tiết đơn và vé">
    <div className="order-ticket">
      {needsReview && <p className="tv4-error" role="status">Cổng thanh toán đã xác nhận giao dịch. Rạp cần kiểm tra trước khi phát vé. Vui lòng không thanh toán lại.</p>}
      <div className="order-top"><span><Ticket size={17} /> NOVA CINEMA • E-TICKET</span><OrderStatus status={order.status} method={order.method} /></div>
      <div className="order-movie">{b.poster && <img src={b.poster} alt={`Poster ${b.movieTitle}`} onError={e => { e.currentTarget.style.display = 'none'; }} />}<div><p className="tv4-eyebrow">{b.ageRating} · {b.format}</p><h2>{b.movieTitle}</h2><p>Khách đặt vé: <strong>{order.contact.name}</strong></p></div></div>
      <dl className="order-facts"><div><dt>Cụm rạp</dt><dd>{b.cinemaName}</dd></div><div><dt>Phòng chiếu</dt><dd>{b.roomName}</dd></div><div><dt>Suất chiếu</dt><dd>{dateTime(b.startsAt)}</dd></div><div><dt>Ghế đã chọn</dt><dd className="order-gold">{b.seats.join(', ')}</dd></div></dl>
      <h3>Bắp nước đi kèm</h3>{order.items.length ? order.items.map(i => <div className="order-line" key={i.productId}><span>{i.quantity} × {i.name}<small>{money(i.unitPrice)} / phần</small></span><strong>{money(i.subtotal)}</strong></div>) : <p className="tv4-muted">Không kèm bắp nước.</p>}
      <h3>Chi tiết thanh toán</h3>
      {order.atmReport && <dl className="order-meta">
        {order.atmReport.bankName && <div><dt>Tên ngân hàng</dt><dd>{order.atmReport.bankName}</dd></div>}
        {order.atmReport.cardLast4 && <div><dt>Số thẻ</dt><dd>•••• {order.atmReport.cardLast4}</dd></div>}
        {order.atmReport.cardholderName && <div><dt>Tên chủ thẻ</dt><dd>{order.atmReport.cardholderName}</dd></div>}
        {order.atmReport.transferNote && <div><dt>Nội dung chuyển khoản</dt><dd>{order.atmReport.transferNote}</dd></div>}
        <div><dt>Số điện thoại liên hệ</dt><dd>{order.atmReport.phone}</dd></div>
      </dl>}
      {order.seatLines?.map(s => <div className="order-line" key={s.label}><span>Vé ghế {s.label}</span><span>{money(s.unitPrice)}</span></div>)}
      <div className="order-line"><span>Tiền vé ({b.seats.length} ghế)</span><strong>{money(b.ticketSubtotal)}</strong></div>
      <div className="order-line"><span>Tiền bắp nước</span><strong>{money(order.productSubtotal)}</strong></div>
      <div className="order-total"><span>{paid ? 'TỔNG TIỀN ĐƠN' : refunded ? 'ĐÃ HỦY ĐƠN MẪU' : needsReview || manual ? 'SỐ TIỀN CẦN ĐỐI SOÁT' : 'SỐ TIỀN CHƯA THANH TOÁN'}</span><strong>{money(order.total)}</strong></div>
      <dl className="order-meta"><div><dt>Phương thức</dt><dd>{paymentLabel(order.method)}</dd></div><div><dt>Ngày tạo đơn</dt><dd>{dateTime(order.createdAt || order.confirmedAt)}</dd></div><div><dt>Thanh toán thành công</dt><dd>{dateTime(order.paidAt || (demo && order.confirmedAt))}</dd></div><div><dt>Email người nhận</dt><dd>{order.contact.email}</dd></div></dl>
      {showPayments && order.payments?.length > 0 && <details className="order-attempts"><summary>Lịch sử thanh toán ({order.payments.length} lần)</summary>{order.payments.map(p => <div key={p.transaction_code}><strong>{p.method === 'refund_mock' ? 'Đã hủy đơn mẫu' : p.status === 'succeeded' ? 'Thành công' : p.status === 'failed' ? 'Thất bại' : 'Đang chờ'} · {money(p.amount)}</strong><p>{paymentLabel(p.method)} · {dateTime(p.created_at)}</p><small>{p.transaction_code}</small>{p.failure_reason && <p role="status">{paymentReason(p)}</p>}</div>)}</details>}
    </div>
    <aside className="order-stub"><p className="tv4-eyebrow">THÔNG TIN ĐƠN ĐẶT VÉ</p><strong className="order-code">{order.orderCode}</strong><button className="tv4-text-button" onClick={copy}><Copy size={15} /> Sao chép mã đơn</button><p role="status">{notice}</p>
      {paid ? <>{qr ? <img className="order-qr" src={qr} alt="Mã QR vé điện tử" /> : <p role="status">{qrError || 'Đang tạo mã QR…'}</p>}<strong className="order-code">{order.ticketCode}</strong><p><CheckCircle2 size={16} /> {demo ? 'QR minh họa, không có giá trị vào rạp.' : 'Mã QR nhận diện vé đã lưu. Chức năng quét soát vé tại rạp chưa triển khai.'}</p></> : <div className="order-no-qr"><Ticket size={42} /><h3>{refunded ? 'Vé đã hủy' : 'Chưa phát hành vé'}</h3><p>{manual ? (order.status === 'pending' ? `Rạp đang kiểm tra giao dịch ${paymentLabel(order.method)}. Vui lòng không chuyển lại.` : 'Nếu đã chuyển tiền, hãy liên hệ rạp với mã đơn để đối soát.') : refunded ? 'Đã trả ghế và ghi nhận hủy đơn mẫu.' : 'Chỉ đơn thanh toán thành công mới có mã QR.'}</p>{['pending', 'payment_failed'].includes(order.status) && <p>Ghế được giữ đến {dateTime(b.expiresAt)}.</p>}</div>}
      {canCancel && <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
        {!confirmCancel ? <button type="button" className="tv4-secondary" onClick={() => { setConfirmCancel(true); setCancelError(''); }}>Hủy vé & hoàn tiền</button> : <>
          <p className="tv4-muted">Xác nhận hủy vé? Ghế sẽ được mở lại và giao dịch mẫu sẽ được hủy.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="tv4-button" disabled={cancelling} onClick={handleCancel}>{cancelling ? 'Đang hủy vé…' : 'Xác nhận hủy vé'}</button>
            <button type="button" className="tv4-secondary" disabled={cancelling} onClick={() => setConfirmCancel(false)}>Giữ lại vé</button>
          </div>
        </>}
        {cancelError && <p className="tv4-error" role="alert">{cancelError}</p>}
      </div>}
      {demo ? <p className="tv4-muted">Dữ liệu mẫu của phiên trình duyệt.</p>
        : paid && <TicketMail key={order.orderCode} order={order} onQueued={onEmailQueued} />}
    </aside>
  </section>;
}

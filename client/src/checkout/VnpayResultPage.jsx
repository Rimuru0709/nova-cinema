import { SiteHeader, SiteFooter } from "../components/SiteLayout.jsx";
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock3, LoaderCircle, RefreshCw, ShieldAlert, Ticket, X } from 'lucide-react';
import { vnpayApi } from './vnpayApi.js';
import { BOOKING_KEY, CART_KEY, readSession } from '../combo/cart.js';
import '../combo/combo.css';
import './checkout.css';
import './payment-result.css';

export default function VnpayResultPage({ reference }) {
  const name = 'VNPAY';
  const [state, setState] = useState({ loading: true }), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); let timer, count = 0;
    async function poll() {
      try {
        if (!/^VN[a-f\d]{32}$/.test(reference)) throw new Error('Kết quả trả về không hợp lệ. Hãy kiểm tra Vé của tôi.');
        const data = await vnpayApi('/status/' + reference, null, controller.signal);
        if (controller.signal.aborted) return;
        if (data.processingStatus === 'applied') {
          // A return from another tab must not clear a newer booking/cart.
          if (readSession('nova.vnpay.reference', '') === reference) {
            const startedHold = readSession('nova.vnpay.hold', null);
            if (String(readSession(BOOKING_KEY, null)?.holdId) === String(startedHold)) {
              sessionStorage.removeItem(BOOKING_KEY); sessionStorage.removeItem(CART_KEY);
            }
          }
        }
        setState({ data });
        if (data.processingStatus === 'pending' && ++count < 15) timer = setTimeout(poll, 2000);
      } catch (error) { if (!controller.signal.aborted) setState({ error: error.message, unauthorized: error.status === 401 }); }
    }
    poll(); return () => { controller.abort(); clearTimeout(timer); };
  }, [reference, attempt]);
  const data = state.data;
  const paid = data?.processingStatus === 'applied';
  const review = data?.processingStatus === 'needs_review';
  const failed = data?.processingStatus === 'failed';
  const title = state.loading ? 'Đang kiểm tra thanh toán' : state.error ? 'Chưa xác minh được thanh toán' : paid ? 'Thanh toán thành công!' : review ? 'Giao dịch cần kiểm tra' : failed ? 'Thanh toán chưa thành công' : 'Đang chờ xác nhận';
  const tone = paid ? 'success' : failed ? 'failure' : state.error || review ? 'warning' : 'pending';
  const StatusIcon = state.loading ? LoaderCircle : paid ? Check : failed ? X : state.error || review ? ShieldAlert : Clock3;
  return <div className="combo-page checkout-page payment-result-page"><SiteHeader /><main className="combo-shell payment-result-main">
    <section className={`payment-result-card is-${tone}`} aria-labelledby="payment-result-title">
      <div className="payment-result-status" role="status" aria-live="polite" aria-atomic="true">
        <div className={`payment-result-icon${state.loading ? ' is-loading' : ''}`} aria-hidden="true"><StatusIcon size={38} strokeWidth={2.3} /></div>
        <p className="payment-result-provider">Thanh toán qua {name}</p>
        <h1 id="payment-result-title">{title}</h1>
        <div className="payment-result-description">
          {state.loading && <p>Vui lòng đợi trong giây lát để cập nhật kết quả giao dịch.</p>}
          {state.error && <p>{state.error}</p>}
          {paid && <p>Vé điện tử của bạn đã sẵn sàng.<br />Mở vé để xem mã QR và thông tin suất chiếu.</p>}
          {review && <p>Giao dịch cần được đối chiếu trước khi cấp vé. Vui lòng liên hệ hỗ trợ kèm mã đơn bên dưới và không thanh toán lại.</p>}
          {failed && <p>Giao dịch bị hủy hoặc không thành công{data.responseCode != null ? ` (mã ${data.responseCode})` : ''}. Bạn có thể thử lại nếu còn thời gian giữ ghế.</p>}
          {data?.processingStatus === 'pending' && <p>Đang chờ kết quả từ {name}. Bạn chưa cần thanh toán lại. Vé chỉ được cấp khi giao dịch được xác nhận và ghế còn được giữ.</p>}
        </div>
      </div>
      {data?.bookingCode && <div className="payment-result-order"><span>Mã đơn đặt vé</span><strong>{data.bookingCode}</strong></div>}
      <div className="payment-result-actions">
        {paid && <a className="payment-result-primary" href={'#xac-nhan-dat-ve/' + data.bookingCode}><Ticket size={19} aria-hidden="true" />Xem vé & mã QR<ArrowRight size={18} aria-hidden="true" /></a>}
        {(!data || data.processingStatus === 'pending') && !state.unauthorized && <button className="payment-result-primary" disabled={state.loading} onClick={() => { setState({ loading: true }); setAttempt(a => a + 1); }}><RefreshCw size={18} aria-hidden="true" />{state.loading ? 'Đang kiểm tra…' : 'Kiểm tra lại'}</button>}
        {state.unauthorized && <a className="payment-result-primary" href="#dang-nhap">Đăng nhập tài khoản đặt vé<ArrowRight size={18} aria-hidden="true" /></a>}
        {failed && <a className="payment-result-primary" href="#thanh-toan">Quay lại thanh toán<ArrowRight size={18} aria-hidden="true" /></a>}
        {review && <a className="payment-result-primary" href="#lien-he">Liên hệ hỗ trợ<ArrowRight size={18} aria-hidden="true" /></a>}
        <a className="payment-result-secondary" href="#ve-cua-toi">Vé của tôi & lịch sử đơn</a>
      </div>
      {state.unauthorized && <p className="payment-result-help">Sau khi đăng nhập, hãy mở lại đường dẫn kết quả này.</p>}
      <a className="payment-result-home" href="#trang-chu"><ArrowLeft size={16} aria-hidden="true" />Về trang chủ</a>
    </section>
  </main><SiteFooter /></div>;
}

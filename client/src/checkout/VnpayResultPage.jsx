import { SiteHeader, SiteFooter } from "../components/SiteLayout.jsx";
import { useEffect, useState } from 'react';
import { vnpayApi } from './vnpayApi.js';
import { BOOKING_KEY, CART_KEY, readSession } from '../combo/cart.js';
import '../combo/combo.css';
import './checkout.css';

export default function VnpayResultPage({ reference }) {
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
  const title = state.loading ? 'Đang kiểm tra kết quả…' : state.error ? 'Chưa xác minh được thanh toán' : paid ? 'Thanh toán sandbox thành công' : data?.processingStatus === 'needs_review' ? 'Giao dịch cần kiểm tra' : data?.processingStatus === 'failed' ? 'Thanh toán chưa thành công' : 'Đang chờ xác nhận từ VNPAY';
  return <div className="combo-page checkout-page"><SiteHeader /><main className="combo-shell combo-main">
    <section className="checkout-card combo-panel" style={{ maxWidth: 760, margin: '40px auto' }}>
      <p className="combo-eyebrow">VNPAY SANDBOX • KHÔNG TRỪ TIỀN THẬT</p><h1>{title}</h1>
      <div role="status" aria-live="polite">
        {state.error && <p>{state.error}</p>}
        {paid && <p>Đơn đã được xác nhận và phát hành vé điện tử. Bạn có thể xem vé QR ngay bên dưới.</p>}
        {data?.processingStatus === 'needs_review' && <p>{data.message} Vui lòng liên hệ quản trị với mã đơn bên dưới; không thanh toán lại đơn này.</p>}
        {data?.processingStatus === 'failed' && <p>Giao dịch bị hủy hoặc không thành công (mã {data.responseCode}). Nếu còn thời gian giữ ghế, bạn có thể quay lại thanh toán.</p>}
        {data?.processingStatus === 'pending' && <p>Web chưa nhận được xác nhận từ cổng. Không cần trả tiền lại. Bạn có thể kiểm tra lại hoặc xem đơn trong Vé của tôi. Nếu ghế hết hạn, hệ thống sẽ không tự phát hành vé.</p>}
      </div>
      {data && <p>Mã đơn: <strong>{data.bookingCode}</strong></p>}
      {paid && <a className="combo-primary" href={'#xac-nhan-dat-ve/' + data.bookingCode}>Xem xác nhận và vé QR</a>}
      {(!data || data.processingStatus === 'pending') && <button className="combo-secondary" onClick={() => { setState({ loading: true }); setAttempt(a => a + 1); }}>Kiểm tra lại</button>}
      {state.unauthorized && <p><a href="#dang-nhap">Đăng nhập đúng tài khoản đặt vé</a>, sau đó mở lại đường dẫn kết quả này.</p>}
      {data?.processingStatus === 'failed' && <p><a href="#thanh-toan">Quay lại thanh toán</a></p>}
      <p><a href="#ve-cua-toi">Vé của tôi và lịch sử đơn</a> · <a href="#trang-chu">Về trang chủ</a></p>
    </section>
  </main><SiteFooter /></div>;
}

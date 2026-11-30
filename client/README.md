# NOVA Cinema — giao diện React

Giao diện React gọi API Express kết nối MySQL. Luồng TV3 → TV4 và các màn AD01/AD05/AD06 dùng dữ liệu database. Trang chủ hiện vẫn có dữ liệu dự phòng trong `useHome.jsx` khi API lỗi; đó là phần của TV1.

## Chạy trên máy cá nhân

Hoàn thành bước nhập database và cấu hình backend trong tài liệu ở thư mục dự án trước. Trong thư mục `client`, chạy:

```powershell
npm install
npm run dev
```

Mở địa chỉ `Local` Vite in ra. Backend cần đang chạy để trang tải được dữ liệu.

Mặc định Vite chuyển các yêu cầu `/api` đến `http://127.0.0.1:5000`. Nếu backend dùng cổng khác, sao chép `.env.example` thành `.env.local`, sửa `API_PROXY_TARGET`, rồi khởi động lại Vite.

`VITE_API_URL` chỉ dùng khi cần gọi trực tiếp một backend ở địa chỉ khác, ví dụ khi triển khai. Giá trị là địa chỉ gốc như `https://api.example.com`, không thêm `/api`. Backend phải cho phép nguồn giao diện qua CORS. Không đặt tài khoản hoặc mật khẩu MySQL trong các biến `VITE_*`.

## Thử luồng TV3 → TV4 sau khi pull

1. Ở thư mục dự án chứa cả `client` và `server`, chạy `npm.cmd run dev`.
2. Mở http://localhost:5173 và **đăng xuất, đăng nhập lại**. Cookie phiên nay dùng đường dẫn `/api` để API đặt vé nhận được tài khoản.
3. Mở `#lich-chieu`, chọn ngày còn suất (nếu hôm nay đã hết giờ, chọn ngày mai), chọn suất và tối đa 8 ghế.
4. Bấm **Tiếp tục chọn combo**: máy chủ giữ ghế 3 phút. Chọn món hoặc bỏ qua, rồi tiếp tục thanh toán. Đổi trang/tải lại không gia hạn giữ ghế.
5. Chọn **Thành công** hoặc **Thất bại**, bấm **Mô phỏng thanh toán**. Thành công lưu đơn, combo, giao dịch và mã vé trong MySQL; thất bại có thể thử lại trước khi hết hạn.
6. Thành công mở `#xac-nhan-dat-ve/<mã đơn>`, hiển thị phim, ghế, combo, tổng tiền, phương thức và thời gian thanh toán. Bấm **Xem vé điện tử & QR** để mở `#chi-tiet-ve/<mã đơn>`.
7. Mở `#ve-cua-toi` để xem lịch sử, lọc trạng thái, tìm phim/rạp/ghế và xem QR. Lịch sử gồm đơn thành công, chờ thanh toán, thất bại, hết hạn và đã hủy. Chỉ đơn thành công có QR. Vé vẫn còn sau khi tải lại trang hoặc đăng nhập lại trên máy khác dùng cùng backend/database.

Thanh toán không thu tiền thật. QR chứa token vé, không chứa email/số điện thoại; chưa có màn quét soát vé tại rạp. Không xuất PDF. Vé thử không chọn ghế vẫn được lưu riêng trong mục **Vé mẫu trong trình duyệt**.

Nếu lịch chiếu đã hết ngày, chạy lại `database/seed.sql` trong Workbench để bổ sung lịch demo 7 ngày tới. Script chỉ thêm dữ liệu thiếu, không reset ghế hoặc đơn đã có. Các máy MySQL riêng không tự đồng bộ giao dịch.

API đặt vé yêu cầu phiên đăng nhập; chủ đơn mới được xem/giải phóng/thanh toán. Máy chủ tính lại giá, kiểm tra hạn giữ ghế, và chỉ chuyển ghế sang đã đặt khi thanh toán thành công. Một phiên chỉ chọn ghế, chưa tạo đơn tại bước thanh toán, sẽ không xuất hiện trong lịch sử đơn.

## Sử dụng admin TV4

Đăng nhập bằng tài khoản có `role=admin` (ví dụ tài khoản `admin@nova.vn` đã được cấp quyền). Đăng ký thông thường không tự cấp quyền admin. Mở **Quản trị** trên trang chủ/hồ sơ hoặc vào `http://localhost:5173/#admin`.

| Trang | Cách sử dụng |
| --- | --- |
| `#admin/ad01` | Chọn khoảng ngày/cụm rạp rồi **Áp dụng**. Doanh thu chỉ tính đơn thành công theo ngày thanh toán; xem tiền vé, bắp nước, phim và doanh thu từng ngày. |
| `#admin/ad06` | Tìm theo mã đơn/tên/email; lọc trạng thái, rạp và ngày tạo đơn. Bấm **Chi tiết** để xem ghế, combo, giá tại lúc mua, các lần thanh toán và QR nếu đã thành công. |
| `#admin/ad05` | Bấm **Thêm món mới**, điền mã/tên/loại/giá/mô tả/đường dẫn ảnh rồi lưu. Bấm **Sửa / Trạng thái** để sửa hoặc bỏ chọn **Đang bán**. |

- Danh mục sản phẩm dùng chung với trang chọn combo. Sau khi chỉnh sản phẩm, tải lại trang combo để nhận dữ liệu mới. Món ngừng bán không thể thêm vào đơn mới; đơn đã mua giữ nguyên tên và giá cũ.
- AD01 mặc định lọc từ đầu tháng đến hôm nay. Bấm **Toàn bộ thời gian** nếu cần xem đơn cũ. Các màn tự cập nhật mỗi 30 giây hoặc khi bấm **Làm mới**.
- Không xóa sản phẩm đã có lịch sử, không hoàn tiền thật, không xuất PDF. AD02/AD03/AD04 chưa mở trong phần TV4.
- Nút thanh toán vẫn là mô phỏng: doanh thu là tổng các đơn thử thành công trong database, không phải tiền đã thu qua MoMo/VNPAY thật.

## Kịch bản kiểm tra lại trên trình duyệt

1. Đặt một ghế, chọn combo, chọn thanh toán **Thất bại** rồi thử **Thành công** khi còn thời hạn. Kiểm tra một đơn có hai lần thanh toán nhưng chỉ một vé và một lần cộng doanh thu.
2. Tải lại trang xác nhận và trang chi tiết vé: mã đơn/QR/tổng tiền phải giữ nguyên. Không có nút PDF.
3. Tạo một đơn thất bại khác rồi chờ đủ 3 phút từ lúc giữ ghế. Mở lịch sử: đơn chuyển hết hạn, không có QR; ghế có thể được đặt lại.
4. Đăng nhập admin: kiểm tra đơn ở AD06 và số tiền ở AD01, thử bộ lọc rạp/ngày/trạng thái.
5. Tạo/sửa/ngừng bán một sản phẩm ở AD05; kiểm tra trang combo sau khi tải lại. Kiểm tra hóa đơn cũ vẫn giữ giá lúc mua.
6. Đăng nhập khách thường rồi mở `#admin`: phải bị chặn. Không thể đọc chi tiết đơn thuộc khách khác.

Kiểm thử tự động đã kiểm tra API/MySQL, phân quyền, giữ ghế đồng thời, hết hạn, thanh toán lặp, doanh thu và render bảng lịch sử. Kiểm tra thao tác/hiển thị thực tế trong Chrome chưa hoàn tất do công cụ điều khiển trình duyệt dừng khi không xác định được URL; các bước trên là phần còn cần xác nhận trực quan.

## Phạm vi hiện tại

- Phim đang chiếu/sắp chiếu, thông tin phim, rạp và địa chỉ lấy từ database.
- Lịch chiếu lọc theo phim, rạp, ngày và khung giờ; sơ đồ ghế lấy trạng thái từ MySQL.
- Đã nối TV3 → TV4: giữ ghế 3 phút → combo → thanh toán mô phỏng → vé QR trong tài khoản.
- TV4 có thông báo đang tải, trống hoặc lỗi kết nối; đơn mẫu trong phiên tách riêng khỏi đơn trong tài khoản và doanh thu admin.
- Poster và trailer sử dụng URL đã lưu trong database, cần Internet để tải nội dung ngoài.

## Kiểm tra

```powershell
npm.cmd test
npm.cmd run build
```

Trong thư mục `server`, chạy `npm.cmd test` để kiểm thử tích hợp với MySQL đã cấu hình. Test tạo tài khoản/suất/sản phẩm riêng và dọn dữ liệu do nó tạo; không dùng đơn thật của người dùng làm dữ liệu thử.

## Thanh toán VNPAY Sandbox (TV4)

VNPAY đã có luồng chuyển sang cổng sandbox, nhận IPN, xác minh chữ ký/số tiền và phát hành vé sau khi ghi nhận thành công. MoMo và thẻ quốc tế vẫn là mô phỏng. Toàn bộ các phương thức hiện tại không thu tiền thật; không có chế độ production.

### Chuẩn bị lần đầu

1. Đăng ký tại <https://pay.vnpaytest.vn/dev-registration> để nhận `vnp_TmnCode` và `vnp_HashSecret`. Không gửi khóa bí mật vào chat hoặc commit lên GitHub.
2. Trong thư mục `server`, chạy `npm.cmd run db:vnpay`. Lệnh này chỉ thêm bảng `vnpay_attempts`, không xóa dữ liệu. Với database mới, bản `database/nova_cinema.sql` đã bao gồm bảng này.
3. Điền vào `server/.env` (xem `server/.env.example`):

   ```dotenv
   VNPAY_TMN_CODE=ma_do_vnpay_cap
   VNPAY_HASH_SECRET=khoa_do_vnpay_cap
   VNPAY_RETURN_URL=https://TEN-MIEN-API/api/payments/vnpay/return
   CLIENT_URL=https://TEN-MIEN-WEB
   ```

4. Đăng ký IPN URL với VNPAY: `https://TEN-MIEN-API/api/payments/vnpay/ipn`. Backend phải truy cập được công khai qua HTTPS; localhost đơn thuần không nhận được IPN từ VNPAY. Có thể dùng tunnel HTTPS khi thử local hoặc backend VPS đã triển khai. Cấu hình return/frontend phải phù hợp môi trường bạn đang thử, không dùng lẫn localhost và web chung.
5. Khởi động lại backend. Nếu dùng VPS, cần triển khai code mới, chạy migration và điền biến môi trường trên VPS; cấu hình trên máy cá nhân không tự đồng bộ lên đó.

### Triển khai Sandbox lên website của nhóm

IPN đã đăng ký: `https://api.novacinema.id.vn/api/payments/vnpay/ipn`.
Địa chỉ này phải chạy bản backend có `vnpayRoutes.js` và kết nối cùng database với website đặt vé.
Đơn tạo trong MySQL trên máy cá nhân không xuất hiện trong database VPS.

1. Đưa bản code Sandbox mới lên VPS và triển khai lại frontend. Chỉ pull sẽ chưa có thay đổi nếu người viết chưa commit/push bản này. Không gửi hoặc ghi đè `.env` của VPS bằng `.env` trên máy cá nhân.
2. Tại thư mục dự án trên VPS, chạy:

   ```sh
   npm --prefix server ci
   npm --prefix server run db:vnpay
   ```

   Lệnh migration chỉ bổ sung bảng VNPAY. Không import lại dữ liệu mẫu để triển khai cập nhật này.

3. Giữ cấu hình MySQL hiện có trên VPS; thêm/sửa trong `server/.env`:

   ```dotenv
   VNPAY_TMN_CODE=ma_trong_email_VNPAY
   VNPAY_HASH_SECRET=khoa_trong_email_VNPAY
   VNPAY_RETURN_URL=https://api.novacinema.id.vn/api/payments/vnpay/return
   CLIENT_URL=https://novacinema.id.vn
   ```

   Không đưa khóa vào frontend hoặc Git. Endpoint thanh toán trong source là `https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html`, theo email cấp merchant hiện tại.

4. Khởi động lại tiến trình backend bằng công cụ VPS đang dùng (PM2, systemd hoặc Docker). Nếu dùng PM2 với biến môi trường do PM2 quản lý, cập nhật các biến tại nguồn đó và restart với `--update-env`. Không khởi động thêm một tiến trình khác chiếm cùng cổng.
5. Kiểm tra bằng trình duyệt:
   - `https://api.novacinema.id.vn/api/health`: kết nối MySQL thành công.
   - `https://api.novacinema.id.vn/api/payments/vnpay/config`: `configured: true`.
   - `https://api.novacinema.id.vn/api/payments/vnpay/ipn`: khi mở không có tham số, trả JSON `RspCode: "97"` là đúng (thiếu chữ ký). Không được trả trang HTML hoặc 404.
6. Đăng nhập trên `https://novacinema.id.vn`, tạo đơn mới và dùng thẻ test trong email VNPAY. Sau khi thanh toán, kiểm tra xác nhận, Vé của tôi và AD06. Không dùng đơn localhost để kiểm tra IPN của VPS.

Nếu chưa có quyền VPS, người quản lý VPS cần thực hiện các bước trên. Cấu hình cục bộ hoặc push Git không tự cập nhật biến môi trường và database trên VPS.

### Thao tác thanh toán

- Đăng nhập, chọn suất còn mở, chọn ghế, chọn/bỏ qua combo rồi chọn **VNPAY Sandbox** ở trang thanh toán.
- Bấm **Thanh toán qua VNPAY Sandbox**; trang mở cổng thử nghiệm. Dùng thông tin thẻ/tài khoản test từ tài liệu VNPAY, không dùng thông tin ngân hàng thật: <https://sandbox.vnpaytest.vn/apis/docs/thanh-toan-pay/pay.html>.
- Khi trở lại, trang `#ket-qua-vnpay/...` chờ backend nhận IPN, tự kiểm tra khoảng 30 giây rồi cho kiểm tra lại. Không xác nhận thành công chỉ từ tham số trên thanh địa chỉ.
- Khi IPN hợp lệ và ghế vẫn còn được giữ, xem xác nhận/vé QR; đơn đồng thời hiện trong Vé của tôi, AD06 và doanh thu AD01.
- Kết quả thất bại được lưu trong lịch sử và có thể thử lại khi hold còn hạn. Bấm lặp lại khi đang chờ chỉ mở lại cùng một yêu cầu, không tạo thêm giao dịch.
- Đơn đã gửi VNPAY được cố định nội dung/số tiền; không đổi combo hoặc dùng nút mô phỏng để xác nhận đơn này. Muốn đổi lựa chọn, quay lại chọn ghế để bắt đầu đơn mới.
- Hạn giữ ghế vẫn là 3 phút, không gia hạn khi chuyển sang cổng. IPN thành công đến sau khi ghế hết hạn/hủy sẽ được ghi **cần kiểm tra**, không phát hành vé, không cộng doanh thu. Lý do nằm trong lịch sử thanh toán ở chi tiết đơn/AD06. Sandbox không có tiền thật phải hoàn; xử lý hoàn tiền production chưa triển khai.
- Nếu đóng trang ngân hàng mà không thanh toán, đơn sẽ hết hạn; lần thử có thể vẫn ở trạng thái chờ nếu cổng không gửi IPN. Chưa có tác vụ tự truy vấn trạng thái giao dịch (QueryDR).

### Kiểm thử và giới hạn

`npm.cmd test` trong `server` chạy tuần tự các kiểm thử MySQL để các bài kiểm tra tổng doanh thu không tác động lẫn nhau. Test VNPAY dùng khóa thử cục bộ và IPN được ký trong test, không gọi cổng VNPAY. Cần chạy thêm giao dịch sandbox trực tiếp sau khi có credentials/IPN công khai: thành công, hủy, thất bại, tải lại trang kết quả, đóng tab và hết hạn giữ ghế.

Nếu trang báo chưa cấu hình: kiểm tra biến môi trường và khởi động lại backend. Nếu báo chưa chuẩn bị dữ liệu: chạy `db:vnpay` ở đúng database. Nếu mãi chờ xác nhận: kiểm tra IPN công khai, HTTPS và việc đăng ký URL với VNPAY; không tự đổi trạng thái đơn sang paid.

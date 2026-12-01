import { useState, useRef } from "react";
import {
  Home,
  ChevronRight,
  Info,
  Clock,
  ShieldCheck,
  Headphones,
  Phone,
  Mail,
  Building2,
  Clapperboard,
  Crown,
  Wine,
  Film,
  MapPin,
  Navigation,
  ExternalLink,
  UserRound,
  Layers,
  FileUp,
  X,
  Send,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import SiteHeader from "../components/SiteHeader.jsx";
import SiteFooter from "../components/SiteFooter.jsx";
import {
  FLAGSHIP_CINEMAS,
  CONTACT_TOPICS,
  MAX_MESSAGE_LENGTH,
  MAX_FILE_BYTES,
  ALLOWED_FILE_TYPES,
} from "./contactData.js";
import "../home/home.css";
import "./contact.css";

const PERK_ICONS = {
  crown: Crown,
  wine: Wine,
  film: Film,
};

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function generateTicketCode() {
  const random = Math.floor(100000 + Math.random() * 900000);
  return `NC-CSKH-${random}`;
}

export default function ContactPage({ onNavigate }) {
  const [selectedCinemaId, setSelectedCinemaId] = useState(FLAGSHIP_CINEMAS[0].id);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    topic: "",
    message: "",
    consent: false,
  });
  const [attachment, setAttachment] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState("");
  const [submittedTicket, setSubmittedTicket] = useState(null);
  const fileInputRef = useRef(null);

  const selectedCinema =
    FLAGSHIP_CINEMAS.find((c) => c.id === selectedCinemaId) || FLAGSHIP_CINEMAS[0];

  function navigateTo(page, hash) {
    if (onNavigate) {
      onNavigate(page, hash);
    } else {
      window.location.hash = hash;
    }
  }

  function handleFieldChange(field, value) {
    setError("");
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function handleFileSelect(file) {
    if (!file) return;
    setError("");
    const extOk = /\.(png|jpe?g|pdf)$/i.test(file.name);
    if (!ALLOWED_FILE_TYPES.includes(file.type) && !extOk) {
      setError("Định dạng tệp không hợp lệ. Vui lòng chọn ảnh PNG, JPG hoặc file PDF.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("Dung lượng tệp vượt quá giới hạn 5MB.");
      return;
    }
    setAttachment({ name: file.name, size: file.size });
  }

  function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const fullName = form.fullName.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();
    const message = form.message.trim();

    if (!fullName) {
      setError("Vui lòng nhập họ và tên khách hàng.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Vui lòng nhập địa chỉ email hợp lệ để nhận phản hồi.");
      return;
    }
    if (!/^[0-9+\s()-]{8,20}$/.test(phone)) {
      setError("Vui lòng nhập số điện thoại liên hệ hợp lệ.");
      return;
    }
    if (!form.topic) {
      setError("Vui lòng chọn chủ đề liên hệ cần hỗ trợ.");
      return;
    }
    if (!message) {
      setError("Vui lòng nhập nội dung yêu cầu chi tiết.");
      return;
    }
    if (!form.consent) {
      setError("Vui lòng xác nhận đồng ý để NOVA CINEMA xử lý yêu cầu của Quý Khách.");
      return;
    }

    setSubmittedTicket({
      code: generateTicketCode(),
      fullName,
      email,
      phone,
      topic: form.topic,
      cinemaName: selectedCinema.name,
      attachmentName: attachment?.name || "",
      createdAt: new Date().toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    });
  }

  function handleReset() {
    setSubmittedTicket(null);
    setError("");
    setAttachment(null);
    setForm({
      fullName: "",
      email: "",
      phone: "",
      topic: "",
      message: "",
      consent: false,
    });
  }

  return (
    <div className="contact-page">
      <SiteHeader activeNav="contact" onNavigate={onNavigate} />

      <main className="contact-main">
        <div className="contact-container">
          {/* BREADCRUMB */}
          <nav className="contact-breadcrumb" aria-label="Đường dẫn trang">
            <a
              href="#trang-chu"
              onClick={(e) => {
                e.preventDefault();
                navigateTo("home", "#trang-chu");
              }}
            >
              <Home size={14} />
              <span>Trang chủ</span>
            </a>
            <ChevronRight size={14} className="contact-breadcrumb-sep" />
            <span className="contact-breadcrumb-current">
              Liên hệ &amp; CSKH Thượng Lưu
            </span>
          </nav>

          {/* SIMULATION BANNER */}
          <div className="contact-sim-banner">
            <div className="contact-sim-left">
              <span className="contact-sim-icon">
                <Info size={16} />
              </span>
              <div>
                <strong>CHẾ ĐỘ MÔ PHỎNG HỆ THỐNG</strong>
                <p>
                  Đây là biểu mẫu tiếp nhận phản hồi &amp; hỗ trợ giả lập
                  (Simulation Mode) trong khuôn khổ dự án học tập NOVA CINEMA.
                </p>
              </div>
            </div>
            <span className="contact-sim-status">
              <span className="contact-status-dot" />
              Hệ thống trực tuyến v2.4
            </span>
          </div>

          {/* HERO HEADER */}
          <section className="contact-hero">
            <div className="contact-hero-copy">
              <p className="contact-eyebrow">
                <Clock size={13} />
                <span>ĐẶC QUYỀN HỖ TRỢ CÁ NHÂN HÓA 24/7</span>
              </p>
              <h1>Liên Hệ &amp; Chăm Sóc Khách Hàng Thượng Lưu</h1>
              <p className="contact-hero-desc">
                Đội ngũ NOVA Concierge luôn sẵn sàng tiếp đón và lắng nghe mọi
                yêu cầu thượng hạng của Quý Hội viên từ các phòng chiếu riêng
                biệt đến dịch vụ ẩm thực Private Dining.
              </p>
            </div>

            <div className="contact-sla-card">
              <span className="contact-sla-icon">
                <ShieldCheck size={18} />
              </span>
              <div>
                <span>CAM KẾT PHỤC VỤ</span>
                <strong>Phản hồi dưới 15 phút</strong>
              </div>
            </div>
          </section>

          {/* MAIN 2-COLUMN GRID */}
          <div className="contact-grid">
            {/* LEFT COLUMN */}
            <aside className="contact-sidebar">
              {/* VIP OPERATIONS CENTER */}
              <section className="contact-card">
                <div className="contact-card-head">
                  <div className="contact-card-title">
                    <Headphones size={18} className="contact-gold-icon" />
                    <h2>Trung Tâm Điều Hành VIP</h2>
                  </div>
                  <span className="contact-online-pill">24/7 Online</span>
                </div>

                <div className="contact-info-list">
                  <div className="contact-info-item">
                    <span className="contact-info-icon">
                      <Phone size={16} />
                    </span>
                    <div>
                      <span className="contact-info-label">
                        HOTLINE CHĂM SÓC VIP (24/7)
                      </span>
                      <a href="tel:19006868" className="contact-hotline">
                        1900 6868
                      </a>
                      <p className="contact-info-note">
                        Miễn phí cước gọi độc quyền cho Hội viên Gold &amp;
                        Diamond
                      </p>
                    </div>
                  </div>

                  <div className="contact-info-item">
                    <span className="contact-info-icon">
                      <Mail size={16} />
                    </span>
                    <div>
                      <span className="contact-info-label">
                        EMAIL TIẾP NHẬN DỊCH VỤ
                      </span>
                      <a
                        href="mailto:contact@novacinema.vn"
                        className="contact-email-main"
                      >
                        contact@novacinema.vn
                      </a>
                      <a
                        href="mailto:vip.concierge@novacinema.vn"
                        className="contact-email-vip"
                      >
                        vip.concierge@novacinema.vn
                      </a>
                    </div>
                  </div>

                  <div className="contact-info-item">
                    <span className="contact-info-icon">
                      <Building2 size={16} />
                    </span>
                    <div>
                      <span className="contact-info-label">
                        TRỤ SỞ ĐIỀU HÀNH CHÍNH
                      </span>
                      <p className="contact-address-text">
                        Tầng 6, Tháp B, Tòa nhà Vincom, 191 Bà Triệu, Hai Bà
                        Trưng, Hà Nội
                      </p>
                    </div>
                  </div>
                </div>

                <div className="contact-hours-bar">
                  <span>
                    <Clock size={14} />
                    Thời gian phục vụ sảnh VIP:
                  </span>
                  <strong>08:00 - 24:00 (Mỗi ngày)</strong>
                </div>
              </section>

              {/* FLAGSHIP CINEMAS */}
              <section className="contact-card">
                <div className="contact-card-head">
                  <div className="contact-card-title">
                    <Clapperboard size={18} className="contact-gold-icon" />
                    <h2>Cụm Rạp Flagship Tiếp Đón</h2>
                  </div>
                  <span className="contact-muted-tag">3 Điểm chiếu</span>
                </div>

                <div className="contact-cinema-list">
                  {FLAGSHIP_CINEMAS.map((cinema) => {
                    const isActive = cinema.id === selectedCinema.id;
                    const PerkIcon = PERK_ICONS[cinema.perkIcon] || Crown;
                    return (
                      <button
                        type="button"
                        key={cinema.id}
                        className={`contact-cinema-item ${isActive ? "is-active" : ""}`}
                        onClick={() => setSelectedCinemaId(cinema.id)}
                      >
                        <div className="contact-cinema-top">
                          <span className="contact-cinema-name">
                            <span className="contact-cinema-dot" />
                            {cinema.name}
                          </span>
                          <span
                            className={`contact-cinema-badge tone-${cinema.badgeTone}`}
                          >
                            {cinema.badge}
                          </span>
                        </div>
                        <p className="contact-cinema-addr">{cinema.address}</p>
                        <p className="contact-cinema-perk">
                          <PerkIcon size={13} />
                          <span>{cinema.perk}</span>
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* LOBBY MAP CARD */}
              <section className="contact-card contact-map-card">
                <div className="contact-card-head">
                  <div className="contact-card-title">
                    <MapPin size={17} className="contact-gold-icon" />
                    <h2>Bản đồ định vị sảnh tiếp đón</h2>
                  </div>
                  <span className="contact-map-loc">
                    {selectedCinema.mapLocation}
                  </span>
                </div>

                <div className="contact-map-visual">
                  <svg
                    viewBox="0 0 400 180"
                    className="contact-map-svg"
                    aria-hidden="true"
                  >
                    <defs>
                      <radialGradient id="mapPinGlow" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="rgba(255, 206, 109, 0.45)" />
                        <stop offset="100%" stopColor="rgba(255, 206, 109, 0)" />
                      </radialGradient>
                    </defs>
                    <rect width="400" height="180" fill="#061423" />
                    <g stroke="rgba(160, 195, 230, 0.09)" strokeWidth="1">
                      <path d="M0 32 H400 M0 74 H400 M0 116 H400 M0 154 H400" />
                      <path d="M48 0 V180 M118 0 V180 M196 0 V180 M282 0 V180 M352 0 V180" />
                    </g>
                    <g stroke="rgba(255, 206, 109, 0.16)" strokeWidth="2.2" fill="none">
                      <path d="M0 142 Q110 92 200 96 T400 44" />
                      <path d="M72 0 Q145 78 196 96 T310 180" />
                    </g>
                    <circle cx="152" cy="86" r="48" fill="url(#mapPinGlow)" />
                    <circle
                      cx="152"
                      cy="86"
                      r="18"
                      fill="rgba(255, 206, 109, 0.15)"
                      stroke="rgba(255, 206, 109, 0.45)"
                      strokeWidth="1"
                    />
                    <path
                      d="M152 54 C141 54 133 62 133 73 C133 87 152 104 152 104 C152 104 171 87 171 73 C171 62 163 54 152 54 Z"
                      fill="#ffce6d"
                    />
                    <circle cx="152" cy="73" r="6" fill="#061423" />
                  </svg>

                  <div className="contact-map-overlay-card">
                    <span className="contact-map-chip">ĐỊA ĐIỂM ĐÃ CHỌN</span>
                    <strong>{selectedCinema.mapTitle}</strong>
                    <p>{selectedCinema.mapAddress}</p>
                    <small>{selectedCinema.mapCoords}</small>
                  </div>
                </div>

                <div className="contact-map-footer">
                  <span>
                    <Navigation size={14} />
                    Chỉ đường tới sảnh Valet Parking rạp
                  </span>
                  <a
                    href={selectedCinema.mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="contact-map-btn"
                  >
                    <span>Xem Google Maps</span>
                    <ExternalLink size={13} />
                  </a>
                </div>
              </section>
            </aside>

            {/* RIGHT COLUMN: CONCIERGE REQUEST FORM */}
            <section className="contact-form-card">
              <div className="contact-form-eyebrow">
                <span className="contact-eyebrow-line" />
                <span>CONCIERGE REQUEST</span>
              </div>
              <h2 className="contact-form-title">
                Gửi Yêu Cầu Hỗ Trợ Hoặc Đặt Tiệc Phòng Chiếu VIP
              </h2>
              <p className="contact-form-subtitle">
                Vui lòng điền thông tin chi tiết dưới đây. Đội ngũ tiếp đón
                chuyên trách sẽ xử lý và gửi phản hồi ngay đến Quý Khách.
              </p>

              {submittedTicket ? (
                <div className="contact-success-box" role="status">
                  <div className="contact-success-head">
                    <span className="contact-success-icon">
                      <CheckCircle2 size={24} />
                    </span>
                    <div>
                      <span className="contact-success-badge">
                        MÔ PHỎNG TIẾP NHẬN THÀNH CÔNG
                      </span>
                      <h3>Yêu cầu đã được ghi nhận: {submittedTicket.code}</h3>
                    </div>
                  </div>

                  <p className="contact-success-desc">
                    Cảm ơn <strong>{submittedTicket.fullName}</strong>. Bộ phận
                    NOVA Concierge tại <strong>{submittedTicket.cinemaName}</strong>{" "}
                    đã tiếp nhận thông tin lúc {submittedTicket.createdAt} (giả
                    lập) và sẽ liên hệ lại qua email{" "}
                    <strong>{submittedTicket.email}</strong> trong thời gian dự
                    kiến dưới 15 phút.
                  </p>

                  <dl className="contact-success-meta">
                    <div>
                      <dt>Chủ đề</dt>
                      <dd>{submittedTicket.topic}</dd>
                    </div>
                    <div>
                      <dt>Số điện thoại</dt>
                      <dd>{submittedTicket.phone}</dd>
                    </div>
                    {submittedTicket.attachmentName && (
                      <div>
                        <dt>Tệp đính kèm</dt>
                        <dd>{submittedTicket.attachmentName}</dd>
                      </div>
                    )}
                  </dl>

                  <button
                    type="button"
                    className="contact-btn-reset"
                    onClick={handleReset}
                  >
                    <RotateCcw size={15} />
                    <span>Gửi yêu cầu mới</span>
                  </button>
                </div>
              ) : (
                <form className="contact-form" onSubmit={handleSubmit} noValidate>
                  <div className="contact-form-row">
                    <label className="contact-field">
                      <div className="contact-field-head">
                        <span>
                          Họ và tên khách hàng <em>*</em>
                        </span>
                        <small>Bắt buộc</small>
                      </div>
                      <div className="contact-input-wrap">
                        <UserRound size={16} />
                        <input
                          type="text"
                          value={form.fullName}
                          onChange={(e) =>
                            handleFieldChange("fullName", e.target.value)
                          }
                          placeholder="Ví dụ: Alexandre Nguyen"
                          maxLength={100}
                          required
                        />
                      </div>
                    </label>

                    <label className="contact-field">
                      <div className="contact-field-head">
                        <span>
                          Địa chỉ Email nhận phản hồi <em>*</em>
                        </span>
                        <small>Bắt buộc</small>
                      </div>
                      <div className="contact-input-wrap">
                        <Mail size={16} />
                        <input
                          type="email"
                          value={form.email}
                          onChange={(e) =>
                            handleFieldChange("email", e.target.value)
                          }
                          placeholder="alexandre.nguyen@domain.com"
                          maxLength={160}
                          required
                        />
                      </div>
                    </label>
                  </div>

                  <div className="contact-form-row">
                    <label className="contact-field">
                      <div className="contact-field-head">
                        <span>
                          Số điện thoại liên hệ <em>*</em>
                        </span>
                        <small>Bắt buộc</small>
                      </div>
                      <div className="contact-input-wrap">
                        <Phone size={16} />
                        <input
                          type="tel"
                          value={form.phone}
                          onChange={(e) =>
                            handleFieldChange("phone", e.target.value)
                          }
                          placeholder="0912 345 678"
                          maxLength={20}
                          required
                        />
                      </div>
                    </label>

                    <label className="contact-field">
                      <div className="contact-field-head">
                        <span>
                          Chủ đề liên hệ <em>*</em>
                        </span>
                        <small className="is-gold">Ưu tiên xử lý</small>
                      </div>
                      <div className="contact-input-wrap">
                        <Layers size={16} />
                        <select
                          value={form.topic}
                          onChange={(e) =>
                            handleFieldChange("topic", e.target.value)
                          }
                          required
                        >
                          <option value="">-- Chọn chủ đề cần giải quyết --</option>
                          {CONTACT_TOPICS.map((topic) => (
                            <option key={topic} value={topic}>
                              {topic}
                            </option>
                          ))}
                        </select>
                      </div>
                    </label>
                  </div>

                  <label className="contact-field">
                    <div className="contact-field-head">
                      <span>
                        Nội dung yêu cầu chi tiết <em>*</em>
                      </span>
                      <small>
                        {form.message.length}/{MAX_MESSAGE_LENGTH} ký tự
                      </small>
                    </div>
                    <textarea
                      className="contact-textarea"
                      rows={5}
                      maxLength={MAX_MESSAGE_LENGTH}
                      value={form.message}
                      onChange={(e) =>
                        handleFieldChange("message", e.target.value)
                      }
                      placeholder="Quý khách vui lòng cung cấp mã đặt vé, suất chiếu hoặc các chi tiết về yêu cầu đặt phòng riêng..."
                      required
                    />
                  </label>

                  <div className="contact-field">
                    <div className="contact-field-head">
                      <span>File đính kèm (Ảnh biên lai giao dịch / Vé lỗi)</span>
                      <small>PNG, JPG, PDF (Tối đa 5MB)</small>
                    </div>

                    <div
                      className={`contact-dropzone ${dragOver ? "is-drag-over" : ""}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(false);
                        handleFileSelect(e.dataTransfer.files?.[0]);
                      }}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.pdf"
                        className="contact-file-hidden"
                        onChange={(e) =>
                          handleFileSelect(e.target.files?.[0])
                        }
                      />

                      <div className="contact-dropzone-left">
                        <span className="contact-dropzone-icon">
                          <FileUp size={18} />
                        </span>
                        <div>
                          {attachment ? (
                            <>
                              <strong>{attachment.name}</strong>
                              <p>{formatFileSize(attachment.size)}</p>
                            </>
                          ) : (
                            <>
                              <strong>
                                Chọn tệp đính kèm hoặc kéo thả vào đây
                              </strong>
                              <p>
                                Hỗ trợ đối soát giao dịch ngân hàng &amp; e-wallet
                              </p>
                            </>
                          )}
                        </div>
                      </div>

                      {attachment ? (
                        <button
                          type="button"
                          className="contact-file-btn"
                          onClick={() => {
                            setAttachment(null);
                            if (fileInputRef.current) {
                              fileInputRef.current.value = "";
                            }
                          }}
                        >
                          <X size={14} />
                          <span>Xóa</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="contact-file-btn"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          Duyệt tệp
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="contact-consent">
                    <input
                      type="checkbox"
                      checked={form.consent}
                      onChange={(e) =>
                        handleFieldChange("consent", e.target.checked)
                      }
                    />
                    <span>
                      Tôi đồng ý cho NOVA CINEMA sử dụng thông tin liên lạc để
                      giải quyết yêu cầu chăm sóc khách hàng, tuân thủ nghiêm
                      ngặt tiêu chuẩn bảo mật dữ liệu cá nhân &amp; quy định
                      GDPR.
                    </span>
                  </label>

                  {error && (
                    <p className="contact-error" role="alert">
                      {error}
                    </p>
                  )}

                  <div className="contact-submit-row">
                    <button type="submit" className="contact-submit-btn">
                      <Send size={16} />
                      <span>Gửi Yêu Cầu Hỗ Trợ</span>
                    </button>

                    <span className="contact-security-note">
                      <ShieldCheck size={15} />
                      Mã số tiếp nhận bảo mật tự động mã hóa SSL 256-bit
                    </span>
                  </div>
                </form>
              )}
            </section>
          </div>
        </div>
      </main>

      <SiteFooter onNavigate={onNavigate} />
    </div>
  );
}

import {
  Home,
  ChevronRight,
  Sparkles,
  BadgeCheck,
  ShieldCheck,
  Award,
  Crown,
  Monitor,
  Volume2,
  Armchair,
  BellRing,
  Utensils,
  Wine,
  CalendarDays,
  Search,
  Lock,
  QrCode,
  Zap,
  CheckCircle2,
  Clapperboard,
} from "lucide-react";
import SiteHeader from "../components/SiteHeader.jsx";
import SiteFooter from "../components/SiteFooter.jsx";
import {
  PILLARS,
  JOURNEY_STEPS,
  METRICS,
  COMMITMENT_PILLS,
  CTA_GUARANTEES,
} from "./aboutData.js";
import "../home/home.css";
import "./about.css";

const SPEC_ICONS = {
  monitor: Monitor,
  volume: Volume2,
  armchair: Armchair,
  concierge: BellRing,
  utensils: Utensils,
  wine: Wine,
};

const STEP_ICONS = {
  calendar: CalendarDays,
  armchair: Armchair,
  shield: ShieldCheck,
  qr: QrCode,
};

const FOOT_ICONS = {
  search: Search,
  shield: ShieldCheck,
  lock: Lock,
  zap: Zap,
};

export default function AboutPage({ onNavigate }) {
  function navigateTo(page, hash) {
    if (onNavigate) {
      onNavigate(page, hash);
    } else {
      window.location.hash = hash;
    }
  }

  return (
    <div className="about-page">
      <SiteHeader activeNav="about" onNavigate={onNavigate} />

      <main className="about-main">
        {/* BREADCRUMB + HERO */}
        <section className="about-hero-section">
          <div className="about-container">
            <nav className="about-breadcrumb" aria-label="Đường dẫn trang">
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
              <ChevronRight size={14} className="about-breadcrumb-sep" />
              <span className="about-breadcrumb-current">Giới thiệu</span>
            </nav>

            <div className="about-manifesto-pill">
              <Sparkles size={13} />
              <span>MANIFESTO OF HAUTE CINEMATOGRAPHY</span>
            </div>

            <div className="about-hero-row">
              <div className="about-hero-copy">
                <h1 className="about-hero-title">
                  KIẾN TẠO CHUẨN MỰC{" "}
                  <span className="about-hero-highlight">
                    ĐIỆN ẢNH THƯỢNG LƯU — NOVA CINEMA
                  </span>
                </h1>
                <p className="about-hero-subtitle">
                  Hội tụ đỉnh cao công nghệ thị giác thế hệ mới cùng nghệ thuật
                  phục vụ thượng khách độc bản. NOVA CINEMA định hình lại định
                  nghĩa rạp chiếu phim bằng chuẩn mực xa xỉ hàng đầu tại Đông
                  Nam Á.
                </p>
              </div>

              <div className="about-concierge-card">
                <span className="about-concierge-icon">
                  <BadgeCheck size={20} />
                </span>
                <div>
                  <strong>5-Star Concierge</strong>
                  <span>Chứng nhận không gian VIP ISO 2025</span>
                </div>
              </div>
            </div>

            {/* VISION & MISSION BENTO GRID */}
            <div className="about-bento-grid">
              <article className="about-vision-card">
                <img
                  src="/about/vision-hall.jpg"
                  alt="Khán phòng điện ảnh thượng lưu NOVA Cinema"
                  className="about-vision-bg"
                />
                <div className="about-vision-overlay" />
                <div className="about-vision-content">
                  <p className="about-eyebrow">
                    <span className="about-dot" />
                    TẦM NHÌN THƯƠNG HIỆU
                  </p>
                  <h2>Khơi Nguồn Cảm Xúc Hoàn Mỹ Cho Từng Khung Hình</h2>
                  <p className="about-vision-desc">
                    Trở thành chuỗi rạp chiếu phim chuẩn xa xỉ hàng đầu Việt
                    Nam, kiến tạo không gian giải trí đỉnh cao nơi mỗi suất
                    chiếu không đơn thuần là thưởng thức điện ảnh mà là một hành
                    trình chiêm ngưỡng kiệt tác nghệ thuật hoàn mỹ giữa sự tĩnh
                    lặng và riêng tư tuyệt đối.
                  </p>
                  <div className="about-vision-tags">
                    <span>
                      <ShieldCheck size={15} />
                      Không gian riêng tư tối đa
                    </span>
                    <span>
                      <Award size={15} />
                      Thương hiệu tiên phong Đông Nam Á
                    </span>
                  </div>
                </div>
              </article>

              <article className="about-mission-card">
                <div className="about-mission-top">
                  <p className="about-eyebrow">
                    <span className="about-dot" />
                    SỨ MỆNH TIÊN PHONG
                  </p>
                  <Sparkles size={18} className="about-mission-spark" />
                </div>

                <h3>Frictionless Luxury: Đỉnh Cao Tiện Nghi &amp; Tốc Độ</h3>
                <p className="about-mission-desc">
                  Chúng tôi cam kết xóa bỏ mọi rào cản thao tác với hệ thống đặt
                  vé trực tuyến không ma sát (Frictionless Booking), kết hợp
                  đồng bộ cùng công nghệ trình chiếu chuẩn quốc tế và phong thái
                  phục vụ chuẩn Concierge 5 sao tận tay.
                </p>

                <div className="about-mission-inset">
                  <div className="about-mission-inset-head">
                    <Crown size={16} />
                    <strong>Đặc quyền quản gia cá nhân</strong>
                  </div>
                  <p>
                    Đón tiếp sảnh VIP riêng biệt, phục vụ rượu vang và ẩm thực
                    trực tiếp đến tận vị trí ghế ngồi trước giờ khai màn.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* THREE PILLARS SECTION */}
        <section className="about-section">
          <div className="about-container">
            <div className="about-section-header">
              <div>
                <p className="about-section-eyebrow">SIGNATURE PILLARS</p>
                <h2 className="about-section-title">
                  Ba Trụ Cột Độc Bản Của NOVA
                </h2>
                <p className="about-section-subtitle">
                  Sự giao thoa hoàn hảo giữa kỹ thuật nghe nhìn vượt giới hạn,
                  thiết kế nội thất công thái học và tinh hoa ẩm thực đỉnh cao.
                </p>
              </div>
              <div className="about-dci-badge">
                <Clapperboard size={15} />
                <span>Chuẩn Thành Phòng DCI Quốc Tế</span>
              </div>
            </div>

            <div className="about-pillars-grid">
              {PILLARS.map((pillar) => (
                <article className="about-pillar-card" key={pillar.id}>
                  <div className="about-pillar-media">
                    <img src={pillar.image} alt={pillar.imageAlt} />
                    <div className="about-pillar-media-fade" />
                    <span className="about-pillar-badge">{pillar.badge}</span>
                  </div>

                  <div className="about-pillar-body">
                    <h3>{pillar.title}</h3>
                    <p>{pillar.description}</p>

                    <div className="about-pillar-specs">
                      {pillar.specs.map((spec) => {
                        const Icon = SPEC_ICONS[spec.icon] || Monitor;
                        return (
                          <span className="about-pillar-spec" key={spec.label}>
                            <Icon size={14} />
                            <span>{spec.label}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* BOOKING JOURNEY SECTION */}
        <section className="about-section about-journey-section">
          <div className="about-container">
            <div className="about-section-center">
              <p className="about-section-eyebrow">STREAMLINED EXPERIENCE</p>
              <h2 className="about-section-title">
                Hành Trình Đặt Vé Trong Tích Tắc
              </h2>
              <p className="about-section-subtitle">
                Hệ sinh thái kỹ thuật số thông minh đảm bảo hành trình đặt vé
                trơn tru, chuẩn xác chỉ với 4 bước tinh tế.
              </p>
            </div>

            <div className="about-steps-wrap">
              <div className="about-steps-line" aria-hidden="true" />
              <div className="about-steps-grid">
                {JOURNEY_STEPS.map((step) => {
                  const StepIcon = STEP_ICONS[step.icon] || CalendarDays;
                  const FootIcon = FOOT_ICONS[step.footIcon] || Search;
                  return (
                    <article
                      className={`about-step-card ${step.featured ? "is-featured" : ""}`}
                      key={step.number}
                    >
                      <div className="about-step-top">
                        <span className="about-step-icon">
                          <StepIcon size={18} />
                        </span>
                        <span className="about-step-num">{step.number}</span>
                      </div>

                      {step.badge && (
                        <span className="about-step-pill">{step.badge}</span>
                      )}

                      <h3>{step.title}</h3>
                      <p>{step.description}</p>

                      <div className="about-step-foot">
                        <FootIcon size={14} />
                        <span>{step.footLabel}</span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>

            {/* METRICS ROW */}
            <div className="about-metrics-grid">
              {METRICS.map((metric) => (
                <div className="about-metric-card" key={metric.label}>
                  <strong className="about-metric-value">{metric.value}</strong>
                  <span className="about-metric-label">{metric.label}</span>
                  <span className="about-metric-sub">{metric.sub}</span>
                </div>
              ))}
            </div>

            {/* GOLDEN COMMITMENT BANNER */}
            <div className="about-commitment-card">
              <div className="about-commitment-left">
                <span className="about-commitment-shield">
                  <ShieldCheck size={20} />
                </span>
                <div>
                  <h3>Cam Kết Vàng Về Trải Nghiệm Khách Hàng</h3>
                  <p>
                    Nếu suất chiếu gặp sự cố kỹ thuật hoặc chất lượng phục vụ
                    không đạt tiêu chuẩn thượng hạng, NOVA CINEMA cam kết hoàn
                    100% giá trị vé kèm đặc quyền mời quý khách trải nghiệm suất
                    chiếu kế tiếp tại phòng Suite VIP hoàn toàn miễn phí.
                  </p>
                </div>
              </div>

              <div className="about-commitment-pills">
                {COMMITMENT_PILLS.map((pill) => (
                  <div className="about-commitment-pill" key={pill.label}>
                    <span>{pill.label}</span>
                    <strong>{pill.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* BOTTOM CTA SECTION */}
        <section className="about-section about-cta-section">
          <div className="about-container">
            <div className="about-cta-banner">
              <span className="about-cta-pill">NOVA CINEMA EXPERIENCE</span>
              <h2>
                Sẵn Sàng Cho Trải Nghiệm{" "}
                <span>Điện Ảnh Xứng Tầm Thượng Lưu?</span>
              </h2>
              <p>
                Đắm mình vào thế giới của những thước phim ngoạn mục với ghế ngả
                VIP bọc da Ý, âm thanh 64 kênh Dolby Atmos và dịch vụ ẩm thực
                Fine Dining đặc quyền.
              </p>

              <div className="about-cta-actions">
                <a
                  href="#lich-chieu"
                  className="about-btn-gold"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo("showtimes", "#lich-chieu");
                  }}
                >
                  <CalendarDays size={17} />
                  <span>Khám Phá Lịch Chiếu Hôm Nay</span>
                </a>

                <a
                  href="#dang-ky"
                  className="about-btn-dark"
                  onClick={(e) => {
                    e.preventDefault();
                    window.location.hash = "#dang-ky";
                  }}
                >
                  <Crown size={17} />
                  <span>Đăng Ký Hội Viên NOVA Elite</span>
                </a>
              </div>

              <div className="about-cta-guarantees">
                {CTA_GUARANTEES.map((item) => (
                  <span key={item}>
                    <CheckCircle2 size={14} />
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter onNavigate={onNavigate} />
    </div>
  );
}

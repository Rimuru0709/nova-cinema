import { useId, useState } from "react";
import {
  BadgeCheck, Bell, Clock, CreditCard, Crown, Mail, Menu, Phone,
  QrCode, Search, ShieldCheck, UserRound, Wallet, X,
} from "lucide-react";
import "../home/home.css";

const LINKS = [
  ["home", "#trang-chu", "Trang chủ"],
  ["movies", "#phim", "Phim"],
  ["showtimes", "#lich-chieu", "Lịch chiếu"],
  ["tickets", "#ve-cua-toi", "Vé của tôi"],
  ["deals", "#uu-dai", "Giá vé & Ưu đãi"],
  ["about", "#gioi-thieu", "Giới thiệu"],
  ["contact", "#lien-he", "Liên hệ"],
];

function isPlainClick(event) {
  return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

export function SiteHeader({
  activeNav, onNavigate, isAdmin, notificationCount = 0, onNotifications,
  onGoldTier, onAccount, accountHref = "#tai-khoan", onSearch, searchValue, onSearchChange,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const menuId = useId();
  const searchId = useId();
  const isInlineSearch = Boolean(onSearchChange);

  function followLink(event, page, hash) {
    setMenuOpen(false);
    setSearchOpen(false);
    if (onNavigate && page !== "tickets" && isPlainClick(event)) {
      event.preventDefault();
      onNavigate(page === "deals" ? "home" : page, hash);
    }
  }

  function submitSearch(event) {
    event.preventDefault();
    if (isInlineSearch) {
      window.location.hash = "#phim-dang-chieu";
      document.getElementById("phim-dang-chieu")?.scrollIntoView({ behavior: "smooth" });
    } else {
      const query = searchQuery.trim();
      if (!query) return;
      const hash = `#phim?q=${encodeURIComponent(query)}`;
      if (onNavigate) onNavigate("movies", hash);
      else window.location.hash = hash;
    }
    setSearchOpen(false);
  }

  return (
    <header className="site-header">
      <div className="container header-inner">
        <a className="brand" href="#trang-chu" aria-label="Nova Cinema trang chủ"
          onClick={(event) => followLink(event, "home", "#trang-chu")}>
          <span className="brand-symbol"><img src="/nova-icon.png" alt="" className="brand-icon-img" /></span>
          <span className="brand-text"><strong>NOVA CINEMA</strong><small>LUXURY EXPERIENCE</small></span>
        </a>

        <nav id={menuId} className={`main-nav${menuOpen ? " is-open" : ""}`} aria-label="Menu chính">
          {LINKS.map(([page, href, label]) => (
            <a key={href} href={href} className={activeNav === page ? "is-active" : undefined}
              aria-current={activeNav === page ? "page" : undefined}
              onClick={(event) => followLink(event, page, href)}>{label}</a>
          ))}
        </nav>

        <div className="header-actions">
          {isAdmin && <a className="home-admin-preview" href="#admin" aria-label="Mở trang quản trị">
            <ShieldCheck size={16} /><span>Quản trị</span>
          </a>}
          <button className="icon-button" type="button" aria-label="Tìm kiếm phim"
            aria-expanded={onSearch ? undefined : searchOpen} aria-controls={searchOpen ? searchId : undefined}
            onClick={() => {
              setMenuOpen(false);
              if (onSearch) onSearch();
              else setSearchOpen((open) => !open);
            }}><Search size={18} /></button>
          <button className="icon-button notification-button" type="button"
            aria-label={notificationCount ? `Thông báo (${notificationCount})` : "Thông báo"}
            onClick={onNotifications || (() => window.alert("Không có thông báo chưa đọc."))}>
            <Bell size={18} />
            {notificationCount > 0 && <span className="notification-count">{notificationCount}</span>}
          </button>
          <a className="gold-tier" href="#uu-dai" onClick={(event) => {
            if (onGoldTier && isPlainClick(event)) {
              event.preventDefault();
              onGoldTier();
            } else followLink(event, "deals", "#uu-dai");
          }}><Crown size={14} /> GOLD TIER</a>
          <a className="avatar-button" href={accountHref} aria-label="Mở tài khoản cá nhân" onClick={(event) => {
            if (onAccount && isPlainClick(event)) {
              event.preventDefault();
              onAccount();
            }
          }}><UserRound size={18} /></a>
          <button className="icon-button menu-toggle" type="button" aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
            aria-expanded={menuOpen} aria-controls={menuId} onClick={() => {
              setSearchOpen(false);
              setMenuOpen((open) => !open);
            }}>{menuOpen ? <X size={22} /> : <Menu size={22} />}</button>
        </div>
      </div>

      {searchOpen && <div className="search-panel" id={searchId}>
        <form className="container search-inner" onSubmit={submitSearch}>
          <Search size={20} />
          <input type="search" aria-label="Tên phim cần tìm" placeholder="Tìm tên phim bạn muốn xem..."
            value={isInlineSearch ? searchValue : searchQuery}
            onChange={(event) => (onSearchChange || setSearchQuery)(event.target.value)} autoFocus />
          <button className="button button-gold" type="submit">Tìm phim</button>
          <button className="icon-button" type="button" aria-label="Đóng tìm kiếm"
            onClick={() => setSearchOpen(false)}><X size={18} /></button>
        </form>
      </div>}
    </header>
  );
}

const CINEMAS = [
  { id: 1, name: "NOVA Landmark 81", address: "Tầng B1, TTTM Vincom Landmark 81, TP. HCM" },
  { id: 2, name: "NOVA Westlake", address: "Tầng 4, Lotte Mall West Lake, Tây Hồ, Hà Nội" },
  { id: 3, name: "NOVA Vincom Bà Triệu", address: "Tầng 6, Tháp B, 191 Bà Triệu, Hai Bà Trưng, Hà Nội" },
];

export function SiteFooter({ onNavigate, onMembership, onPolicy, cinemas = CINEMAS }) {
  function handleNav(page, hash) {
    if (onNavigate) {
      onNavigate(page, hash);
    } else {
      window.location.hash = hash || `#${page}`;
    }
  }

  return (
    <footer className="site-footer" id="lien-he">
      <div className="container">
        <div className="footer-grid">
          {/* CỘT 1: THƯƠNG HIỆU */}
          <div className="footer-brand">
            <div className="footer-brand-header">
              <span className="footer-brand-symbol">
                <img
                  src="/nova-icon.png"
                  alt="NOVA CINEMA"
                  className="footer-brand-img"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              </span>
              <div className="footer-brand-title">
                <span>NOVA</span>
                <span>CINEMA</span>
              </div>
            </div>

            <p>
              Đẳng cấp điện ảnh thượng lưu. Tận hưởng không gian trình chiếu
              IMAX Laser, Dolby Atmos chuẩn quốc tế cùng đặc quyền ẩm thực VIP
              Lounge thượng hạng.
            </p>

            <div className="footer-badge">
              <BadgeCheck size={18} className="footer-badge-icon" />
              <span>Chứng nhận tiêu chuẩn rạp VIP 2025</span>
            </div>
          </div>

          {/* CỘT 2: KHÁM PHÁ & ĐIỀU KHOẢN */}
          <div className="footer-column">
            <h3>KHÁM PHÁ & ĐIỀU KHOẢN</h3>
            <a
              href="#gioi-thieu"
              onClick={(e) => {
                e.preventDefault();
                handleNav("about", "#gioi-thieu");
              }}
            >
              Về chúng tôi
            </a>
            <a
              href="#uu-dai"
              onClick={(e) => {
                e.preventDefault();
                if (onMembership) onMembership();
                else handleNav("home", "#uu-dai");
              }}
            >
              Quy định thành viên VIP
            </a>
            <button type="button" onClick={() => {
              const message = "NOVA Cinema cam kết bảo mật tuyệt đối thông tin khách hàng và thanh toán theo chuẩn quốc tế PCI-DSS.";
              if (onPolicy) onPolicy("privacy", "Chính sách bảo mật", message);
              else window.alert(message);
            }}>Chính sách bảo mật</button>
            <button type="button" onClick={() => {
              const message = "Quy định về việc đặt vé, đổi trả vé và sử dụng dịch vụ tại hệ thống rạp NOVA Cinema.";
              if (onPolicy) onPolicy("terms", "Điều khoản dịch vụ", message);
              else window.alert(message);
            }}>Điều khoản dịch vụ</button>
          </div>

          {/* CỘT 3: HỆ THỐNG CỤM RẠP NOVA */}
          <div className="footer-column">
            <h3>HỆ THỐNG CỤM RẠP NOVA</h3>

            {cinemas.map(({ id, name, address }) => (
              <div className="cinema-address" key={id}>
                <strong>{name}</strong>
                <span>{address}</span>
              </div>
            ))}
            {!cinemas.length && <span className="muted">Thông tin rạp đang được cập nhật.</span>}
          </div>

          {/* CỘT 4: LIÊN HỆ & HỖ TRỢ */}
          <div className="footer-column">
            <h3>LIÊN HỆ & HỖ TRỢ</h3>

            <div className="footer-contact-item">
              <Phone size={18} className="footer-contact-icon" />
              <div className="footer-contact-text">
                <span className="contact-label">Hotline Chăm sóc VIP (24/7)</span>
                <strong className="contact-phone">1900 6868</strong>
              </div>
            </div>

            <div className="footer-contact-item">
              <Mail size={18} className="footer-contact-icon" />
              <span className="contact-value">contact@novacinema.vn</span>
            </div>

            <div className="footer-contact-item">
              <Clock size={18} className="footer-contact-icon" />
              <span className="contact-value">08:00 - 24:00 hàng ngày</span>
            </div>
          </div>
        </div>

        {/* BOTTOM COPYRIGHT BAR */}
        <div className="footer-bottom">
          <p>© 2025 NOVA CINEMA JSC. All rights reserved. Trải nghiệm điện ảnh chuẩn Hoàng gia.</p>

          <div className="footer-safe-payment">
            <span>Thanh toán an toàn:</span>
            <div className="payment-mini-icons">
              <CreditCard size={18} title="Thẻ tín dụng / Ghi nợ" />
              <Wallet size={18} title="Ví điện tử" />
              <QrCode size={18} title="VietQR / Chuyển khoản" />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

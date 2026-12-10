import { useRef, useState } from 'react';
import {
  Armchair, AudioLines, Ban, Building2, Check, ChevronRight, Clapperboard, Eye,
  Crosshair, MapPin, Maximize, Minus, Plus, RefreshCw, Save, ScanLine, Search, Sparkles, Thermometer, Wrench,
} from 'lucide-react';
import './admin-rooms.css';

const formats = ['IMAX Laser', 'Dolby Atmos', 'VIP Gold', 'ScreenX 270°'];
const seedRooms = [
  { id: '01', name: 'IMAX Laser Grand', format: formats[0], rows: 10, columns: 20 },
  { id: '02', name: 'Dolby Atmos Premium', format: formats[1], rows: 9, columns: 12 },
  { id: '03', name: 'VIP Gold Class Lounge', format: formats[2], rows: 6, columns: 8 },
  { id: '04', name: 'ScreenX Panoramic', format: formats[3], rows: 10, columns: 12 },
  { id: '05', name: 'IMAX Laser Studio', format: formats[0], rows: 10, columns: 16 },
  { id: '06', name: 'Dolby Atmos Studio', format: formats[1], rows: 8, columns: 12 },
  { id: '07', name: 'NOVA Gold Lounge', format: formats[2], rows: 6, columns: 8 },
  { id: '08', name: 'ScreenX Studio', format: formats[3], rows: 8, columns: 12 },
];
const roomSpecs = {
  [formats[0]]: ['Màn hình cong 22 m', 'Laser kép 4K', 'Âm thanh IMAX'],
  [formats[1]]: ['Màn bạc 18 m', 'Máy chiếu Laser 4K', 'Dolby Atmos'],
  [formats[2]]: ['Ghế da ngả lưng', 'Màn chiếu 4K', 'Gold Lounge'],
  [formats[3]]: ['Màn chiếu ba mặt', 'Góc chiếu 270°', 'Âm thanh vòm'],
};
const types = {
  standard: { label: 'Standard', price: 110000 },
  vip: { label: 'VIP Prime', price: 150000 },
  sweet: { label: 'Sweetbox', price: 260000 },
};
const tools = [
  ['select', 'Chọn ghế', Armchair], ['row', 'Chọn cả hàng', ScanLine],
  ['locked', 'Tạm khóa', Ban], ['maintenance', 'Bảo trì', Wrench],
];
const statusNames = { normal: 'Bình thường', locked: 'Tạm khóa', maintenance: 'Bảo trì' };
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const emptyDraft = { name: '', format: formats[0] };

function getSeats(room) {
  const hallOne = room.id === '01' && room.rows === 10 && room.columns === 20;
  return Array.from({ length: room.rows }, (_, row) =>
    Array.from({ length: hallOne && row === 9 ? 8 : room.columns }, (_, column) => {
      const id = (hallOne ? 'ABCDEFGHKM'[row] : String.fromCharCode(65 + row)) + (column + 1);
      const vipStart = hallOne ? 3 : Math.floor(room.rows / 2);
      const type = row === room.rows - 1 ? 'sweet' : row >= vipStart && (!hallOne || row < 8) ? 'vip' : 'standard';
      const edit = room.edits?.[id];
      return {
        id,
        type: Object.hasOwn(types, edit?.type) ? edit.type : type,
        status: Object.hasOwn(statusNames, edit?.status) ? edit.status
          : hallOne && ['F9', 'F10'].includes(id) ? 'maintenance' : 'normal',
      };
    }),
  );
}

function loadRooms(key) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key));
    if (Array.isArray(saved) && saved.length && saved.every(room =>
      room && typeof room.id === 'string' && typeof room.name === 'string' && formats.includes(room.format)
      && Number.isInteger(room.rows) && room.rows >= 3 && room.rows <= 16
      && Number.isInteger(room.columns) && room.columns >= 4 && room.columns <= 20,
    )) return saved;
  } catch {
    // The demo still works when browser storage is unavailable.
  }
  return seedRooms;
}

export default function AdminRooms({ userId, query, setQuery }) {
  const storageKey = `nova.ad03.demo.v1.${userId ?? 'admin'}`;
  const [rooms, setRooms] = useState(() => loadRooms(storageKey));
  const [roomId, setRoomId] = useState(() => rooms[0].id);
  const [filter, setFilter] = useState('');
  const [tool, setTool] = useState('select');
  const [selected, setSelected] = useState(() => rooms[0].rows >= 6 && rooms[0].columns >= 12 ? ['F12'] : []);
  const [zoom, setZoom] = useState(100);
  const [angled, setAngled] = useState(false);
  const [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState(null);
  const mapRef = useRef(null);
  const scrollRef = useRef(null);

  const room = rooms.find(item => item.id === roomId) ?? rooms[0];
  const seats = getSeats(room);
  const totals = rooms.flatMap(item => getSeats(item).flat());
  const countByType = Object.keys(types).map(type => totals.filter(seat => seat.type === type).length);
  const vip = countByType[1] + countByType[2];
  const unavailable = totals.filter(seat => seat.status !== 'normal').length;
  const roomFormatCounts = formats.map(format => rooms.filter(item => item.format === format).length);
  const available = seats.flat().filter(seat => seat.status === 'normal').length;
  const visibleRooms = rooms.filter(item =>
    (!filter || item.format === filter) && (item.name + ' ' + item.format + ' Hall ' + item.id)
      .toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')),
  );
  const activeSeat = seats.flat().find(seat => seat.id === selected[0]);
  const referenceHall = room.id === '01' && room.rows === 10 && room.columns === 20;
  const seatCount = item => getSeats(item).reduce((sum, row) => sum + row.length, 0);

  function selectRoom(id) {
    setRoomId(id);
    setSelected([]);
  }

  function editSeats(ids, fields) {
    setRooms(current => current.map(item => {
      if (item.id !== room.id) return item;
      const edits = { ...item.edits };
      for (const id of ids) edits[id] = { ...edits[id], ...fields };
      return { ...item, edits };
    }));
    setDirty(true);
    setNotice('');
  }

  function pickSeat(seat, row) {
    if (tool === 'row') {
      setSelected(row.map(item => item.id));
      return;
    }
    setSelected([seat.id]);
    if (tool === 'locked' || tool === 'maintenance') editSeats([seat.id], { status: tool });
  }

  function saveLayout() {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(rooms));
      setDirty(false);
      setNotice('Đã lưu sơ đồ mẫu trên trình duyệt này.');
    } catch {
      setNotice('Trình duyệt không cho phép lưu sơ đồ.');
    }
  }

  function reloadLayout() {
    if (dirty && !window.confirm('Bỏ các thay đổi sơ đồ chưa lưu?')) return;
    const saved = loadRooms(storageKey);
    setRooms(saved);
    selectRoom(saved[0].id);
    setFilter('');
    setQuery('');
    setDirty(false);
    setNotice('Đã tải lại sơ đồ mẫu.');
  }

  function addRoom(event) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) return;
    const id = String(Math.max(...rooms.map(item => Number(item.id) || 0)) + 1).padStart(2, '0');
    setRooms(current => [...current, { id, name, format: draft.format, rows: 8, columns: 12 }]);
    setDraft(null);
    setQuery('');
    setFilter('');
    selectRoom(id);
    setDirty(true);
    setNotice('');
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === mapRef.current) await document.exitFullscreen();
      else await mapRef.current.requestFullscreen();
    } catch {
      setNotice('Trình duyệt không mở được sơ đồ toàn màn hình.');
    }
  }

  function centerLayout() {
    const viewport = scrollRef.current;
    if (!viewport) return;
    viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
  }

  return <div className="nova-room-management">
    <nav className="ad03-breadcrumb" aria-label="Vị trí trang">
      <a href="#admin">Bảng điều khiển</a><ChevronRight size={13} />
      <span>Quản lý rạp & Kỹ thuật</span><ChevronRight size={13} />
      <strong aria-current="page">Quản lý phòng chiếu & Sơ đồ ghế</strong>
    </nav>
    <div className="ad03-heading">
      <div>
        <h1>Quản lý phòng chiếu & Sơ đồ ghế</h1>
        <div className="ad03-heading-tags">
          <span className="ad03-demo-tag">● CẤU HÌNH DEMO</span>
          <span><MapPin size={12} /> NOVA Landmark 81</span>
        </div>
        <p className="ad03-muted">Chỉnh sơ đồ chỗ ngồi, phân hạng ghế và trạng thái bảo trì.</p>
      </div>
      <div className="ad03-actions">
        <button type="button" className="tv4-secondary" onClick={() => setDraft({ ...emptyDraft })}><Plus size={16} /> Thêm phòng mới</button>
        <button type="button" className="tv4-secondary" onClick={reloadLayout}><RefreshCw size={16} /> Tải lại</button>
        <button type="button" className="tv4-secondary" aria-pressed={angled} onClick={() => setAngled(!angled)}><Eye size={16} /> Góc nhìn ghế</button>
        <button type="button" className="tv4-button" onClick={saveLayout} disabled={!dirty}><Save size={16} /> Lưu sơ đồ ghế</button>
      </div>
    </div>
    {notice && <p className="ad03-notice" role="status">{notice}</p>}
    {draft && <form className="ad03-panel ad03-room-form" onSubmit={addRoom}>
      <label htmlFor="ad03-new-name">Tên phòng
        <input id="ad03-new-name" required maxLength={60} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
      </label>
      <label htmlFor="ad03-new-format">Công nghệ chiếu
        <select id="ad03-new-format" value={draft.format} onChange={event => setDraft({ ...draft, format: event.target.value })}>
          {formats.map(format => <option key={format}>{format}</option>)}
        </select>
      </label>
      <button className="tv4-button">Thêm phòng</button>
      <button type="button" className="tv4-secondary" onClick={() => setDraft(null)}>Hủy</button>
    </form>}

    <div className="ad03-stats">
      {[
        ['Tổng số phòng chiếu', String(rooms.length).padStart(2, '0'), Building2,
          [`${roomFormatCounts[0]} IMAX Laser`, `${roomFormatCounts[1]} Dolby Atmos`], 100],
        ['Tổng công suất ghế', totals.length.toLocaleString('vi-VN'), Armchair,
          [`${totals.length - unavailable} khả dụng`, `${unavailable} khóa / bảo trì`], 100 * (totals.length - unavailable) / totals.length],
        ['Cơ cấu phân hạng ghế', `VIP ${Math.round(vip * 100 / totals.length)}%`, Sparkles,
          Object.values(types).map((type, index) => `${type.label} ${Math.round(countByType[index] * 100 / totals.length)}%`), 100 * vip / totals.length],
        ['Chuẩn kỹ thuật phòng', `${roomFormatCounts[0]} IMAX`, Clapperboard,
          [`${roomFormatCounts[2]} VIP Gold`, `${roomFormatCounts[3]} ScreenX`], 100 * roomFormatCounts[0] / rooms.length],
      ].map(([label, value, Icon, details, percent]) => <article className="ad03-panel" key={label}>
        <div><span>{label}</span><Icon size={19} aria-hidden="true" /></div>
        <strong>{value}</strong>
        <div className="ad03-stat-notes">{details.map(item => <span key={item}>{item}</span>)}</div>
        <div className="ad03-meter" aria-hidden="true"><i style={{ width: `${percent}%` }} /></div>
      </article>)}
    </div>

    <div className="ad03-layout">
      <aside className="ad03-rooms" aria-label="Danh sách phòng chiếu">
        <div className="ad03-panel ad03-room-controls">
        <div className="ad03-room-heading"><h2>Danh sách phòng chiếu</h2><small>{rooms.length} Phòng</small></div>
        <label className="ad03-search"><Search size={16} /><input aria-label="Tìm phòng chiếu" placeholder="Tìm phòng chiếu..." value={query} onChange={event => setQuery(event.target.value)} /></label>
        <div className="ad03-room-filters" aria-label="Lọc theo công nghệ chiếu">
          <button type="button" aria-pressed={!filter} onClick={() => setFilter('')}>Tất cả ({rooms.length})</button>
          {formats.map((format, index) => <button type="button" key={format} aria-pressed={filter === format} onClick={() => setFilter(format)}>{format} ({roomFormatCounts[index]})</button>)}
        </div>
        </div>
        <div className="ad03-room-list">
          {visibleRooms.map(item => <button type="button" key={item.id} className="ad03-room" aria-pressed={item.id === room.id} onClick={() => selectRoom(item.id)}>
            <div className="ad03-room-meta"><small>HALL {item.id}</small><small>{item.format}</small><small>● Mẫu</small></div>
            <strong>{item.name}</strong>
            <div className="ad03-room-specs">
              <span><Clapperboard size={13} /> {roomSpecs[item.format][0]}</span>
              <span><Armchair size={13} /> {seatCount(item)} ghế</span>
              <span><Eye size={13} /> {roomSpecs[item.format][1]}</span>
              <span><AudioLines size={13} /> {roomSpecs[item.format][2]}</span>
            </div>
          </button>)}
          {!visibleRooms.length && <p>Không tìm thấy phòng phù hợp.</p>}
        </div>
        <button type="button" className="tv4-secondary ad03-add-room" onClick={() => { setDraft({ ...emptyDraft }); window.scrollTo({ top: 0, behavior: 'instant' }); }}><Plus size={15} /> Thêm phòng chiếu phụ</button>
      </aside>

      <div className="ad03-map-column">
      <section className="ad03-panel ad03-map" aria-label="Sơ đồ ghế" ref={mapRef}>
        <div className="ad03-toolbar">
          <div className="ad03-tool-group">
          {tools.map(([id, label, Icon]) => <button type="button" key={id} aria-pressed={tool === id} onClick={() => setTool(id)}><Icon size={15} /> {label}</button>)}
          </div>
          <div className="ad03-zoom">
            <div className="ad03-zoom-group">
              <button type="button" aria-label="Thu nhỏ" onClick={() => setZoom(value => Math.max(70, value - 10))}><Minus size={15} /></button>
              <button className="ad03-zoom-value" type="button" aria-label="Đặt lại mức thu phóng" onClick={() => setZoom(100)}>{zoom}%</button>
              <button type="button" aria-label="Phóng to" onClick={() => setZoom(value => Math.min(150, value + 10))}><Plus size={15} /></button>
            </div>
            <button type="button" aria-label="Căn giữa sơ đồ" title="Căn giữa sơ đồ" onClick={centerLayout}><Crosshair size={15} /></button>
            <button type="button" aria-label="Đổi chế độ toàn màn hình" title="Toàn màn hình" onClick={toggleFullscreen}><Maximize size={15} /></button>
          </div>
        </div>
        <div className="ad03-map-info">
          <div className="ad03-legend">
            <span className="ad03-legend-label">GÁN LOẠI GHẾ</span>
            {Object.entries(types).map(([id, type]) => <button type="button" key={id} disabled={!selected.length} onClick={() => editSeats(selected, { type: id })}>
              <i className={`ad03-key ad03-${id}`} /> {type.label} {money.format(type.price)}{id === 'sweet' ? '/cặp' : ''}
            </button>)}
            <span><Wrench size={12} /> Bảo trì / Khóa</span>
          </div>
          <div className="ad03-map-caption">
            <span>Đang chọn: Hall {room.id} ({room.format}) · {available} vị trí khả dụng</span>
          </div>
        </div>
        <div className="ad03-auditorium" ref={scrollRef} tabIndex={0} role="region" aria-label="Sơ đồ ghế có thể cuộn ngang">
          <div className={`ad03-stage${angled ? ' is-angled' : ''}`} style={{ '--seat-scale': zoom / 100 }}>
            <div className="ad03-screen"><Clapperboard size={14} /> Màn hình chiếu · {room.format} · {roomSpecs[room.format][0]}</div>
            <div className="ad03-doors"><span>LỐI VÀO CHÍNH (DOOR A)</span><span>CỬA THOÁT HIỂM (EXIT 01)</span></div>
            {seats.map((row, rowIndex) => <div key={row[0].id}>
              {rowIndex === (referenceHall ? 3 : Math.floor(seats.length / 2)) && <div className="ad03-vip-zone">◇ VIP PRIME SWEET ZONE ◇</div>}
              <div className="ad03-seat-row">
              <span>{row[0].id[0]}</span>
              {row.map((seat, index) => <button type="button" key={seat.id} className={`ad03-seat ad03-${seat.type} ad03-${seat.status}${(referenceHall && row.length === 20 ? index === 6 || index === 14 : seat.type !== 'sweet' && index === Math.floor(row.length / 2)) ? ' ad03-aisle' : ''}`}
                aria-pressed={selected.includes(seat.id)}
                aria-label={`Ghế ${seat.id}, ${types[seat.type].label}, ${statusNames[seat.status]}`}
                title={`${seat.id} · ${types[seat.type].label}`}
                onClick={() => pickSeat(seat, row)}>
                {selected.includes(seat.id) ? <Check size={13} /> : seat.status === 'maintenance' ? <Wrench size={11} /> : seat.status === 'locked' ? <Ban size={11} /> : seat.type === 'sweet' ? '· ·' : null}
              </button>)}
              <span>{row[0].id[0]}</span>
              </div>
            </div>)}
            <p className="ad03-booth">BUỒNG MÁY CHIẾU {room.format.toUpperCase()}</p>
          </div>
        </div>
        <div className="ad03-seat-details">
          {activeSeat ? <>
            <div className="ad03-seat-summary"><span className="ad03-seat-badge"><small>GHẾ</small>{selected.length === 1 ? activeSeat.id : selected.length}</span>
              <div><h2>{selected.length === 1 ? `Ghế ${activeSeat.id} · ${types[activeSeat.type].label}` : `${selected.length} ghế được chọn`}</h2>
                {selected.length === 1 && <p>Giá niêm yết <strong>{money.format(types[activeSeat.type].price)}</strong> · {statusNames[activeSeat.status]}</p>}
              </div>
            </div>
            <div className="ad03-actions">
              <select aria-label="Phân hạng ghế đã chọn" value={selected.length === 1 ? activeSeat.type : ''} onChange={event => {
                if (event.target.value) editSeats(selected, { type: event.target.value });
              }}>
                {selected.length > 1 && <option value="">Gán loại ghế</option>}
                {Object.entries(types).map(([id, type]) => <option key={id} value={id}>{type.label}</option>)}
              </select>
              <div className="ad03-status-group" aria-label="Trạng thái ghế">
                {Object.entries(statusNames).map(([status, label]) => <button type="button" key={status}
                  aria-pressed={selected.length === 1 && activeSeat.status === status}
                  onClick={() => editSeats(selected, { status })}>{label}</button>)}
              </div>
            </div>
          </> : <p>Chọn ghế để xem giá, đổi loại hoặc cập nhật trạng thái.</p>}
        </div>
      </section>
      <div className="ad03-tech">
        {[
          ['Hiệu chuẩn máy chiếu', roomSpecs[room.format][1], Clapperboard],
          ['Âm thanh phòng chiếu', roomSpecs[room.format][2], AudioLines],
          ['Môi trường phòng chiếu', '21,5 °C · 52% RH', Thermometer],
        ].map(([label, value, Icon]) => <article className="ad03-panel" key={label}>
          <header><span>{label}</span><Icon size={15} /></header>
          <strong>{value}</strong>
          <small>Thông số minh họa</small>
          <div className="ad03-meter" aria-hidden="true"><i style={{ width: '88%' }} /></div>
        </article>)}
      </div>
      </div>
    </div>
  </div>;
}

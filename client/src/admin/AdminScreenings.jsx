import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Clapperboard, Clock3, Film, Plus, RefreshCw, Search, ShieldCheck, Ticket, X } from 'lucide-react';
import { adminApi, queryString, useAdminData } from './adminApi.js';
import './admin-screenings.css';

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const filmStatus = { now_showing: 'Đang chiếu', coming_soon: 'Sắp chiếu', ended: 'Đã kết thúc' };
const today = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const clock = timestamp => timestamp.slice(11, 16);
const sameId = (a, b) => String(a) === String(b);
const blankOptions = { cinemas: [], rooms: [], movies: [] };

function RequestState({ state }) {
  if (state.error) return <p className="sched-alert" role="alert">{state.error}{state.auth && <> · <a href="#dang-nhap">Đăng nhập lại</a></>}</p>;
  if (state.loading && !state.data) return <p role="status">Đang tải dữ liệu…</p>;
  return null;
}

export function AdminFilmLibrary() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const state = useAdminData('/screening-options');
  const movies = (state.data?.movies ?? []).filter(movie =>
    (!status || movie.status === status)
    && movie.title.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')),
  );
  return <div className="nova-screenings">
    <div className="sched-heading">
      <div><p className="sched-crumb">NOVA Command › Điều hành rạp › AD02</p><h1>Kho phim & Suất chiếu</h1><p>Tra cứu phim và mở lịch chiếu theo từng tác phẩm.</p></div>
      <a className="tv4-button" href="#admin/ad04"><CalendarDays size={17} /> Quản lý lịch chiếu</a>
    </div>
    <section className="sched-panel">
      <div className="sched-filters">
        <label>Tìm phim<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nhập tên phim…" /></label>
        <label>Trạng thái<select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">Tất cả phim</option>
          {Object.entries(filmStatus).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>
      <RequestState state={state} />
      {state.data && (movies.length ? <div className="sched-film-grid">
        {movies.map(movie => <article className="sched-film" key={movie.id}>
          <div className="sched-poster"><Film size={24} aria-hidden="true" />
            {movie.poster && <img alt="" loading="lazy" src={movie.poster} onError={event => { event.currentTarget.hidden = true; }} />}
          </div>
          <div><span className="sched-chip">{filmStatus[movie.status] ?? movie.status}</span>
            <h2>{movie.title}</h2><p>{movie.genre} · {movie.duration} phút {movie.ageRating && '· ' + movie.ageRating}</p>
            <a href={'#admin/ad04/' + encodeURIComponent(movie.id)}>Xem lịch chiếu →</a>
          </div>
        </article>)}
      </div> : <p>Không tìm thấy phim phù hợp.</p>)}
    </section>
  </div>;
}

function movieFromHash() {
  try { return decodeURIComponent(window.location.hash.split('/')[2] || ''); }
  catch { return ''; }
}

function findConflicts(shows) {
  const pairs = [];
  const byRoom = new Map();
  for (const show of shows) {
    const others = byRoom.get(show.roomId) ?? [];
    const start = Date.parse(show.startsAt + 'Z');
    for (const earlier of others) {
      if (Date.parse(earlier.endsAt + 'Z') + 15 * 60000 > start) pairs.push([earlier, show]);
    }
    others.push(show);
    byRoom.set(show.roomId, others);
  }
  return pairs;
}

function Timeline({ day, rooms, shows, conflictIds }) {
  const mins = value => (Date.parse(value + 'Z') - Date.parse(day + 'T00:00:00Z')) / 60000;
  const start = Math.min(480, ...shows.map(show => Math.max(0, Math.floor(mins(show.startsAt) / 60) * 60)));
  const end = Math.max(1440, ...shows.map(show => Math.ceil(mins(show.endsAt) / 60) * 60));
  const ticks = Array.from({ length: (end - start) / 60 }, (_, index) => start + index * 60);
  const percent = minutes => 100 * (minutes - start) / (end - start);
  return <div className="sched-overflow" tabIndex={0} role="region" aria-label="Trục lịch chiếu cuộn ngang">
    <div className="sched-timeline" style={{ '--timeline-width': ticks.length * 63 + 'px', '--hours': ticks.length }}>
      <div className="sched-timeline-row"><strong>Phòng chiếu</strong>
        <div className="sched-hours">{ticks.map(minute => <span key={minute}>{String(Math.floor(minute / 60) % 24).padStart(2, '0')}:00</span>)}</div>
      </div>
      {rooms.map(room => <div className="sched-timeline-row" key={room.id}>
        <div><strong>{room.name}</strong><small>{room.capacity} ghế</small></div>
        <div className="sched-track">
          {shows.filter(show => sameId(show.roomId, room.id)).map(show => {
            const left = percent(Math.max(start, mins(show.startsAt)));
            const right = percent(mins(show.endsAt));
            const fill = show.seats ? show.booked / show.seats : 0;
            const tone = conflictIds.has(show.id) ? 'conflict' : fill >= 1 ? 'full' : fill >= .8 ? 'busy' : 'open';
            return <button type="button" key={show.id} className={'sched-slot is-' + tone}
              style={{ left: left + '%', width: Math.max(0, right - left) + '%' }}
              title={show.title + ' · ' + clock(show.startsAt) + ' – ' + clock(show.endsAt)}
              onClick={() => document.getElementById('sched-row-' + show.id)?.focus()}>
              <strong>{show.title}</strong><span>{clock(show.startsAt)} – {clock(show.endsAt)}</span>
              <small>{show.booked}/{show.seats} vé · {show.format}</small>
            </button>;
          })}
        </div>
      </div>)}
    </div>
  </div>;
}

export default function AdminScreenings() {
  const [draft, setDraft] = useState(() => ({ cinemaId: '', roomId: '', date: today(), movieId: movieFromHash() }));
  const [applied, setApplied] = useState(draft);
  const [refresh, setRefresh] = useState(0);
  const [scanned, setScanned] = useState(false);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const options = useAdminData('/screening-options', refresh);
  const { cinemas, rooms, movies } = options.data ?? blankOptions;
  const cinemaId = applied.cinemaId || String(cinemas[0]?.id ?? '');
  const chosenRooms = rooms.filter(room => sameId(room.cinemaId, cinemaId));
  const state = useAdminData(cinemaId ? '/screenings?' + queryString({ date: applied.date, cinemaId }) : '/screening-options', refresh);
  const loadedShows = Array.isArray(state.data);
  const allShows = loadedShows ? state.data : [];
  const matchesRoom = show => !applied.roomId || sameId(show.roomId, applied.roomId);
  const shownRooms = chosenRooms.filter(room => !applied.roomId || sameId(room.id, applied.roomId));
  const shown = allShows.filter(show => matchesRoom(show) && (!applied.movieId || show.movieId === applied.movieId));
  const active = shown.filter(show => show.status === 'scheduled');
  const conflicts = findConflicts(allShows.filter(show => matchesRoom(show) && show.status === 'scheduled'));
  const conflictIds = new Set(conflicts.flat().map(show => show.id));
  const prime = active.filter(show => show.startsAt.startsWith(applied.date) && clock(show.startsAt) >= '18:30' && clock(show.startsAt) < '22:30').length;
  const sold = active.reduce((count, show) => count + Number(show.booked), 0);
  const seats = active.reduce((count, show) => count + Number(show.seats), 0);

  useEffect(() => {
    function syncFilm() {
      if (!window.location.hash.startsWith('#admin/ad04')) return;
      const movieId = movieFromHash();
      setDraft(current => ({ ...current, movieId }));
      setApplied(current => ({ ...current, movieId }));
    }
    window.addEventListener('hashchange', syncFilm);
    return () => window.removeEventListener('hashchange', syncFilm);
  }, []);

  function openForm() {
    setError('');
    setForm({ cinemaId, roomId: applied.roomId || String(chosenRooms[0]?.id ?? ''), date: applied.date < today() ? today() : applied.date, time: '',
      movieId: movies.some(movie => movie.id === applied.movieId && movie.status !== 'ended') ? applied.movieId : '', price: '', format: '2D' });
  }

  function setField(event) {
    const { name, value } = event.target;
    setForm(current => ({ ...current, [name]: value, ...(name === 'cinemaId' && { roomId: '' }) }));
  }

  async function create(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { id, seats: count } = await adminApi('/screenings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, price: Number(form.price) }),
      });
      const next = { cinemaId: form.cinemaId, roomId: form.roomId, movieId: '', date: form.date };
      setDraft(next);
      setApplied(next);
      setRefresh(value => value + 1);
      setScanned(false);
      setForm(null);
      setNotice('Đã tạo suất #' + id + ' cùng ' + count + ' ghế.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function updateFilter(patch) {
    const next = { ...draft, ...patch };
    setDraft(next);
    setApplied(next);
    setScanned(false);
  }

  return <div className="nova-screenings">
    <div className="sched-heading">
      <div><p className="sched-crumb">NOVA Command › Điều hành rạp › AD04</p><h1>Quản lý Lịch chiếu & Suất chiếu rạp</h1>
        <p>Điều phối lịch theo phòng, kiểm tra trùng giờ và giá vé.</p></div>
      <div className="sched-actions">
        <button type="button" className="tv4-secondary" onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} /> Tải lại</button>
        <button type="button" className="tv4-secondary" disabled={!loadedShows} onClick={() => setScanned(true)}><ShieldCheck size={16} /> Quét xung đột</button>
        <button type="button" className="tv4-button" disabled={!chosenRooms.length} onClick={openForm}><Plus size={17} /> Tạo suất chiếu mới</button>
      </div>
    </div>
    <RequestState state={options} />
    <form className="sched-panel sched-filters" onSubmit={event => { event.preventDefault(); setApplied(draft); setScanned(false); }}>
      <label>Cụm rạp<select value={draft.cinemaId || String(cinemas[0]?.id ?? '')}
        onChange={event => updateFilter({ cinemaId: event.target.value, roomId: '' })}>
        {!cinemas.length && <option value="">Chưa có cụm rạp</option>}
        {cinemas.map(cinema => <option key={cinema.id} value={cinema.id}>{cinema.name}</option>)}
      </select></label>
      <label>Phòng chiếu<select value={draft.roomId} onChange={event => updateFilter({ roomId: event.target.value })}>
        <option value="">Tất cả phòng</option>
        {rooms.filter(room => sameId(room.cinemaId, draft.cinemaId || cinemas[0]?.id)).map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
      </select></label>
      <label>Ngày khai thác<input required type="date" value={draft.date} onChange={event => updateFilter({ date: event.target.value })} /></label>
      <label>Phim<select value={draft.movieId} onChange={event => updateFilter({ movieId: event.target.value })}>
        <option value="">Tất cả phim</option>
        {movies.map(movie => <option key={movie.id} value={movie.id}>{movie.title}</option>)}
      </select></label>
      <button className="tv4-button"><Search size={16} /> Lọc kết quả</button>
    </form>
    {notice && <p className="sched-notice" role="status">{notice}</p>}
    {cinemaId && <RequestState state={state} />}
    {loadedShows && <>
      <section className="sched-guard sched-panel" aria-label="Kiểm soát xung đột">
        <div><h2><ShieldCheck size={19} /> Kiểm soát xung đột phòng chiếu</h2><p>Giữ tối thiểu 15 phút dọn phòng giữa hai suất liên tiếp.</p></div>
        <span>{conflicts.length} cặp xung đột</span><span>{prime} suất giờ cao điểm</span>
      </section>
      {scanned && <section className="sched-panel" role="status">
        {conflicts.length ? <ul>{conflicts.map(([a, b]) => <li key={a.id + '-' + b.id}>
          {shownRooms.find(room => sameId(room.id, a.roomId))?.name} · {a.title} {clock(a.startsAt)} và {b.title} {clock(b.startsAt)}
        </li>)}</ul> : <p>Không phát hiện xung đột trong phòng và ngày đã chọn.</p>}
      </section>}
      <div className="sched-stats">
        {[[CalendarDays, 'Suất đang xếp', active.length], [Clapperboard, 'Phòng theo bộ lọc', shownRooms.length],
          [Clock3, 'Suất giờ cao điểm', prime], [Ticket, 'Ghế đã bán', seats ? sold + '/' + seats : '0'],
        ].map(([Icon, label, value]) => <article className="sched-panel" key={label}><span>{label}<Icon size={17} /></span><strong>{value}</strong></article>)}
      </div>
      <section className="sched-panel">
        <div className="sched-section-title"><h2>Lịch chiếu trực quan toàn rạp</h2><p>Giờ Việt Nam · Kéo ngang để xem các khung giờ</p></div>
        <div className="sched-legend"><span className="is-open">Đang bán</span><span className="is-busy">Sắp kín chỗ</span><span className="is-full">Kín vé</span><span className="is-conflict">Xung đột</span></div>
        {shownRooms.length ? <Timeline day={applied.date} rooms={shownRooms} shows={active} conflictIds={conflictIds} /> : <p>Không có phòng phù hợp.</p>}
      </section>
      <section className="sched-panel"><div className="sched-section-title"><h2>Danh sách chi tiết suất chiếu</h2><span>{shown.length} suất</span></div>
        {shown.length ? <div className="sched-overflow">
          <table className="sched-table"><thead><tr>{['Phim', 'Phòng', 'Bắt đầu – kết thúc', 'Định dạng', 'Giá vé cơ sở', 'Ghế đã bán', 'Trạng thái'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{shown.map(show => <tr key={show.id} id={'sched-row-' + show.id} tabIndex={-1}>
              <td>{show.title}</td><td>{shownRooms.find(room => sameId(room.id, show.roomId))?.name}</td>
              <td>{clock(show.startsAt)} – {clock(show.endsAt)}{show.endsAt.slice(0, 10) > show.startsAt.slice(0, 10) ? ' (+1 ngày)' : ''}</td>
              <td>{show.format}</td><td>{money.format(show.price)}</td><td>{show.booked}/{show.seats}</td>
              <td>{show.status === 'cancelled' ? 'Đã hủy' : conflictIds.has(show.id) ? 'Xung đột' : 'Đã lên lịch'}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>Chưa có suất chiếu theo bộ lọc này.</p>}
      </section>
    </>}
    {form && <ShowtimeDrawer form={form} setField={setField} options={options.data ?? blankOptions}
      saving={saving} error={error} onSubmit={create} onClose={() => setForm(null)} />}
  </div>;
}

function ShowtimeDrawer({ form, setField, options, saving, error, onSubmit, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const { cinemas, rooms, movies } = options;
  const movie = movies.find(item => item.id === form.movieId);
  return <dialog ref={ref} className="nova-screenings sched-drawer" aria-labelledby="sched-form-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <header><div><p className="sched-crumb">LẬP LỊCH CHIẾU</p><h2 id="sched-form-title">Tạo suất chiếu mới</h2></div>
      <button type="button" className="tv4-secondary" disabled={saving} aria-label="Đóng" onClick={onClose}><X size={19} /></button></header>
    <form onSubmit={onSubmit}>
      <fieldset disabled={saving} className="sched-drawer-fields">
        <label className="sched-full">Phim<select name="movieId" required value={form.movieId} onChange={setField}>
          <option value="">Chọn phim</option>
          {movies.filter(item => item.status !== 'ended').map(item => <option key={item.id} value={item.id}>{item.title} ({item.duration} phút)</option>)}
        </select></label>
        {movie && <p className="sched-full">Thời lượng {movie.duration} phút. Giờ kết thúc được tính tự động.</p>}
        <label>Cụm rạp<select name="cinemaId" required value={form.cinemaId} onChange={setField}>
          {cinemas.map(cinema => <option key={cinema.id} value={cinema.id}>{cinema.name}</option>)}
        </select></label>
        <label>Phòng chiếu<select name="roomId" required value={form.roomId} onChange={setField}>
          <option value="">Chọn phòng</option>
          {rooms.filter(room => sameId(room.cinemaId, form.cinemaId)).map(room => <option key={room.id} value={room.id}>{room.name} ({room.capacity} ghế)</option>)}
        </select></label>
        <label>Ngày chiếu<input name="date" type="date" required min={today()} value={form.date} onChange={setField} /></label>
        <label>Giờ chiếu (Việt Nam)<input name="time" type="time" required value={form.time} onChange={setField} /></label>
        <label>Định dạng<select name="format" value={form.format} onChange={setField}>{['2D', '3D', 'IMAX'].map(format => <option key={format}>{format}</option>)}</select></label>
        <label>Giá vé cơ sở (₫)<input name="price" type="number" required min={0} max={1000000000} step={1} value={form.price} onChange={setField} /></label>
      </fieldset>
      <p>Ghế VIP cộng 20.000 ₫. Máy chủ kiểm tra khoảng dọn phòng 15 phút trước khi lưu.</p>
      {error && <p className="sched-alert" role="alert">{error}</p>}
      <div className="sched-actions"><button type="button" className="tv4-secondary" disabled={saving} onClick={onClose}>Hủy</button>
        <button className="tv4-button" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu suất chiếu'}</button></div>
    </form>
  </dialog>;
}

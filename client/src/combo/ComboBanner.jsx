import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';

const backgrounds = {
  all: ['combos', 'mirinda', 'combos-night', 'cheese', 'snacks'],
  combo: ['combos', 'combos-night'],
  popcorn: ['cheese', 'snacks'],
  drink: ['snacks', 'mirinda'],
};

function BannerImages({ category }) {
  const images = backgrounds[category];
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % images.length), 5000);
    return () => clearInterval(timer);
  }, [images]);

  return <div className="combo-feature-art" data-category={category} aria-hidden="true">
    {images.map((name, i) => (
      <img key={name} src={`/combo/menu-${name}.webp`} alt=""
        className={index === i ? 'active' : ''} data-image={name} />
    ))}
  </div>;
}

export default function ComboBanner({ category, onExplore }) {
  const isSnack = category === 'drink' || category === 'popcorn';
  return <section className="combo-feature" aria-label="Thực đơn nổi bật">
    <BannerImages key={category} category={category} />
    <div className="combo-feature-copy">
      <p className="combo-eyebrow">NOVA CINEMA · {isSnack ? 'Bắp rang và nước uống' : 'Combo NOVA'}</p>
      <h2>{isSnack
        ? <>Bắp giòn tan,<br /><span>nước mát lạnh.</span></>
        : <>Phim hay hơn<br />khi có <span>combo ngon.</span></>}</h2>
      <button type="button" className="combo-feature-link" onClick={() => onExplore(isSnack ? 'all' : 'combo')}>
        {isSnack ? 'Xem thực đơn' : 'Khám phá combo'} <ArrowRight size={16} />
      </button>
    </div>
  </section>;
}

/**
 * Altimeter and parallax. The page works without this script:
 * every altitude is also written in its own section.
 */
const header = document.querySelector('.site-header');
const altimeter = document.querySelector('#altimeter');
const stops = [...document.querySelectorAll('.stop')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const wholeNumber = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });

function formatAltitude(metres) {
  if (metres >= 1000) {
    return `${wholeNumber.format(metres / 1000)} km`;
  }
  const rounded = Math.round(metres);
  return `${rounded < 0 ? '−' : ''}${wholeNumber.format(Math.abs(rounded))} m`;
}

/** Interpolates on a logarithmic scale: the stops span nine orders of magnitude. */
function interpolateAltitude(from, to, progress) {
  const compress = (metres) => Math.sign(metres) * Math.log10(Math.abs(metres) + 1);
  const value = compress(from) + (compress(to) - compress(from)) * progress;
  return Math.sign(value) * (10 ** Math.abs(value) - 1);
}

function update() {
  const boxes = stops.map((stop) => stop.getBoundingClientRect());
  const current = Math.max(
    0,
    boxes.findLastIndex((box) => box.top <= 1),
  );
  const next = Math.min(current + 1, stops.length - 1);
  const progress = Math.min(1, Math.max(0, -boxes[current].top / boxes[current].height));
  const altitude = interpolateAltitude(
    Number(stops[current].dataset.metres),
    Number(stops[next].dataset.metres),
    progress,
  );

  altimeter.textContent = formatAltitude(altitude);
  header.classList.toggle('is-top', current === 0 && progress < 0.5);
  header.classList.toggle('is-dark', stops[current].dataset.sky === 'light' && progress < 0.45);

  if (!reducedMotion.matches) {
    stops.forEach((stop, index) => stop.style.setProperty('--drift', (boxes[index].top / innerHeight).toFixed(4)));
  }
}

let scheduled = false;
function schedule() {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      update();
    });
  }
}

addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', schedule);
update();

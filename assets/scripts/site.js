/**
 * Sounding line, altimeter and parallax. The page works without this script:
 * every altitude is also written in its own section.
 */
const sounding = document.querySelector('.sounding');
const altimeter = document.querySelector('#altimeter');
const stops = [...document.querySelectorAll('.scene')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const wholeNumber = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });

// Aviation altitudes read better in metres, so kilometres start above them.
const KILOMETRES_FROM = 20000;

// Beyond the Moon the numbers get too long to read at a glance.
const MILLIONS_FROM = 1e10;

function formatAltitude(metres) {
  if (metres >= MILLIONS_FROM) {
    return `${wholeNumber.format(metres / 1e9)} M km`;
  }
  if (metres >= KILOMETRES_FROM) {
    return `${wholeNumber.format(metres / 1000)} km`;
  }
  const rounded = Math.round(metres);
  return `${rounded < 0 ? '−' : ''}${wholeNumber.format(Math.abs(rounded))} m`;
}

/** Interpolates on a logarithmic scale: the stops span twelve orders of magnitude. */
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
  // The lead sinks from 12% to 52% of the screen over the whole journey.
  const journey = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
  sounding.style.setProperty('--depth', (0.12 + 0.4 * Math.min(1, Math.max(0, journey))).toFixed(4));
  sounding.classList.toggle('is-resting', journey > 0.94);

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

/** Shows the visitor's own record under each game. */
function showRecords() {
  for (const label of document.querySelectorAll('.record')) {
    let record = 0;
    try {
      record = Number(localStorage.getItem(`fathom:${label.dataset.game}:high-score`)) || 0;
    } catch {
      // Storage can be blocked: the page simply shows no records.
    }
    label.hidden = record <= 0;
    label.textContent = `Tu récord: ${wholeNumber.format(record)}`;
  }
}
addEventListener('pageshow', showRecords);

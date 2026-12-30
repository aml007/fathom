import { noticeLeft } from './fullscreen.js';
import { createMusic } from './music.js';

const byId = (id) => document.getElementById(id);
const RESUME_SECONDS = 2;

/** What surrounds a game while it changes state: countdown, music and menu buttons. */
export function createSession({ audio, song, font }) {
  const music = createMusic(audio, song);
  const levelName = byId('level').parentElement.querySelector('small').textContent;
  let previous = 'title';
  let hold = 0;

  function setMode(mode, level) {
    const isPlaying = mode === 'play';
    const pause = byId('pause-button');
    const restart = byId('restart-button');
    document.body.dataset.mode = mode;
    pause.disabled = !isPlaying && mode !== 'pause';
    pause.setAttribute('aria-pressed', String(mode === 'pause'));
    pause.setAttribute('aria-label', mode === 'pause' ? 'Seguir' : 'Pausa');
    restart.hidden = !(mode === 'pause' || (mode === 'over' && level > 1));
    restart.textContent = mode === 'over' ? `Continuar: ${levelName.toLowerCase()} ${level}` : 'Empezar de nuevo';
    if (isPlaying) {
      hold = Math.max(previous === 'pause' ? RESUME_SECONDS : 0, noticeLeft());
      if (previous !== 'pause') {
        music.rewind();
      }
      music.start();
    } else {
      hold = 0;
      music.stop();
    }
    previous = mode;
  }

  /** Counts down before the action. Returns whether the game has to wait. */
  function isHolding(dt) {
    hold = Math.max(0, hold - dt);
    return hold > 0;
  }

  function draw(ctx, width, height) {
    if (hold <= 0) {
      return;
    }
    ctx.save();
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = '#0b0a14';
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.font = `400 27px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.ceil(hold)), width / 2, height / 2 + 1);
    ctx.restore();
  }

  return { setMode, isHolding, draw, setTense: music.setTense };
}

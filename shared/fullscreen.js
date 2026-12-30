const NOTICE = 5000;
let clearAt = 0;

/** Seconds left until the browser takes its own full-screen notice away. */
export const noticeLeft = () => Math.max(0, (clearAt - performance.now()) / 1000);

/** Shows the button only where the browser can fill the screen. */
export function bindFullscreen(button, onChange) {
  if (!document.fullscreenEnabled) {
    return;
  }
  button.hidden = false;
  button.addEventListener('click', () => {
    button.blur();
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    change.catch(() => {});
  });
  document.addEventListener('fullscreenchange', () => {
    const isFull = Boolean(document.fullscreenElement);
    clearAt = isFull ? performance.now() + NOTICE : 0;
    button.setAttribute('aria-label', isFull ? 'Salir de pantalla completa' : 'Pantalla completa');
    onChange();
  });
}

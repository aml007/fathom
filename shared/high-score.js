const keyFor = (game) => `fathom:${game}:high-score`;

export function loadHighScore(game) {
  try {
    return Number(localStorage.getItem(keyFor(game))) || 0;
  } catch {
    return 0;
  }
}

export function saveHighScore(game, score) {
  try {
    localStorage.setItem(keyFor(game), String(score));
  } catch {
    // Private browsing: the score simply lasts for this session.
  }
}

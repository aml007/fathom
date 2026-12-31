# Fathom

Eight original arcade games, placed by altitude: you start in deep space and fall to the bottom of the sea.

**Live:** https://aml007.github.io/fathom/

> _Fathom_: a unit of depth. Also, to come to understand something.

| Altitude       | Game               | Folder              |
| -------------- | ------------------ | ------------------- |
| 300 million km | Enjambre           | `games/swarm`       |
| 78 million km  | Línea de fuego     | `games/firing-line` |
| 1,000,000 km   | Remolcador estelar | `games/stellar-tug` |
| 384,400 km     | Asedio lunar       | `games/moon-siege`  |
| 400 km         | Última órbita      | `games/last-orbit`  |
| 100 km         | Aurora             | `games/aurora`      |
| 0 m            | Mar de fondo       | `games/groundswell` |
| −10,900 m      | Abisal             | `games/abyssal`     |

The interface is in Spanish; the code is in English.

## Stack

Plain HTML, CSS and JavaScript modules. No framework, no build step, no cookies, no tracking. Graphics are drawn on a canvas and sound is synthesised with the Web Audio API.

## Structure

```
index.html            Home page
assets/               Styles, home script, illustrated scenes, images and self-hosted fonts
shared/               Audio, music, touch controls (the screen as a trackpad), the strong shot, full screen, sessions, boss fights, routes, records and the scrolling engine
games/<game>/
  index.html          Game page
  about.html          Case study
  game.js             Rules, state, rendering and game loop
  bosses.js           Boss fights
  song.js             Two-voice tune
  sprites.js          Drawings
tests/                Browser tests, with keyboard and touch
```

## Development

```sh
npm ci
npm start             # http://localhost:8080
npm run lint
npm run format:check
npx playwright install chromium
npm test
```

JavaScript modules need a server, so opening `index.html` directly from disk will not work.

## Deployment

The site is static and uses relative paths only. On GitHub: **Settings → Pages → Deploy from a branch → `main` / root**.

Browsers cache styles and scripts. When one changes, raise the `?v=` number in the HTML pages and in `about.css` so that visitors get the new version straight away.

## Credits

Idea, direction and testing by Alberto M.L. Code written with Claude, by Anthropic.

Fonts are licensed under the SIL Open Font License; see `assets/fonts/licenses`.

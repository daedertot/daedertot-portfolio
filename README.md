# DaederTot portfolio

A custom Roblox portfolio for **DaederTot**, featuring game artwork, experience and roles, an interactive particle portrait, and direct contact options. Built with Vite and Three.js as a static website suitable for GitHub Pages.

## Run locally

Use Node.js 22.13 or newer and pnpm 11.25.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Create and preview the production build:

```sh
pnpm build
pnpm preview
```

The production files are written to `dist/`. Vite's relative base (`./`) allows the build to work under a GitHub Pages repository path or at a domain root.

## Publish with GitHub Pages

1. Push this project to the `main` branch of a public GitHub repository.
2. Open **Settings → Pages** and choose **GitHub Actions** as the source.
3. The included `.github/workflows/deploy.yml` builds and deploys the site on pushes to `main`. It can also be run manually from the Actions tab.
4. Use the URL returned by the successful deployment. No production URL is assumed by this source project.

No server, database, API key, or repository secret is required. Contact links use `mailto:` and public profile links; the site does not collect contact-form submissions.

## Content and assets

- Brand: **DaederTot**
- Business email: **horizonmc23@gmail.com**
- Discord username: **daedertot**
- Roblox username: **DaederTott**
- Experience and roles are based on the supplied screenshots. Clean a Beach is intentionally excluded.
- Game artwork is official Roblox thumbnail artwork downloaded on November 28, 2026. Source URLs and game IDs are recorded in `games-research.json`. Optimized WebP versions are in `public/assets/games/`.
- Avatar reference images were supplied by the portfolio owner. The avatar uses the official transparent portrait, with cursor-reactive particle displacement. No reconstructed model or alternate-view selector is used.

Game names and artwork remain the property of their respective creators. This is DaederTot's personal portfolio, not an official Roblox website.

## Updating the site

Edit the source content and styling, run `pnpm build`, and push to `main`. Keep the lockfile committed for repeatable deployment. Do not commit `node_modules/` or the generated `dist/` directory.

### Automatic game statistics

The gallery fetches current concurrent players (`playing`) and cumulative visits (`visits`, displayed as **Total plays**) from Roblox's public game data through `games.roproxy.com/v1/games`. RoProxy provides the browser CORS support required by the static GitHub Pages site. It is a third-party public proxy; no Roblox login, API key, cookies, or other credentials are sent.

All universe IDs in `games-research.json` are requested together on page load and every minute while the page is visible. Roblox may update cumulative visits less frequently than current players. The old manually entered average CCU figures are no longer used. Adding a game with its universe ID automatically includes its stats.

Requests time out after 12 seconds and back off to at most five-minute retries during outages. Last known values are cached locally for up to 24 hours and explicitly labeled when offline or stale; unavailable values appear as a dash, never a fabricated zero. Exact counts are available in the card's accessible description and the numbers' hover titles. Polling pauses in hidden tabs and resumes when the visitor returns or reconnects.

Run the data validation and error-handling checks with `node --test tests/game-stats*.test.js`.

## Interaction design

- A decorative crew of beveled SVG cursors writes headings, reveals the game gallery, and adds profile/contact details as they enter view. Text animation measures the actual words and wrapped lines. Most pieces use taps and short light strokes; only the gallery gets a brief outline, and content stays in place. Each piece builds on first entry; up to four crews work on desktop and two on phones, with three cursors per desktop crew and two or three on phones. The effect never captures input or changes native scrolling, completes skipped pieces on fast scroll, reveals focused controls immediately, and disables itself for reduced motion.
- Section links, Back to top, Home/End keys, and fragment-history navigation receive a destination capsule and a short accent under the destination heading. Arrival crews work beside the content even on repeat visits without hiding readable text; no cursor escorts fly along the viewport edges. Touch, wheel, Tab, and reduced-motion changes interrupt the decoration safely. Native scroll completion uses `scrollend` with a bounded fallback for older browsers; see [MDN's scrollend documentation](https://developer.mozilla.org/en-US/docs/Web/API/Document/scrollend_event).
- Cursor assembly is an original implementation inspired by the scroll-build motion shown in [UX Pilot's cursor animation](https://uxpilot.ai/labs/cursor-animation/on-scroll). It does not add external scripts, services, credentials, or dependencies.
- Original avatar portrait with a precise cursor vortex, directional particle glints, and spring return.
- Continuous cylinder carousel with drag momentum and spring snapping; keyboard and touch controls.
- “Surprise me” picks a different experience using the same animated gallery.
- Compact role and player-count panel updates with the selected game, replacing the duplicate full lineup.
- Scroll-driven expanding image reveal, parallax artwork, and a personal player card.
- Scroll choreography reveals heading lines, separates the hero layers, and brings sections into view. A slim progress bar and desktop section navigation track the page.
- The profile card has pointer-responsive holographic sheen; key controls have restrained magnetic and press feedback.
- Reduced-motion preferences disable optional motion; the avatar falls back to its portrait if graphics acceleration is unavailable.

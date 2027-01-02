# Chronicle

A journal of your days, with no backend of its own, on [Hypersona](https://hypersona.org): entries and photos, the people you were with and the places you went, with your calendar and your finished to-dos from [Folio](https://github.com/hypersona-org/folio) on the day they belong to. Everything lives in your own Hypersona persona, typed by shapes, so any app or agent you allow can read it too.

It runs at https://chronicle.hypersona.org against the production Hypersona.

## Run it

You need Node 22.12 or later.

```shell
npm ci
npm run lint        # ESLint (typescript-eslint, eslint-plugin-vue)
npm run typecheck   # vue-tsc
npm test            # unit tests (Vitest)
npm run coverage    # unit tests with coverage in coverage/lcov.info
npm run e2e         # phone checks in a browser (Playwright; npx playwright install chromium once)
npm run dev         # http://localhost:5183, against a local Hypersona (public/config.json)
```

## How it is built and hosted

- **Connect.** [`src/App.vue`](src/App.vue) connects, handles the callback, a lost connection and a persona switch, and mounts [`ChronicleApp.vue`](src/chronicle/ChronicleApp.vue). Chronicle asks for the journal kinds, people, and to see calendar events and to-dos ([`src/chronicle/kinds.ts`](src/chronicle/kinds.ts)), with one purpose.
- **Its own client ID document.** Chronicle's client id is `https://chronicle.hypersona.org/client.json`, served from this site.
- **Map, places and weather.** The street map is MapLibre on OpenFreeMap's Positron style, place search is komoot's Photon, and the weather is Open-Meteo. Each is set at build time (`CHRONICLE_MAP_STYLE`, `CHRONICLE_GEOCODER`, `CHRONICLE_WEATHER`, `CHRONICLE_WEATHER_ARCHIVE`); empty turns it off. Their hosts are the only addresses besides Hypersona the page may fetch from.
- **GitHub Pages.** `npm run build` runs `vite build`, then [`scripts/site.mjs`](scripts/site.mjs), which writes `/config.json` and `/client.json`, puts the content security policy in the page as a meta tag (Pages sends no headers), and copies the page to `/legal/*` and `/404.html`. [`.github/workflows/pages.yml`](.github/workflows/pages.yml) tests and builds every pull request and deploys each release; see [Releases](#releases).
- **SonarQube Cloud.** `.github/workflows/sonar.yml` runs SonarQube Cloud on every pull request and every push to `main` (project `hypersona-org_chronicle`, settings in `sonar-project.properties`), with the coverage of `npm run coverage`. It needs no token in the repository: it signs in with the workflow's own GitHub identity (secretless analysis).
- **Offline.** Chronicle installs as a PWA (`public/manifest.webmanifest`). Its service worker keeps every script and style of the build on the device, so a page an older build still serves loads its own chunks after a release; the data offline is the SDK sync's device copy and outbox.
- **Shapes.** Chronicle uses the kinds Hypersona ships (`journal`, `people`, `calendar`, `todo`), so this repository publishes no shape package.
- **Legal.** The short Folio and Chronicle terms, privacy notice and list of providers are in [`legal/`](legal/README.md) and shown at `/legal/{name}`. Published: the terms and the list of providers at version 1.0 of 4 December 2026, the privacy notice at version 1.2 of 2 January 2027.

## Releases

The app at the address above shows the latest release, not every change on `main`. [release-please](https://github.com/googleapis/release-please) keeps one release pull request open on `main`. It collects the Conventional Commits since the last release: `fix:` raises the patch version, `feat:` the minor version, and `chore:`, `ci:` and `docs:` (Dependabot's `chore(deps):` too) release nothing. The pull request updates `CHANGELOG.md` and the version in `package.json`.

1. Merge your changes to `main`. Pull requests are tested and built; the live app does not change.
2. Merge the release pull request. That tags `vX.Y.Z` and makes the GitHub release, and `.github/workflows/release.yml` then runs Pages on the tag, which tests, builds and publishes the app.

If a release fails, re-run the failed jobs of its Release run. Do not push `v*` tags by hand, or release-please and the tags drift apart.

## License

Apache-2.0

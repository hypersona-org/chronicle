// Turns the build in dist/ into the site GitHub Pages serves at Chronicle's address. Run after `vite build`.
//
// GitHub Pages serves files as they are: no per-host documents, no headers, no fallback to the page. So the build
// writes what the container used to write when it started:
//   /config.json    the Hypersona service to connect to, Chronicle's map, place search and weather, and where Folio runs
//   /client.json    Chronicle's client ID document: its name, logo, terms, privacy notice and redirect address
//   the content security policy, as a meta tag in every copy of the page
//   a copy of the page at every address the app answers (/legal/terms ...), so those answer 200, and at /404.html
//
// From the environment:
//   HYPERSONA_BASE_URL  the Hypersona service, for example https://app.hypersona.org
//   PUBLIC_URL          the address Chronicle is served at, for example https://chronicle.hypersona.org
//   FOLIO_URL           where Folio runs, for the link to it (optional)
//   CHRONICLE_MAP_STYLE        a MapLibre style, OpenFreeMap's Positron unless set; empty for the drawn map alone
//   CHRONICLE_GEOCODER         a Photon geocoder, komoot's public one unless set; empty turns place search off
//   CHRONICLE_WEATHER          Open-Meteo's forecast API unless set; empty turns the weather lookup off
//   CHRONICLE_WEATHER_ARCHIVE  Open-Meteo's archive API unless set; empty keeps the lookup to the last three months
// Without the first two it stops, so a build never names the wrong service. Each host of the last four is one more
// address the page may fetch from (the style's host serves its tiles, fonts and icons too).
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ADDRESS = /^(https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?|http:\/\/localhost(:[0-9]+)?)$/

/** An address is https, or http on localhost for a local run, with no path and no trailing slash. */
export function address(name, value) {
  if (typeof value !== 'string' || !ADDRESS.test(value)) {
    throw new Error(`${name} must be an address like https://host, without a path or a trailing slash`)
  }
  return value
}

/** The pages the app shows at their own address, besides the root. The legal ones need no connection. */
export const PAGES = ['legal/terms', 'legal/privacy', 'legal/providers']

/** The policy of every page: its own files, the one Hypersona service and the hosts of its map, places and weather. */
export function policy(issuer, origins = []) {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    'media-src blob:',
    `connect-src 'self' ${[issuer, ...origins].join(' ')}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}

const STYLE = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?\/[A-Za-z0-9._~/-]*$/
const SERVICE = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/[A-Za-z0-9._~/-]*)?$/
const ORIGIN = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?\/?$/

/** A setting that is its default when unset, off when empty, and checked against `pattern` otherwise. */
function setting(env, name, fallback, pattern, hint) {
  const value = env[name] ?? fallback
  if (value === '') return undefined
  if (!pattern.test(value)) throw new Error(`${name} must be ${hint}`)
  return value
}

const originOf = value => new URL(value).origin

/** Chronicle's map, place search and weather, from the environment, with the defaults. */
export function services(env) {
  const map = setting(env, 'CHRONICLE_MAP_STYLE', 'https://tiles.openfreemap.org/styles/positron', STYLE, 'an https address with a path, like https://host/styles/name')
  const geocoder = setting(env, 'CHRONICLE_GEOCODER', 'https://photon.komoot.io', SERVICE, 'an https address, like https://photon.komoot.io')
  const forecast = setting(env, 'CHRONICLE_WEATHER', 'https://api.open-meteo.com', ORIGIN, 'an https origin, like https://api.open-meteo.com')
  const archive = forecast === undefined ? undefined : setting(env, 'CHRONICLE_WEATHER_ARCHIVE', 'https://archive-api.open-meteo.com', ORIGIN, 'an https origin, like https://archive-api.open-meteo.com')
  const weather = forecast === undefined ? undefined : { forecast: originOf(forecast), ...(archive === undefined ? {} : { archive: originOf(archive) }) }
  const origins = [...new Set([map, geocoder, weather?.forecast, weather?.archive].filter(Boolean).map(originOf))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return { map, geocoder, weather, origins }
}

export function config({ issuer, folio, map, geocoder, weather }) {
  return {
    issuer,
    parts: {
      ...(folio === undefined ? {} : { tasks: `${folio}/tasks`, docs: `${folio}/docs`, slides: `${folio}/slides` }),
    },
    ...(map === undefined ? {} : { map }),
    ...(geocoder === undefined ? {} : { geocoder }),
    ...(weather === undefined ? {} : { weather }),
  }
}

/**
 * Chronicle's client ID document. Hypersona shows the logo and links the two documents on its consent screen, in Apps
 * & agents and on ShapeHub. They are the short Folio and Chronicle documents in legal/, which the app shows at
 * /legal/{name}.
 */
export function client(url) {
  return {
    client_id: `${url}/client.json`,
    client_name: 'Chronicle',
    client_uri: `${url}/`,
    logo_uri: `${url}/logo.png`,
    tos_uri: `${url}/legal/terms`,
    policy_uri: `${url}/legal/privacy`,
    redirect_uris: [`${url}/`],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: 'openid',
  }
}

/** The page with its policy in place of the marker. Fails when the marker is gone, so no page goes out without one. */
export function withPolicy(html, issuer, origins = []) {
  const marker = '<!-- site:policy -->'
  if (!html.includes(marker)) throw new Error('index.html has no <!-- site:policy --> marker')
  return html.replace(marker, `<meta http-equiv="Content-Security-Policy" content="${policy(issuer, origins)}" />`)
}

export function site(dist, env) {
  const issuer = address('HYPERSONA_BASE_URL', env.HYPERSONA_BASE_URL)
  const url = address('PUBLIC_URL', env.PUBLIC_URL)
  const folio = env.FOLIO_URL ? address('FOLIO_URL', env.FOLIO_URL) : undefined
  const { origins, ...rest } = services(env)
  const json = value => `${JSON.stringify(value, null, 2)}\n`
  writeFileSync(join(dist, 'config.json'), json(config({ issuer, folio, ...rest })))
  writeFileSync(join(dist, 'client.json'), json(client(url)))
  const page = withPolicy(readFileSync(join(dist, 'index.html'), 'utf8'), issuer, origins)
  writeFileSync(join(dist, 'index.html'), page)
  writeFileSync(join(dist, '404.html'), page)
  for (const name of PAGES) {
    mkdirSync(dirname(join(dist, `${name}.html`)), { recursive: true })
    writeFileSync(join(dist, `${name}.html`), page)
  }
  // Pages would otherwise run the files through Jekyll, which leaves out names that start with an underscore.
  writeFileSync(join(dist, '.nojekyll'), '')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
  if (!process.env.HYPERSONA_BASE_URL && !process.env.PUBLIC_URL) {
    // A local `npm run build` for vite preview: keep public/config.json, which names the local server.
    console.log('site: HYPERSONA_BASE_URL and PUBLIC_URL are not set, so dist/ stays a local build')
    writeFileSync(join(dist, 'index.html'), readFileSync(join(dist, 'index.html'), 'utf8').replace('<!-- site:policy -->', ''))
    copyFileSync(join(dist, 'index.html'), join(dist, '404.html'))
  }
  else {
    site(dist, process.env)
  }
}

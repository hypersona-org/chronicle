import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error The build script is plain JavaScript, run by node after vite build.
import { PAGES, site } from '../../scripts/site.mjs'
import { LEGAL } from './documents'

const made: string[] = []

/** Runs the build's site step on a stand-in page and returns the folder it wrote. */
function built(env: Record<string, string>): string {
  const dist = mkdtempSync(join(tmpdir(), 'chronicle-site-'))
  made.push(dist)
  writeFileSync(join(dist, 'index.html'), '<head><!-- site:policy --><title>Chronicle</title></head>')
  site(dist, env)
  return dist
}

const read = (dist: string, name: string) => readFileSync(join(dist, name), 'utf8')
const PRODUCTION = { HYPERSONA_BASE_URL: 'https://app.hypersona.org', PUBLIC_URL: 'https://chronicle.hypersona.org', FOLIO_URL: 'https://folio.hypersona.org' }

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('the site the build writes for GitHub Pages', () => {
  it('names Chronicle as its own client, at the same address as before, with its terms and privacy notice', () => {
    expect(JSON.parse(read(built(PRODUCTION), 'client.json'))).toMatchObject({
      client_id: 'https://chronicle.hypersona.org/client.json',
      client_name: 'Chronicle',
      redirect_uris: ['https://chronicle.hypersona.org/'],
      logo_uri: 'https://chronicle.hypersona.org/logo.png',
      tos_uri: 'https://chronicle.hypersona.org/legal/terms',
      policy_uri: 'https://chronicle.hypersona.org/legal/privacy',
      grant_types: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_method: 'none',
    })
  })

  it('links pages the app shows', () => {
    const slugs = LEGAL.map(document => document.slug)
    const document = JSON.parse(read(built(PRODUCTION), 'client.json')) as Record<string, string>
    for (const key of ['tos_uri', 'policy_uri']) expect(slugs).toContain(new URL(document[key]!).pathname.replace('/legal/', ''))
    expect(PAGES).toEqual(expect.arrayContaining(LEGAL.map(each => `legal/${each.slug}`)))
  })

  it('names OpenFreeMap, komoot’s Photon and Open-Meteo unless told otherwise, and where Folio runs', () => {
    expect(JSON.parse(read(built(PRODUCTION), 'config.json'))).toEqual({
      issuer: 'https://app.hypersona.org',
      parts: { tasks: 'https://folio.hypersona.org/tasks', docs: 'https://folio.hypersona.org/docs', slides: 'https://folio.hypersona.org/slides' },
      map: 'https://tiles.openfreemap.org/styles/positron',
      geocoder: 'https://photon.komoot.io',
      weather: { forecast: 'https://api.open-meteo.com', archive: 'https://archive-api.open-meteo.com' },
    })
  })

  it('lets every copy of the page fetch from Hypersona and the hosts of its map, places and weather, and nothing else', () => {
    const dist = built(PRODUCTION)
    for (const name of ['index.html', '404.html', ...PAGES.map((page: string) => `${page}.html`)]) {
      expect(read(dist, name), name).toContain("connect-src 'self' https://app.hypersona.org https://api.open-meteo.com https://archive-api.open-meteo.com https://photon.komoot.io https://tiles.openfreemap.org;")
    }
  })

  it('turns the map, place search and weather off when they are set empty, and their hosts leave the policy', () => {
    const dist = built({ ...PRODUCTION, CHRONICLE_MAP_STYLE: '', CHRONICLE_GEOCODER: '', CHRONICLE_WEATHER: '' })
    expect(JSON.parse(read(dist, 'config.json'))).toEqual({ issuer: 'https://app.hypersona.org', parts: expect.any(Object) })
    expect(read(dist, 'index.html')).toContain("connect-src 'self' https://app.hypersona.org;")
  })

  it.each([
    ['no service', { PUBLIC_URL: 'https://chronicle.hypersona.org' }],
    ['no address', { HYPERSONA_BASE_URL: 'https://app.hypersona.org' }],
    ['a map style over plain http', { ...PRODUCTION, CHRONICLE_MAP_STYLE: 'http://tiles.example/style' }],
    ['a quote that could break out of the policy', { ...PRODUCTION, CHRONICLE_GEOCODER: 'https://a"b' }],
    ['a weather address with a path', { ...PRODUCTION, CHRONICLE_WEATHER: 'https://api.open-meteo.com/v1/forecast' }],
  ])('stops with %s', (_, env) => {
    expect(() => built(env as Record<string, string>)).toThrow()
  })
})

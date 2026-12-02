import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../session'
import type { SearchState } from './geocode'
import { PAUSE_MS, PlaceSearch, parsePhoton, searchPlaces, searchUrl } from './geocode'

const BASE = 'https://photon.komoot.io'

/** A Photon answer, shaped as komoot's service returns it (synthetic places). */
const feature = (properties: Record<string, unknown>, coordinates: unknown = [3.7251, 51.0583]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties })
const answer = (...features: object[]) => ({ type: 'FeatureCollection', features })

describe('the Photon address', () => {
  it('asks for five places, with the typed words, the language and a rounded map centre', () => {
    const url = new URL(searchUrl(BASE, '  Patersh ', { language: 'fr-BE', near: { lat: 51.054321, lon: 3.721987 } }))
    expect(url.origin + url.pathname).toBe('https://photon.komoot.io/api/')
    expect(url.searchParams.get('q')).toBe('Patersh')
    expect(url.searchParams.get('limit')).toBe('5')
    expect(url.searchParams.get('lang')).toBe('fr')
    expect(url.searchParams.get('lat')).toBe('51.054')
    expect(url.searchParams.get('lon')).toBe('3.722')
  })

  it('leaves the language out when Photon does not know it, so places keep their local names', () => {
    expect(new URL(searchUrl(BASE, 'Gent', { language: 'nl-BE' })).searchParams.has('lang')).toBe(false)
    expect(new URL(searchUrl(BASE, 'Gent')).searchParams.has('lat')).toBe(false)
  })

  it('keeps a path of a geocoder of our own', () => {
    expect(searchUrl('https://geo.example/photon', 'Gent')).toMatch(/^https:\/\/geo\.example\/photon\/api\/\?q=Gent/)
  })
})

describe('reading what Photon answers', () => {
  it('names the place, where it is and its town, and keeps the point', () => {
    const places = parsePhoton(answer(feature({ name: 'Patershol', osm_value: 'neighbourhood', type: 'district', city: 'Ghent', county: 'East Flanders', state: 'Flanders', country: 'Belgium' })))
    expect(places).toEqual([{ name: 'Patershol', where: 'Ghent, East Flanders, Flanders, Belgium', town: 'Ghent', country: 'Belgium', lat: 51.0583, lon: 3.7251 }])
  })

  it('takes a town as its own town, and a street with its number when it has no name', () => {
    const places = parsePhoton(answer(
      feature({ name: 'Ghent', osm_key: 'place', osm_value: 'city', type: 'city', county: 'East Flanders', country: 'Belgium' }, [3.72, 51.05]),
      feature({ street: 'Kraanlei', housenumber: '7', city: 'Ghent', country: 'Belgium' }, [3.723, 51.057]),
    ))
    expect(places[0]).toMatchObject({ name: 'Ghent', town: 'Ghent', where: 'East Flanders, Belgium' })
    expect(places[1]).toMatchObject({ name: 'Kraanlei 7', town: 'Ghent', where: 'Ghent, Belgium' })
  })

  it('keeps a neighbourhood apart from its town, and one name for a country', () => {
    // As komoot's Photon answers without a language: a neighbourhood is a "locality", the country in three languages.
    const [place] = parsePhoton(answer(feature({ osm_key: 'place', osm_value: 'neighbourhood', type: 'locality', name: 'Patershol', district: 'Gent', city: 'Gent', county: 'Gent', state: 'Oost-Vlaanderen', country: 'België / Belgique / Belgien' })))
    expect(place).toMatchObject({ name: 'Patershol', town: 'Gent', where: 'Gent, Oost-Vlaanderen, België' })
  })

  it('drops places without a name or a usable point, and repeats', () => {
    const places = parsePhoton(answer(
      feature({ country: 'Belgium' }),
      feature({ name: 'Nowhere' }, 'not a point'),
      feature({ name: 'Off the globe' }, [200, 95]),
      feature({ name: 'Kouter', city: 'Ghent' }),
      feature({ name: 'Kouter', city: 'Ghent' }),
    ))
    expect(places.map(p => p.name)).toEqual(['Kouter'])
    expect(parsePhoton({ nothing: true })).toEqual([])
    expect(parsePhoton(null)).toEqual([])
  })

  it('shows five places at most', () => {
    const many = Array.from({ length: 9 }, (_, i) => feature({ name: `Place ${i}` }))
    expect(parsePhoton(answer(...many))).toHaveLength(5)
  })

  it('sends no cookie and no referrer, and fails on an error answer', async () => {
    const seen: RequestInit[] = []
    const ok = (async (_: unknown, init: RequestInit) => {
      seen.push(init)
      return new Response(JSON.stringify(answer(feature({ name: 'Kouter' }))))
    }) as unknown as typeof fetch
    expect(await searchPlaces(BASE, 'Kouter', { fetch: ok })).toHaveLength(1)
    expect(seen[0]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
    const down = (async () => new Response('busy', { status: 429 })) as typeof fetch
    await expect(searchPlaces(BASE, 'Kouter', { fetch: down })).rejects.toThrow('429')
  })
})

describe('search as you type', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const setup = (fetchImpl: typeof fetch, online = true) => {
    const states: SearchState[] = []
    const search = new PlaceSearch(BASE, s => states.push(s), { fetch: fetchImpl, online: () => online })
    return { states, search }
  }

  it('waits for three letters and a pause, then asks once', async () => {
    const calls: string[] = []
    const fetchImpl = (async (url: string) => {
      calls.push(url)
      return new Response(JSON.stringify(answer(feature({ name: 'Patershol', city: 'Ghent' }))))
    }) as unknown as typeof fetch
    const { states, search } = setup(fetchImpl)
    search.input('Pa')
    expect(states.at(-1)).toEqual({ kind: 'idle' })
    search.input('Pat')
    search.input('Pate')
    search.input('Pater')
    await vi.advanceTimersByTimeAsync(PAUSE_MS - 1)
    expect(calls).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(1)
    expect(new URL(calls[0]!).searchParams.get('q')).toBe('Pater')
    expect(states.map(s => s.kind)).toEqual(['idle', 'looking', 'found'])
  })

  it('cancels an older search when the person keeps typing, and never shows its places', async () => {
    const signals: AbortSignal[] = []
    let release: (() => void) | undefined
    const fetchImpl = ((url: string, init: RequestInit) => {
      signals.push(init.signal!)
      const q = new URL(url).searchParams.get('q')
      const body = new Response(JSON.stringify(answer(feature({ name: `${q} result` }))))
      if (q === 'Pate') return new Promise<Response>((resolve) => { release = () => resolve(body) })
      return Promise.resolve(body)
    }) as unknown as typeof fetch
    const { states, search } = setup(fetchImpl)
    search.input('Pate')
    await vi.advanceTimersByTimeAsync(PAUSE_MS)
    search.input('Paters')
    expect(signals[0]!.aborted).toBe(true)
    release?.()
    await vi.advanceTimersByTimeAsync(PAUSE_MS)
    const found = states.filter(s => s.kind === 'found')
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ places: [{ name: 'Paters result' }] })
  })

  it('says when nothing matches, and when search is not available', async () => {
    const none = (async () => new Response(JSON.stringify(answer()))) as typeof fetch
    const a = setup(none)
    a.search.input('Kouter allotments')
    await vi.advanceTimersByTimeAsync(PAUSE_MS)
    expect(a.states.at(-1)).toEqual({ kind: 'none', query: 'Kouter allotments' })

    const failing = (async () => { throw new TypeError('blocked') }) as typeof fetch
    const b = setup(failing)
    b.search.input('Kouter')
    await vi.advanceTimersByTimeAsync(PAUSE_MS)
    expect(b.states.at(-1)).toEqual({ kind: 'unavailable' })

    let asked = false
    const offline = setup((async () => { asked = true; return new Response('{}') }) as typeof fetch, false)
    offline.search.input('Kouter')
    await vi.advanceTimersByTimeAsync(PAUSE_MS)
    expect(asked).toBe(false)
    expect(offline.states.at(-1)).toEqual({ kind: 'unavailable' })
  })

  it('stops a pending search when the list closes', async () => {
    let asked = false
    const { search } = setup((async () => { asked = true; return new Response('{}') }) as typeof fetch)
    search.input('Kouter')
    search.cancel()
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2)
    expect(asked).toBe(false)
  })
})

describe('the geocoder setting', () => {
  it('comes from /config.json, an https address only', async () => {
    const reply = (body: object) => (async () => new Response(JSON.stringify(body))) as typeof fetch
    const base = { issuer: 'https://h.test', part: 'chronicle', parts: {} }
    expect((await loadConfig(reply({ ...base, geocoder: BASE }))).geocoder).toBe(BASE)
    expect((await loadConfig(reply({ ...base, geocoder: 'https://geo.example/photon' }))).geocoder).toBe('https://geo.example/photon')
    expect((await loadConfig(reply({ ...base, geocoder: 'http://photon.example' }))).geocoder).toBeUndefined()
    expect((await loadConfig(reply({ ...base, geocoder: 'javascript:alert(1)' }))).geocoder).toBeUndefined()
    expect((await loadConfig(reply(base))).geocoder).toBeUndefined()
  })
})

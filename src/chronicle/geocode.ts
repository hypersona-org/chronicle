import type { InjectionKey } from 'vue'

/**
 * The address of the Photon geocoder Chronicle's Place field searches, from `/config.json` (`geocoder`). Absent: no
 * place search, the field is plain text. One setting, so Chronicle can move from komoot's public Photon to one of its
 * own without a change to the app.
 */
export const GEOCODER: InjectionKey<string | undefined> = Symbol('chronicle geocoder')

/** One place Photon suggests: what to show, and what picking it fills in. */
export interface PlaceSuggestion {
  /** The place itself, for the Place field: "Patershol". */
  name: string
  /** Where it is, shown under the name: "Ghent, East Flanders, Belgium". */
  where: string
  /** The town it is in, when Photon names one. */
  town?: string
  /** The country, when Photon names one: "Belgium". */
  country?: string
  lat: number
  lon: number
}

/** Searches start at this many letters. */
export const MIN_LETTERS = 3
/** And after this pause in typing, in milliseconds. */
export const PAUSE_MS = 300
/** The most places shown. */
export const LIMIT = 5
/** The languages komoot's Photon answers in; any other gets local names. */
const LANGUAGES = new Set(['en', 'de', 'fr'])

export interface SearchOptions {
  /** Results lean towards this point, such as the middle of the map the person is looking at. */
  near?: { lat: number, lon: number }
  /** The browser's language, as `navigator.language`. */
  language?: string
  signal?: AbortSignal
  fetch?: typeof fetch
}

/** The address Photon is asked: `{base}/api/?q=…&limit=5`, with the language and the point to lean towards. */
export function searchUrl(base: string, query: string, options: Pick<SearchOptions, 'near' | 'language'> = {}): string {
  const url = new URL('api/', base.endsWith('/') ? base : `${base}/`)
  url.searchParams.set('q', query.trim())
  url.searchParams.set('limit', String(LIMIT))
  const lang = options.language?.toLowerCase().split('-')[0]
  if (lang && LANGUAGES.has(lang)) url.searchParams.set('lang', lang)
  if (options.near) {
    url.searchParams.set('lat', options.near.lat.toFixed(3))
    url.searchParams.set('lon', options.near.lon.toFixed(3))
  }
  return url.toString()
}

/**
 * Asks Photon for places matching what the person typed. Only the typed words, the language and a rounded map centre
 * leave the browser; no token, no cookie (`credentials: 'omit'`), no referrer.
 */
export async function searchPlaces(base: string, query: string, options: SearchOptions = {}): Promise<PlaceSuggestion[]> {
  const fetchImpl = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const response = await fetchImpl(searchUrl(base, query, options), {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json' },
    signal: options.signal,
  })
  if (!response.ok) throw new Error(`Photon answered ${response.status}`)
  return parsePhoton(await response.json())
}

interface PhotonFeature {
  geometry?: { type?: string, coordinates?: unknown }
  properties?: Record<string, unknown>
}

/** Photon's `type` is `city` for a town; `osm_value` tells a town from a neighbourhood (both can be a `locality`). */
const TOWN_TYPES = new Set(['city', 'town', 'village', 'hamlet', 'municipality'])

/** Reads Photon's GeoJSON into suggestions, dropping anything without a name or a point, and repeats. */
export function parsePhoton(body: unknown): PlaceSuggestion[] {
  const features = (body as { features?: unknown })?.features
  if (!Array.isArray(features)) return []
  const seen = new Set<string>()
  const out: PlaceSuggestion[] = []
  for (const feature of features as PhotonFeature[]) {
    const p = feature?.properties ?? {}
    const at = feature?.geometry?.coordinates
    if (!Array.isArray(at) || typeof at[0] !== 'number' || typeof at[1] !== 'number') continue
    const [lon, lat] = at as [number, number]
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue
    const text = (key: string) => (typeof p[key] === 'string' && (p[key] as string).trim() !== '' ? (p[key] as string).trim() : undefined)
    const street = text('street')
    const name = text('name') ?? (street ? [street, text('housenumber')].filter(Boolean).join(' ') : undefined)
    if (!name) continue
    const isTown = text('type') === 'city' || (text('osm_key') === 'place' && TOWN_TYPES.has(text('osm_value') ?? ''))
    const town = isTown ? name : text('city') ?? text('town') ?? text('village') ?? text('district')
    // Without a language Photon names a country in all its languages ("België / Belgique / Belgien"): keep the first.
    const country = text('country')?.split(' / ')[0]
    const where = unique([isTown ? undefined : town, text('county'), text('state'), country]).filter(part => part !== name).join(', ')
    const key = `${name}|${where}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name, where, ...(town ? { town } : {}), ...(country ? { country } : {}), lat, lon })
    if (out.length === LIMIT) break
  }
  return out
}

function unique(parts: (string | undefined)[]): string[] {
  const out: string[] = []
  for (const part of parts) if (part && !out.includes(part)) out.push(part)
  return out
}

export type SearchState =
  | { kind: 'idle' }
  | { kind: 'looking' }
  | { kind: 'found', places: PlaceSuggestion[] }
  | { kind: 'none', query: string }
  | { kind: 'unavailable' }

export interface PlaceSearchOptions {
  fetch?: typeof fetch
  language?: string
  /** The point results lean towards, asked at each search: the middle of the map in view. */
  near?: () => { lat: number, lon: number } | undefined
  online?: () => boolean
}

/**
 * Search as you type: waits for a pause, starts at three letters, keeps one request in flight (a newer search cancels
 * the older one) and reports each state. Offline, or when Photon fails, it says so once and the field stays plain text.
 */
export class PlaceSearch {
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: AbortController | undefined
  private last = ''

  private readonly base: string
  private readonly onState: (state: SearchState) => void
  private readonly options: PlaceSearchOptions

  constructor(base: string, onState: (state: SearchState) => void, options: PlaceSearchOptions = {}) {
    this.base = base
    this.onState = onState
    this.options = options
  }

  /** The field's text changed. */
  input(text: string): void {
    const query = text.trim()
    this.cancel()
    this.last = query
    if (query.length < MIN_LETTERS) {
      this.onState({ kind: 'idle' })
      return
    }
    this.timer = setTimeout(() => void this.run(query), PAUSE_MS)
  }

  /** The list closed (a pick, Escape, leaving the field): stop whatever is pending. */
  cancel(): void {
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
    this.running?.abort()
    this.running = undefined
  }

  private async run(query: string): Promise<void> {
    this.timer = undefined
    const online = this.options.online ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false)
    if (!online()) {
      this.onState({ kind: 'unavailable' })
      return
    }
    const controller = new AbortController()
    this.running = controller
    this.onState({ kind: 'looking' })
    try {
      const places = await searchPlaces(this.base, query, {
        signal: controller.signal,
        fetch: this.options.fetch,
        language: this.options.language,
        near: this.options.near?.(),
      })
      if (controller.signal.aborted || query !== this.last) return
      this.onState(places.length > 0 ? { kind: 'found', places } : { kind: 'none', query })
    }
    catch {
      if (controller.signal.aborted || query !== this.last) return
      this.onState({ kind: 'unavailable' })
    }
    finally {
      if (this.running === controller) this.running = undefined
    }
  }
}

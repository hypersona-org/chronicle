import type { InjectionKey } from 'vue'
import type { Place } from './month'

/**
 * The address of the MapLibre style Chronicle draws its street map with, from `/config.json` (`map`). Absent: the drawn
 * map only. One setting, so the suite can move from OpenFreeMap to tiles of its own without a change to the app.
 */
export const MAP_STYLE: InjectionKey<string | undefined> = Symbol('chronicle map style')

/** Where the editor's map opens when the journal has no place on the map yet: Europe. */
export const FIRST_VIEW = { center: [8, 50] as [number, number], zoom: 3.5 }

/**
 * Whether a street map can be tried: a style is set, the device is online and it can draw with WebGL. When not, or when
 * the map then fails to load, Chronicle shows its drawn map instead.
 */
export function streetMapPossible(style: string | undefined, online = typeof navigator === 'undefined' || navigator.onLine !== false, webgl = hasWebGl): boolean {
  return typeof style === 'string' && style !== '' && online && webgl()
}

export function hasWebGl(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  }
  catch {
    return false
  }
}

/** A position as the entry's front matter keeps it: five decimals, about a metre. */
export function formatGeo(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`
}

/** The box around the places that have a position, as `[[west, south], [east, north]]`, or nothing. */
export function bounds(places: Place[]): [[number, number], [number, number]] | undefined {
  const at = places.flatMap(place => (place.geo ? [place.geo] : []))
  if (at.length === 0) return undefined
  const lons = at.map(geo => geo.lon)
  const lats = at.map(geo => geo.lat)
  return [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]]
}

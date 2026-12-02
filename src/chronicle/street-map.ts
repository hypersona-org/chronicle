import 'maplibre-gl/dist/maplibre-gl.css'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { AttributionControl, Map, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { Place } from './month'
import { bounds } from './map'

// Loaded only when Places, Month or the editor's map is shown. The worker is a file of the app, so the page's policy
// keeps worker-src 'self' and no blob: worker.
setWorkerUrl(workerUrl)

/** How long the style may take before Chronicle shows its drawn map instead. */
const PATIENCE_MS = 10_000

/**
 * A street map in `container`, drawn with `style`, in Chronicle's colours. `failed` is called once when the style cannot
 * be loaded (offline, blocked, the tile host down); errors after it loaded, such as one missing tile, are left to MapLibre.
 */
export function openStreetMap(container: HTMLElement, style: string, failed: () => void): MapLibreMap {
  let loaded = false
  let gaveUp = false
  const giveUp = () => {
    if (loaded || gaveUp) return
    gaveUp = true
    failed()
  }
  const map = new Map({
    container,
    style,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxZoom: 18,
  })
  map.touchZoomRotate.disableRotation()
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
  map.addControl(new AttributionControl({ compact: true }), 'bottom-right')
  const timer = setTimeout(giveUp, PATIENCE_MS)
  map.on('error', giveUp)
  map.on('load', () => {
    loaded = true
    clearTimeout(timer)
    tint(map, container)
    // The credit starts folded to its (i) button, so it does not cover the places; a tap opens it.
    container.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show')
    container.querySelector('.maplibregl-ctrl-attrib[open]')?.removeAttribute('open')
  })
  map.on('remove', () => clearTimeout(timer))
  return map
}

/** Moves the map to show every place with a position, leaving room for the label on top and the note below. */
export function showPlaces(map: MapLibreMap, places: Place[], maxZoom = 15) {
  const box = bounds(places)
  if (!box) return
  const [[west, south], [east, north]] = box
  if (west === east && south === north) {
    map.jumpTo({ center: [west, south], zoom: Math.min(14, maxZoom) })
    return
  }
  map.fitBounds(box, { padding: { top: 120, bottom: 110, left: 100, right: 100 }, maxZoom, duration: 0 })
}

/** Road numbers and shields, hidden so the map stays quiet behind the photos. */
const QUIET = ['highway-shield-non-us', 'highway-shield-us-interstate', 'road_shield_us']

/** The style's land, water and parks in Chronicle's paper colours, where the style has those layers. */
function tint(map: MapLibreMap, element: HTMLElement) {
  const css = getComputedStyle(element)
  const paint: [layer: string, property: 'background-color' | 'fill-color', token: string][] = [
    ['background', 'background-color', '--c-land'],
    ['water', 'fill-color', '--c-water'],
    ['park', 'fill-color', '--c-park'],
    ['landcover_wood', 'fill-color', '--c-park'],
  ]
  for (const layer of QUIET) if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', 'none')
  for (const [layer, property, token] of paint) {
    const colour = css.getPropertyValue(token).trim()
    if (colour === '' || !map.getLayer(layer)) continue
    try {
      map.setPaintProperty(layer, property, colour)
    }
    catch {
      // A style of another shape keeps its own colours.
    }
  }
}

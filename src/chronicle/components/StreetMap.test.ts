import { flushPromises, mount } from '@vue/test-utils'
import { MAP_STYLE } from '../map'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Journal } from '../journal'
import type { Place } from '../month'

// A stand-in for MapLibre: it records what Chronicle asks of it and projects a position to pixels, 100 px a degree.
type Handler = (event?: unknown) => void
class FakeMap {
  static last: FakeMap
  handlers = new Map<string, Handler[]>()
  jumped: unknown[] = []
  fitted: unknown[] = []
  removed = false
  painted: [string, string, string][] = []
  touchZoomRotate = { disableRotation: () => {} }
  options: { container: HTMLElement, style: string }
  constructor(options: { container: HTMLElement, style: string }) {
    this.options = options
    FakeMap.last = this
  }
  on(name: string, handler: Handler) { this.handlers.set(name, [...(this.handlers.get(name) ?? []), handler]); return this }
  fire(name: string, event?: unknown) { for (const handler of this.handlers.get(name) ?? []) handler(event) }
  addControl() { return this }
  project([lon, lat]: [number, number]) { return { x: lon * 100, y: lat * 100 } }
  /** What the map shows, as [west, south, east, north]. */
  shown: [number, number, number, number] = [-180, -90, 180, 90]
  getBounds() { return { contains: ([lon, lat]: [number, number]) => lon >= this.shown[0] && lat >= this.shown[1] && lon <= this.shown[2] && lat <= this.shown[3] } }
  jumpTo(options: unknown) { this.jumped.push(options) }
  fitBounds(box: unknown) { this.fitted.push(box) }
  getLayer(id: string) { return id === 'water' || id === 'background' }
  setLayoutProperty() {}
  setPaintProperty(layer: string, property: string, value: string) { this.painted.push([layer, property, value]) }
  remove() { this.removed = true; this.fire('remove') }
}
class FakeMarker {
  static all: FakeMarker[] = []
  at?: [number, number]
  constructor() { FakeMarker.all.push(this) }
  setLngLat(at: [number, number]) { this.at = at; return this }
  addTo() { return this }
  on() { return this }
  remove() { FakeMarker.all = FakeMarker.all.filter(m => m !== this) }
}

vi.mock('maplibre-gl', () => ({
  Map: FakeMap,
  Marker: FakeMarker,
  AttributionControl: class {},
  NavigationControl: class {},
  setWorkerUrl: vi.fn(),
}))
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: '/assets/maplibre-gl-worker.js' }))
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}))

const STYLE = 'https://tiles.openfreemap.org/styles/positron'
const journal = {} as Journal
const place = (name: string, lat: number, lon: number): Place => ({ name, entries: [], since: '2026-11-01', geo: { lat, lon } }) as unknown as Place

beforeEach(() => {
  FakeMarker.all = []
  vi.useRealTimers()
})

describe('the street map of the places', () => {
  it('opens the configured style, fits the places, and puts each pin where its position projects', async () => {
    const { default: StreetMap } = await import('./StreetMap.vue')
    const places = [place('Kouter', 51.05, 3.72), place('Coast', 52.23, 2.91)]
    const view = mount(StreetMap, { props: { journal, places, mapStyle: STYLE, size: () => 48, selected: 'Coast' }, attachTo: document.body })
    const map = FakeMap.last
    expect(map.options.style).toBe(STYLE)
    expect(map.fitted).toEqual([[[2.91, 51.05], [3.72, 52.23]]])
    await flushPromises()
    const pins = view.findAll('.c-pin')
    expect(pins.map(pin => pin.attributes('style'))).toEqual(['left: 372px; top: 5105px;', 'left: 291px; top: 5223px;'])
    expect(pins[1]!.classes()).toContain('is-selected')
    await pins[0]!.trigger('click')
    expect(view.emitted('select')).toEqual([['Kouter']])
    view.unmount()
    expect(map.removed).toBe(true)
  })

  it('pushes apart pins that would cover each other', async () => {
    const { default: StreetMap } = await import('./StreetMap.vue')
    const view = mount(StreetMap, { props: { journal, places: [place('Kouter', 51.05, 3.72), place('Café', 51.05, 3.73)], mapStyle: STYLE, size: () => 48 } })
    await flushPromises()
    const lefts = view.findAll('.c-pin').map(pin => Number.parseFloat(pin.attributes('style')!.match(/left: ([\d.]+)px/)![1]!))
    expect(lefts[1]! - lefts[0]!).toBeGreaterThanOrEqual(95.9)
    view.unmount()
  })

  it('paints the style in Chronicle colours once it loads', async () => {
    const { default: StreetMap } = await import('./StreetMap.vue')
    const view = mount(StreetMap, { props: { journal, places: [place('Kouter', 51.05, 3.72)], mapStyle: STYLE, size: () => 48 }, attachTo: document.body })
    const map = FakeMap.last
    map.options.container.style.setProperty('--c-water', '#bcd5e5')
    map.fire('load')
    expect(map.painted).toEqual([['water', 'fill-color', '#bcd5e5']])
    expect(map.jumped).toEqual([{ center: [3.72, 51.05], zoom: 14 }])
    view.unmount()
  })

  it('says it failed when the style does not load, or takes too long, so the drawn map shows', async () => {
    const { default: StreetMap } = await import('./StreetMap.vue')
    const view = mount(StreetMap, { props: { journal, places: [place('Kouter', 51.05, 3.72)], mapStyle: STYLE, size: () => 48 } })
    FakeMap.last.fire('error', new Error('offline'))
    FakeMap.last.fire('error', new Error('again'))
    expect(view.emitted('failed')).toHaveLength(1)
    view.unmount()

    vi.useFakeTimers()
    const slow = mount(StreetMap, { props: { journal, places: [place('Kouter', 51.05, 3.72)], mapStyle: STYLE, size: () => 48 } })
    vi.advanceTimersByTime(10_000)
    expect(slow.emitted('failed')).toHaveLength(1)
    slow.unmount()

    const loaded = mount(StreetMap, { props: { journal, places: [place('Kouter', 51.05, 3.72)], mapStyle: STYLE, size: () => 48 } })
    FakeMap.last.fire('load')
    FakeMap.last.fire('error', new Error('one tile'))
    vi.advanceTimersByTime(10_000)
    expect(loaded.emitted('failed')).toBeUndefined()
    loaded.unmount()
  })
})

describe('dropping a pin in the editor', () => {
  it('writes where the person tapped, and moves the pin when the field changes', async () => {
    const { default: PinMap } = await import('./PinMap.vue')
    const view = mount(PinMap, { props: { mapStyle: STYLE, places: [], modelValue: '', 'onUpdate:modelValue': (value: string) => view.setProps({ modelValue: value }) } })
    const map = FakeMap.last
    expect(map.jumped).toEqual([{ center: [8, 50], zoom: 3.5 }])
    expect(FakeMarker.all).toHaveLength(0)
    map.fire('click', { lngLat: { lat: 51.0543212, lng: 3.7174321 } })
    await flushPromises()
    expect(view.props('modelValue')).toBe('51.05432, 3.71743')
    expect(FakeMarker.all.map(marker => marker.at)).toEqual([[3.71743, 51.05432]])
    expect(map.jumped).toHaveLength(1)
    await view.setProps({ modelValue: '' })
    expect(FakeMarker.all).toHaveLength(0)
    view.unmount()
  })

  it('brings a place picked far away into view, close in', async () => {
    const { default: PinMap } = await import('./PinMap.vue')
    const view = mount(PinMap, { props: { mapStyle: STYLE, places: [], modelValue: '51.04, 3.74' } })
    const map = FakeMap.last
    map.shown = [3.7, 51, 3.8, 51.1]
    await view.setProps({ modelValue: '51.05, 3.72' })
    expect(map.jumped).toHaveLength(1)
    await view.setProps({ modelValue: '48.85, 2.35' })
    expect(map.jumped.at(-1)).toEqual({ center: [2.35, 48.85], zoom: 15 })
    view.unmount()
  })

  it('opens on the entry position when it has one', async () => {
    const { default: PinMap } = await import('./PinMap.vue')
    const view = mount(PinMap, { props: { mapStyle: STYLE, places: [], modelValue: '51.04, 3.74' } })
    expect(FakeMap.last.jumped).toEqual([{ center: [3.74, 51.04], zoom: 15 }])
    expect(FakeMarker.all.map(marker => marker.at)).toEqual([[3.74, 51.04]])
    view.unmount()
  })
})

describe('the map Places and Month show', () => {
  const places = [place('Kouter', 51.05, 3.72)]
  const withStyle = (style: string | undefined) => ({ global: { provide: { [MAP_STYLE as symbol]: style } } })

  async function placesMap(style: string | undefined, webgl: boolean) {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue((webgl ? {} : null) as never)
    const { default: PlacesMap } = await import('./PlacesMap.vue')
    const view = mount(PlacesMap, { props: { journal, places, label: 'Places' }, ...withStyle(style) })
    for (let i = 0; i < 5; i++) await flushPromises()
    return view
  }

  it('is the street map when a style is set and the device can draw it', async () => {
    const view = await placesMap(STYLE, true)
    expect(view.find('.c-map').classes()).toContain('is-street')
    expect(view.find('.c-map-drawing').exists()).toBe(false)
    expect(FakeMap.last.options.style).toBe(STYLE)
    view.unmount()
  })

  it('is the drawing without a style, without WebGL, or when the street map fails', async () => {
    for (const [style, webgl] of [[undefined, true], [STYLE, false]] as const) {
      const view = await placesMap(style, webgl)
      expect(view.find('.c-map-drawing').exists()).toBe(true)
      view.unmount()
    }
    const view = await placesMap(STYLE, true)
    FakeMap.last.fire('error', new Error('offline'))
    await flushPromises()
    expect(view.find('.c-map-drawing').exists()).toBe(true)
    expect(view.findAll('.c-pin')).toHaveLength(1)
    view.unmount()
  })

  it('shows the map under the Where field once asked, and only when the street map can load', async () => {
    const { default: PinDrop } = await import('./PinDrop.vue')
    const editorJournal = { state: { entries: [] } } as unknown as Journal
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never)
    const closed = mount(PinDrop, { props: { journal: editorJournal, modelValue: '', open: false }, ...withStyle(STYLE) })
    expect(closed.html()).toBe('<!--v-if-->')
    await closed.setProps({ open: true })
    for (let i = 0; i < 5; i++) await flushPromises()
    expect(closed.find('.c-pin-map').exists()).toBe(true)
    expect(closed.text()).toContain('Tap the map where you were')
    closed.unmount()
    const hidden = mount(PinDrop, { props: { journal: editorJournal, modelValue: '51.05, 3.72', open: true }, ...withStyle(undefined) })
    expect(hidden.html()).toBe('<!--v-if-->')
  })
})

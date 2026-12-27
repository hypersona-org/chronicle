import type { OAuthSession } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SelectRoot } from 'reka-ui'
import ChronicleApp from './ChronicleApp.vue'
import { ENTRY, EVENT, PHOTO, TODOS } from './kinds'
import type { Painter } from './sample'
import { SAMPLE } from './sample'
import { sunriseTime } from './sun'
import { BASE, contextOf, FakeStorage, PERSONA } from './test/fake'
import { testSync } from './test/sync'
import { SUITE } from '@/suite/suite'

const TODO_CONTEXT = `${BASE}/shapes/todo/1.4.0/Todo.context.jsonld`
const NOW = new Date(2026, 10, 26, 12, 0)
const painter: Painter = { paint: async () => new Blob([new Uint8Array([0xff, 0xd8])], { type: 'image/jpeg' }) }
/** The fixture checks no token, so the session only has to say it has none. */
const session = { token: () => undefined } as unknown as OAuthSession

let storage: FakeStorage

beforeEach(() => {
  storage = new FakeStorage()
  storage.contexts.set(TODO_CONTEXT, JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'shape', 'Todo.context.jsonld'), 'utf8')))
})

function open(extra: { geocoder?: string, geocoderFetch?: typeof fetch, weather?: boolean, weatherFetch?: typeof fetch, suite?: object } = {}) {
  return mount(ChronicleApp, {
    props: {
      config: { issuer: BASE, parts: { tasks: 'https://tasks.hypersona.test' }, ...(extra.geocoder ? { geocoder: extra.geocoder } : {}), ...(extra.weather ? { weather: { forecast: 'https://api.open-meteo.test', archive: 'https://archive-api.open-meteo.test' } } : {}) },
      ...(extra.geocoderFetch ? { geocoderFetch: extra.geocoderFetch } : {}),
      ...(extra.weatherFetch ? { weatherFetch: extra.weatherFetch } : {}),
      session,
      client: createClient({ base: BASE, persona: PERSONA, fetch: storage.fetch }),
      persona: { id: PERSONA, name: 'Personal' },
      now: NOW,
      fetch: storage.fetch,
      painter,
      sync: testSync(),
    },
    attachTo: document.body,
    ...(extra.suite ? { global: { provide: { [SUITE as symbol]: extra.suite } } } : {}),
  })
}

/** Chronicle with the made-up sample journal in it. */
async function withSample() {
  const app = open()
  await settle()
  await app.findAll('button').find(b => b.text().includes('sample journal'))!.trigger('click')
  await sampleStored()
  return app
}

async function settle() {
  for (let i = 0; i < 20; i++) await flushPromises()
}

/**
 * Waits until every sample entry is stored. The sample stores its people first, so an entry names them by address,
 * and that wait is on the clock, not on a number of promise flushes.
 */
async function sampleStored() {
  const stored = () => [...storage.resources.keys()].filter(iri => storage.kinds(iri).includes(ENTRY)).length
  for (let i = 0; i < 200 && stored() < SAMPLE.length; i++) {
    await new Promise(resolve => setTimeout(resolve, 5))
    await settle()
  }
  await settle()
}

// Loading the sample journal is the heaviest step of these tests: about 0.3 s here, and once 5.9 s on a starved
// shared runner, past Vitest's 5 s default (THU-706). Apart from `sampleStored`, every await in them returns after a
// fixed number of promise flushes, so a longer budget waits on the machine, never on the app.
describe('Chronicle', { timeout: 15_000 }, () => {
  it('starts empty and offers a made-up sample journal, which says it is made up', async () => {
    const app = open()
    await settle()
    expect(app.text()).toContain('Your journal is empty')
    await app.findAll('button').find(b => b.text().includes('sample journal'))!.trigger('click')
    await sampleStored()

    const entries = [...storage.resources.keys()].filter(iri => storage.kinds(iri).includes(ENTRY))
    const photos = [...storage.resources.keys()].filter(iri => storage.kinds(iri).includes(PHOTO))
    expect(entries).toHaveLength(SAMPLE.length)
    expect(photos).toHaveLength(SAMPLE.reduce((sum, s) => sum + s.pictures.length, 0))
    expect(app.text()).toContain('This is a sample journal')
    // The month view of today: the sample's first entry, at its time, with the place and the person.
    expect(app.find('.c-month-name').text()).toBe('November')
    expect(app.text()).toContain('Thursday 26')
    expect(app.text()).toContain('Short morning at the plot')
    expect(app.text()).toContain('Kouter allotments · 3 photos · with Anna')
    expect(app.find('.c-map').text()).toContain('Kouter allotments')
    app.unmount()
  })

  it('shows a to-do another app stored on its day, links to Folio Tasks, and writes nothing about it', async () => {
    storage.put(JSON.stringify({ '@context': TODO_CONTEXT, '@id': 'urn:uuid:t1', '@type': 'Todo', 'name': 'Order seed potatoes', 'actionStatus': 'PotentialActionStatus', 'dateCreated': '2026-11-20T09:00:00Z', 'due': new Date(2026, 10, 26).toISOString() }), 'application/ld+json', [TODOS[0]!])
    storage.put('---\ntime: 08:40\n---\nWords.', 'text/markdown', [ENTRY])
    const app = open()
    await settle()
    const row = app.findAll('.c-moment').find(m => m.text().includes('Order seed potatoes'))!
    expect(row.text()).toContain('Folio Tasks')
    expect(row.text()).toContain('Due today')
    expect(row.find('a').attributes('href')).toBe('https://tasks.hypersona.test')
    const todo = [...storage.resources.keys()].find(iri => storage.kinds(iri).includes(TODOS[0]!))!
    expect(storage.sent.filter(sent => sent.url.startsWith(todo) && sent.method !== 'GET' && sent.method !== 'HEAD')).toEqual([])
    app.unmount()
  })

  it('shows a repeating and a long event of the day in Month and next to the entry', async () => {
    const event = (fields: object) => storage.put(JSON.stringify({ '@context': contextOf('Event'), '@id': '', '@type': 'Event', ...fields }), 'application/ld+json', [EVENT])
    const at = (month: number, day: number, hour: number) => new Date(2026, month, day, hour).toISOString()
    event({ summary: 'Choir practice', start: at(10, 5, 12), end: at(10, 5, 13), recurrence: 'FREQ=WEEKLY' })
    event({ summary: 'Weekend by the sea', start: at(10, 21, 18), end: at(10, 26, 14) })
    const entry = storage.put('Words.', 'text/markdown', [ENTRY])
    storage.resources.get(`${entry}.meta`)!.body += `<${entry}> <http://purl.org/dc/terms/date> "2026-11-26"^^<http://www.w3.org/2001/XMLSchema#date> .\n`
    const app = open()
    await settle()
    const lines = (selector: string) => app.findAll(selector).map(line => line.text().replace(/\s+/gu, ' ')).filter(line => line.includes('alendar'))

    const month = () => lines('.c-moment')
    expect(month()).toHaveLength(2)
    expect(month()[0]).toMatch(/^12:00.*Choir practice/u)
    expect(month()[1]).toMatch(/^Until 14:00.*Weekend by the sea/u)
    await app.find('button[aria-label="2026-11-24"]').trigger('click')
    expect(month()).toHaveLength(1)
    expect(month()[0]).toMatch(/^All day.*Weekend by the sea/u)

    await app.find('.c-tabbar').findAll('button').find(b => b.text() === 'Journal')!.trigger('click')
    await settle()
    for (const list of ['.c-dp-event', '.c-from-day li']) {
      expect(lines(list), list).toHaveLength(2)
      expect(lines(list)[0], list).toContain('12:00')
      expect(lines(list)[1], list).toContain('Until 14:00')
    }
    app.unmount()

    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('760px'), addEventListener: () => undefined, removeEventListener: () => undefined }))
    const phone = open()
    await settle()
    await phone.find('.c-tabbar').findAll('button').find(b => b.text() === 'Journal')!.trigger('click')
    expect(phone.findAll('.c-today-card li').map(line => line.find('small').text())).toEqual(['12:00 · Calendar', 'Until 14:00 · Calendar'])
    phone.unmount()
    vi.unstubAllGlobals()
  })

  it('lists the days of the month with entries in the Timeline, newest first', async () => {
    const app = await withSample()
    await app.find('.c-tabbar').findAll('button').find(b => b.text() === 'Month')!.trigger('click')
    const timeline = app.findAll('[role="tab"]').find(t => t.text() === 'Timeline')!
    await timeline.trigger('mousedown', { button: 0 })
    await timeline.trigger('click')
    await settle()
    const titles = app.findAll('.c-month-timeline .c-day-title').map(t => t.text())
    expect(titles.length).toBeGreaterThan(1)
    const days = titles.map(t => Number(/\d+/.exec(t)?.[0]))
    expect(days).toEqual([...days].sort((a, b) => b - a))
    app.unmount()
  })

  it('offers one + on every page once there is an entry, and starts the entry on the day picked in Month', async () => {
    const app = await withSample()
    const tabs = app.find('.c-tabbar')
    for (const view of ['Journal', 'Month', 'Places', 'People']) {
      await tabs.findAll('button').find(b => b.text() === view)!.trigger('click')
      expect(tabs.findAll('.c-fab'), `the + on ${view}`).toHaveLength(1)
    }
    await tabs.findAll('button').find(b => b.text() === 'Month')!.trigger('click')
    await app.find('button[aria-label="2026-11-12"]').trigger('click')
    await app.find('.c-fab').trigger('click')
    expect(app.find<HTMLInputElement>('input[type="date"]').element.value).toBe('2026-11-12')
    // The + steps aside while the editor is open.
    expect(app.find('.c-fab').exists()).toBe(false)
    app.unmount()
  })

  it('opens an entry at its top on a phone, and goes back to where the list was', async () => {
    const before = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: (query: string) => ({ matches: query.includes('760px'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) })
    const scrolled = vi.spyOn(window, 'scrollTo')
    const app = await withSample()
    await app.find('.c-tabbar').findAll('button').find(b => b.text() === 'Journal')!.trigger('click')
    const at = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(900)
    await app.find('.c-jcard button').trigger('click')
    await settle()
    expect(scrolled).toHaveBeenLastCalledWith(0, 0)
    at.mockReturnValue(0)
    await app.findAll('button').find(b => b.text() === 'Back')!.trigger('click')
    await settle()
    expect(scrolled).toHaveBeenLastCalledWith(0, 900)
    app.unmount()
    at.mockRestore()
    scrolled.mockRestore()
    if (before) Object.defineProperty(window, 'matchMedia', before)
    else Reflect.deleteProperty(window, 'matchMedia')
  })

  it('has no + on the empty journal, which has its own button', async () => {
    const app = open()
    await settle()
    expect(app.text()).toContain('Your journal is empty')
    expect(app.find('.c-fab').exists()).toBe(false)
    app.unmount()
  })

  it('starts an entry with N, in the journal that is open, but not while the person types', async () => {
    const app = await withSample()
    const search = document.createElement('input')
    document.body.append(search)
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }))
    await settle()
    expect(app.find('.c-editor').exists()).toBe(false)
    search.remove()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', metaKey: true }))
    await settle()
    expect(app.find('.c-editor').exists(), 'Cmd+N stays the browser\'s').toBe(false)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }))
    await settle()
    expect(app.find('.c-editor').exists()).toBe(true)
    expect(app.find('input[type="date"]').element).toHaveProperty('value', '2026-11-26')
    expect(app.find('.c-jpick').text()).toBe('Daily')
    app.unmount()
  })

  it('names the sidebar New entry button for its shortcut', async () => {
    const app = await withSample()
    const button = app.find('.c-sidebar .c-new')
    expect(button.text()).toContain('New entry')
    expect(button.attributes('aria-keyshortcuts')).toBe('N')
    await button.trigger('click')
    expect(app.find('.c-editor').exists()).toBe(true)
    app.unmount()
  })

  it('writes an entry from the editor and opens it', async () => {
    const app = open()
    await settle()
    await app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    // The journal is at the top of the editor, and the footer says where the entry goes.
    expect(app.find('.c-editor-head').text()).toContain('New entry in')
    expect(app.find('.c-jpick').text()).toBe('Daily')
    expect(app.find('.c-editor-foot').text()).toContain('Saved in Daily')
    expect(app.find('.c-editor-save').text()).toBe('Create entry')
    await app.find('input[aria-label="Title"]').setValue('Roof for the shed')
    await app.find('textarea').setValue('Anna knows a man with spare tiles.')
    // One Where field: words typed without a pick are the place, not on the map.
    await app.find('input[placeholder="Search a place"]').setValue('Kouter allotments')
    expect(app.find('input[placeholder="Ghent"]').exists()).toBe(false)
    expect(app.find('input[placeholder="51.04, 3.74"]').exists()).toBe(false)
    // Without a weather service the weather is the person's words, as before.
    await app.find('input[placeholder="How was the weather?"]').setValue('-2° and frost')
    // Someone not among the people yet joins the entry and the people of the persona.
    await app.findAll('button').find(b => b.text() === '+ Someone else')!.trigger('click')
    const someone = app.find('input[aria-label="Name of someone else"]')
    await someone.setValue('Jonas Wouters')
    await someone.trigger('keydown', { key: 'Enter' })
    expect(app.find('.c-editor-people').text()).toContain('Jonas Wouters')
    await app.find('form.c-editor').trigger('submit')
    await settle()
    expect(app.find('.c-editor').exists()).toBe(false)
    const entry = [...storage.resources.keys()].find(iri => storage.kinds(iri).includes(ENTRY))!
    const body = String(storage.resources.get(entry)!.body)
    expect(body).toContain('place: Kouter allotments')
    expect(body).toContain('weather: -2° and frost')
    expect(body).not.toContain('weather_from')
    expect(body).not.toContain('geo:')
    expect(storage.metadataOf(entry)).toContain('"Roof for the shed"')
    await app.findAll('.c-nav').find(b => b.text().includes('Journal'))!.trigger('click')
    expect(app.find('.c-entry-title').text()).toBe('Roof for the shed')
    app.unmount()
  })

  it('suggests places as you type, and a pick shows the place with its town and keeps its position', async () => {
    const asked: string[] = []
    const photon = (async (url: string, init: RequestInit) => {
      asked.push(url)
      expect(init.credentials).toBe('omit')
      return new Response(JSON.stringify({ type: 'FeatureCollection', features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: [3.7226285, 51.057922] }, properties: { osm_key: 'place', osm_value: 'neighbourhood', type: 'locality', name: 'Patershol', city: 'Ghent', county: 'East Flanders', country: 'Belgium' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [3.9938822, 51.1013105] }, properties: { type: 'street', name: 'Patershof', city: 'Lokeren', country: 'Belgium' } },
      ] }))
    }) as unknown as typeof fetch
    const app = open({ geocoder: 'https://photon.test', geocoderFetch: photon })
    await settle()
    await app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    await app.find('input[aria-label="Title"]').setValue('Frost walk')
    const placeInput = app.find('input[placeholder="Search a place"]')
    expect(placeInput.attributes('role')).toBe('combobox')
    await placeInput.setValue('Pa')
    await new Promise(resolve => setTimeout(resolve, 350))
    expect(asked).toEqual([])
    await placeInput.setValue('Patersh')
    await new Promise(resolve => setTimeout(resolve, 350))
    await settle()
    expect(asked).toHaveLength(1)
    expect(new URL(asked[0]!).searchParams.get('q')).toBe('Patersh')
    const options = app.findAll('[role="option"]')
    expect(options.map(o => o.text())).toEqual(['PatersholGhent, East Flanders, Belgium', 'PatershofLokeren, Belgium'])
    expect(app.text()).toContain('© OpenStreetMap contributors')
    await placeInput.trigger('keydown', { key: 'ArrowDown' })
    expect(options[1]!.attributes('aria-selected')).toBe('true')
    await placeInput.trigger('keydown', { key: 'ArrowUp' })
    await placeInput.trigger('keydown', { key: 'Enter' })
    expect(app.find('[role="listbox"]').exists()).toBe(false)
    // The field now shows the place and where it is; its town and position go with the entry.
    expect(app.find('.c-where-name').text()).toBe('Patershol')
    expect(app.find('.c-where-town').text()).toBe('Ghent, Belgium')
    await app.find('form.c-editor').trigger('submit')
    await settle()
    const entry = [...storage.resources.keys()].find(iri => storage.kinds(iri).includes(ENTRY))!
    const body = String(storage.resources.get(entry)!.body)
    expect(body).toContain('geo: 51.05792, 3.72263')
    expect(body).toContain('place: Patershol')
    expect(body).toContain('town: Ghent')
    app.unmount()
  })

  it('fills in the weather of the place picked, from Open-Meteo, and keeps words the person writes', async () => {
    const photon = (async () => new Response(JSON.stringify({ features: [
      { geometry: { type: 'Point', coordinates: [3.7226285, 51.057922] }, properties: { osm_key: 'place', osm_value: 'neighbourhood', name: 'Patershol', city: 'Ghent', country: 'Belgium' } },
    ] }))) as unknown as typeof fetch
    const asked: string[] = []
    const hours = Array.from({ length: 24 }, (_, h) => `2026-11-26T${String(h).padStart(2, '0')}:00`)
    const meteo = (async (url: string, init: RequestInit) => {
      asked.push(url)
      expect(init.credentials).toBe('omit')
      expect(init.referrerPolicy).toBe('no-referrer')
      return new Response(JSON.stringify({ hourly: { time: hours, temperature_2m: hours.map(() => -2.2), weather_code: hours.map(() => 0) } }))
    }) as unknown as typeof fetch
    const app = open({ geocoder: 'https://photon.test', geocoderFetch: photon, weather: true, weatherFetch: meteo })
    await settle()
    await app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    await app.find('input[aria-label="Title"]').setValue('Frost walk')
    await app.find('input[type="time"]').setValue('08:11')
    // No place yet: nothing is asked, and the strip says the weather comes with the place.
    await new Promise(resolve => setTimeout(resolve, 600))
    expect(asked).toEqual([])
    expect(app.find('.c-wstrip').text()).toContain('The weather fills in once you say where you were.')
    const placeInput = app.find('input[placeholder="Search a place"]')
    await placeInput.setValue('Patersh')
    await new Promise(resolve => setTimeout(resolve, 350))
    await settle()
    await app.findAll('[role="option"]')[0]!.trigger('click')
    await new Promise(resolve => setTimeout(resolve, 600))
    await settle()
    expect(asked).toHaveLength(1)
    const url = new URL(asked[0]!)
    expect([url.searchParams.get('latitude'), url.searchParams.get('longitude')]).toEqual(['51.06', '3.72'])
    expect(url.searchParams.get('start_date')).toBe('2026-11-26')
    const strip = app.find('.c-wstrip')
    expect(strip.text()).toContain('-2°')
    expect(strip.text()).toContain('Clear sky')
    expect(strip.text()).toContain('Weather at Patershol at 08:11, from Open-Meteo')
    expect(strip.find('a').attributes('href')).toBe('https://open-meteo.com/')
    await app.find('form.c-editor').trigger('submit')
    await settle()
    const entry = [...storage.resources.keys()].find(iri => storage.kinds(iri).includes(ENTRY))!
    expect(String(storage.resources.get(entry)!.body)).toContain('weather: -2° and clear sky\nweather_from: open-meteo\n')

    // Changed by the person: their words stay, and a later change of time asks nothing.
    await app.findAll('.c-nav').find(b => b.text().includes('Journal'))!.trigger('click')
    await app.findAll('button').find(b => b.text().trim() === 'Edit')!.trigger('click')
    await app.findAll('.c-wstrip-action').find(b => b.text() === 'Change')!.trigger('click')
    await app.find('input[placeholder="How was the weather?"]').setValue('-2°, frost on the beds')
    await app.find('input[placeholder="How was the weather?"]').trigger('blur')
    expect(app.find('.c-wstrip').text()).toContain('Your words')
    await app.find('input[type="time"]').setValue('09:30')
    await new Promise(resolve => setTimeout(resolve, 600))
    expect(asked).toHaveLength(1)
    await app.find('form.c-editor').trigger('submit')
    await settle()
    const body = String(storage.resources.get([...storage.resources.keys()].find(iri => storage.kinds(iri).includes(ENTRY))!)!.body)
    expect(body).toContain('weather: -2°, frost on the beds\n')
    expect(body).not.toContain('weather_from')
    app.unmount()
  })

  it('looks the weather up again when the day or time changes after the place, and names the hour it is for', async () => {
    const photon = (async () => new Response(JSON.stringify({ features: [
      { geometry: { type: 'Point', coordinates: [3.7226285, 51.057922] }, properties: { osm_key: 'place', osm_value: 'neighbourhood', name: 'Patershol', city: 'Ghent', country: 'Belgium' } },
    ] }))) as unknown as typeof fetch
    const asked: string[] = []
    let answering = true
    // As many degrees as the hour, so each answer shows which hour was asked for.
    const meteo = (async (url: string) => {
      asked.push(url)
      if (!answering) return new Response('', { status: 503 })
      const day = new URL(url).searchParams.get('start_date')!
      const hours = Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, '0')}:00`)
      return new Response(JSON.stringify({ hourly: { time: hours, temperature_2m: hours.map((_, h) => h), weather_code: hours.map(() => 0) } }))
    }) as unknown as typeof fetch
    const app = open({ geocoder: 'https://photon.test', geocoderFetch: photon, weather: true, weatherFetch: meteo })
    await settle()
    await app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    await app.find('input[type="time"]').setValue('08:00')
    await app.find('input[placeholder="Search a place"]').setValue('Patersh')
    await new Promise(resolve => setTimeout(resolve, 350))
    await settle()
    await app.findAll('[role="option"]')[0]!.trigger('click')
    const wait = async () => {
      await new Promise(resolve => setTimeout(resolve, 600))
      await settle()
    }
    await wait()
    expect(app.find('.c-wstrip').text()).toContain('8°')
    expect(app.find('.c-wstrip').text()).toContain('at 08:00')

    // Safari on iPhone can end the time wheel with only a change event: the weather still follows.
    const time = app.find('input[type="time"]')
    ;(time.element as HTMLInputElement).value = '20:00'
    await time.trigger('change')
    await wait()
    expect(asked).toHaveLength(2)
    expect(app.find('.c-wstrip').text()).toContain('20°')
    expect(app.find('.c-wstrip').text()).toContain('Weather at Patershol at 20:00')

    const day = app.find('input[type="date"]')
    ;(day.element as HTMLInputElement).value = '2026-11-24'
    await day.trigger('change')
    await wait()
    expect(new URL(asked[2]!).searchParams.get('start_date')).toBe('2026-11-24')

    // No answer: the weather stays, named for the hour it is for, and the person can try again.
    answering = false
    await time.setValue('06:00')
    await wait()
    expect(app.find('.c-wstrip').text()).toContain('20°')
    expect(app.find('.c-wstrip').text()).toContain('at 20:00')
    expect(app.find('.c-wstrip').text()).not.toContain('at 06:00')
    expect(app.find('.c-weather-note').text()).toContain('Open-Meteo did not answer')
    answering = true
    await app.find('.c-weather-retry').trigger('click')
    await settle()
    expect(app.find('.c-wstrip').text()).toContain('6°')
    expect(app.find('.c-wstrip').text()).toContain('at 06:00')
    expect(app.find('.c-weather-note').exists()).toBe(false)
    app.unmount()
  })

  it('shows the suite’s persona switcher under the wordmark, with the same menu as Folio', async () => {
    const calls: string[] = []
    const suite = { config: { issuer: BASE, part: 'chronicle', parts: {} }, persona: { id: PERSONA, name: 'Personal' }, part: { name: 'Chronicle' }, lost: false, busy: false,
      lose: () => undefined, fail: () => undefined, connect: () => undefined, another: () => calls.push('another'), manage: () => calls.push('manage'), disconnect: () => calls.push('disconnect'), onDisconnect: () => undefined }
    const app = open({ suite })
    await settle()
    const sidebar = app.find('.c-sidebar')
    const button = sidebar.find('.persona-switch')
    expect(button.text().replace(/\s+/gu, '')).toBe('PPersonalPersona')
    expect(sidebar.text()).not.toContain('Switch persona')
    await button.trigger('click')
    const menu = sidebar.find('.persona-menu')
    expect(menu.text()).toContain('Chronicle works in Personal')
    expect(menu.text()).toContain('Manage what Chronicle can see')
    await menu.find('.menu-primary').trigger('click')
    expect(calls).toEqual(['another'])
    expect(sidebar.find('.persona-menu').exists()).toBe(false)
    await button.trigger('click')
    await sidebar.find('.menu-danger').trigger('click')
    expect(calls).toEqual(['another', 'disconnect'])
    app.unmount()
  })

  it('shows the persona pill on a phone while the journal is empty, as the sidebar is hidden there (THU-673)', async () => {
    const before = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    const asPhone = (query: string) => ({ matches: query.includes('760px'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined })
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: asPhone })
    const calls: string[] = []
    const suite = { config: { issuer: BASE, part: 'chronicle', parts: {} }, persona: { id: PERSONA, name: 'Personal' }, part: { name: 'Chronicle' }, lost: false, busy: false,
      lose: () => undefined, fail: () => undefined, connect: () => undefined, another: () => calls.push('another'), manage: () => calls.push('manage'), disconnect: () => calls.push('disconnect'), onDisconnect: () => undefined }
    const app = open({ suite })
    await settle()
    const main = app.find('.c-main')
    expect(main.text()).toContain('Your journal is empty')
    const pill = main.find('.c-phone-head .persona-switch')
    expect(pill.attributes('aria-label')).toBe('Personal, Persona: switch persona or disconnect')
    await pill.trigger('click')
    await main.find('.menu-danger').trigger('click')
    expect(calls).toEqual(['disconnect'])
    app.unmount()
    if (before) Object.defineProperty(window, 'matchMedia', before)
    else Reflect.deleteProperty(window, 'matchMedia')
  })

  it('keeps the Where field plain text without a geocoder, and says so when search fails', async () => {
    const plain = open()
    await settle()
    await plain.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    expect(plain.find('input[placeholder="Search a place"]').attributes('role')).toBeUndefined()
    plain.unmount()

    const down = (async () => new Response('busy', { status: 503 })) as typeof fetch
    const app = open({ geocoder: 'https://photon.test', geocoderFetch: down })
    await settle()
    await app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    const placeInput = app.find('input[placeholder="Search a place"]')
    await placeInput.setValue('Kouter')
    await new Promise(resolve => setTimeout(resolve, 350))
    await settle()
    expect(app.text()).toContain('Place search is not available right now')
    await placeInput.trigger('keydown', { key: 'Escape' })
    expect(app.text()).not.toContain('Place search is not available right now')
    expect((placeInput.element as HTMLInputElement).value).toBe('Kouter')
    app.unmount()
  })

  it('shows the people and the places of the journal', async () => {
    const app = open()
    await settle()
    await app.findAll('button').find(b => b.text().includes('sample journal'))!.trigger('click')
    await sampleStored()
    await app.findAll('.c-nav').find(b => b.text().includes('People'))!.trigger('click')
    expect(app.text()).toContain('Anna Peeters')
    await app.findAll('.c-person-row').find(b => b.text().includes('Anna'))!.trigger('click')
    expect(app.find('.c-person-name').text()).toBe('Anna Peeters')
    expect(app.find('.c-person-card').attributes('href')).toMatch(/^data:text\/vcard/)
    await app.findAll('.c-nav').find(b => b.text().includes('Places'))!.trigger('click')
    expect(app.find('.c-place-name').text()).toBe('Kouter allotments')
    expect(app.text()).toContain('Places come from what you write in your entries')
    app.unmount()
  })

  it('lists the journals in the sidebar, shows one journal, and gives each day its sunrise', async () => {
    const app = open()
    await settle()
    await app.findAll('button').find(b => b.text().includes('sample journal'))!.trigger('click')
    await sampleStored()
    const plot = SAMPLE.filter(s => s.place === 'Kouter allotments').length
    const shelves = () => app.findAll('.c-shelf').map(b => b.text().replace(/\s+/gu, ' ').trim())
    expect(shelves()).toEqual([`Allotment ${plot}`, `Daily ${SAMPLE.length - plot}`])
    // Worked out on this device from the entry's position and the day, on this device's clock.
    const rise = sunriseTime('2026-11-26', 51.0386, 3.7402)!
    expect(app.find('.c-day-title').text()).toContain(`-2° and frost · sunrise ${rise}`)

    await app.findAll('.c-shelf').find(b => b.text().includes('Allotment'))!.trigger('click')
    expect(app.find('.c-jlist-head h1').text()).toBe('Allotment')
    expect(app.findAll('.c-jrow')).toHaveLength(plot)
    expect(app.find('.c-weather').text()).toContain(`Sunrise ${rise} · Ghent`)
    expect(app.find('.c-weather').text()).toContain('Frost')

    // A new entry written while Allotment is open goes there; the picker at the top offers the journals and a new one.
    await app.find('.c-add').trigger('click')
    const trigger = app.find('.c-editor .c-jpick')
    expect(trigger.text()).toBe('Allotment')
    await trigger.trigger('keydown', { key: 'Enter' })
    await settle()
    const rows = [...document.body.querySelectorAll('.c-jmenu [role="menuitem"]')] as HTMLElement[]
    expect(rows.map(o => o.textContent?.replace(/\s+/gu, ' ').trim())).toEqual([`Allotment${plot} entries`, `Daily${SAMPLE.length - plot} entries`, 'New journal'])
    expect(rows[0]!.dataset.current).toBe('true')
    rows[2]!.click()
    await settle()
    expect(app.find('.c-jpick').text()).toBe('New journal')
    await app.find('input[placeholder="Lisbon in May"]').setValue('Lisbon in May')
    await app.find('input[aria-label="Title"]').setValue('Tram 28')
    await app.find('form.c-editor').trigger('submit')
    await settle()
    expect(shelves()).toContain('Lisbon in May 1')
    expect(app.find('.c-jlist-head h1').text()).toBe('Lisbon in May')
    app.unmount()
  })

  it('opens the journal on a connection made before a newer to-do version, with the to-dos it still covers', async () => {
    // As Hypersona answers a search that names a kind the grant does not give: not found (the grant covers todo 1.2.0).
    storage.refuse = sent => (sent.method === 'POST' && typeof sent.body === 'string' && sent.body.includes(TODOS[0]!) ? 404 : undefined)
    storage.put(JSON.stringify({ '@context': TODO_CONTEXT, '@id': 'urn:uuid:t1', '@type': 'Todo', 'name': 'Order seed potatoes', 'actionStatus': 'PotentialActionStatus', 'dateCreated': '2026-11-20T09:00:00Z', 'due': new Date(2026, 10, 26).toISOString() }), 'application/ld+json', [TODOS[1]!])
    storage.put('---\ntime: 08:40\n---\nWords.', 'text/markdown', [ENTRY])
    const app = open()
    await settle()
    expect(app.text()).not.toContain('Chronicle could not open your journal')
    expect(app.text()).toContain('Order seed potatoes')
    app.unmount()
  })

  it('opens the journal when the connection reads no to-dos or events at all', async () => {
    storage.refuse = sent => (sent.method === 'POST' && typeof sent.body === 'string' && /Todo|Event/u.test(sent.body) ? 404 : undefined)
    storage.put('---\ntime: 08:40\n---\nWords.', 'text/markdown', [ENTRY])
    const app = open()
    await settle()
    expect(app.text()).not.toContain('Chronicle could not open your journal')
    expect(app.find('.c-month-name').text()).toBe('November')
    app.unmount()
  })

  it('says so when the journal cannot be read, and tries again', async () => {
    storage.refuse = sent => (sent.url.endsWith('/storage') ? 503 : undefined)
    const app = open()
    await settle()
    expect(app.text()).toContain('Chronicle could not open your journal')
    storage.refuse = undefined
    await app.findAll('button').find(b => b.text() === 'Try again')!.trigger('click')
    await settle()
    expect(app.text()).toContain('Your journal is empty')
    app.unmount()
  })
})

describe('the month and year picker (THU-796)', () => {
  it('jumps straight to another year and month from the title, and the arrows still step a month', async () => {
    const app = await withSample()
    const [yearPick, monthPick] = app.findAllComponents(SelectRoot)
    expect(app.find('[aria-label="Year, 2026"]').exists()).toBe(true)
    yearPick!.vm.$emit('update:modelValue', '2023')
    await settle()
    expect(app.find('.c-month-name').text()).toBe('November')
    expect(app.find('[aria-label="Year, 2023"]').exists()).toBe(true)
    monthPick!.vm.$emit('update:modelValue', '3')
    await settle()
    expect(app.find('.c-month-name').text()).toBe('March')
    expect(app.find('.c-day-title').text()).toContain('Wednesday 1')
    await app.find('[aria-label="Next month"]').trigger('click')
    await settle()
    expect(app.find('.c-month-name').text()).toBe('April')
    app.unmount()
  })

  it('brings a deleted entry back with Undo', async () => {
    const app = await withSample()
    const entries = () => app.get('.c-sidebar .c-nav .c-count').text()
    const before = entries()
    await app.findAll('.c-sidebar .c-nav')[0]!.trigger('click')
    const title = app.get('.c-entry-title').text()
    await app.findAll('.c-entry button').find(b => b.text() === 'Edit')!.trigger('click')
    await app.get('.c-editor-delete').trigger('click')
    await settle()
    expect(entries()).toBe(String(Number(before) - 1))
    expect(app.get('.c-toast').text()).toContain(title)
    await app.get('.c-toast button').trigger('click')
    await settle()
    expect(entries()).toBe(before)
    expect(app.get('.c-entry-title').text()).toBe(title)
    expect(app.find('.c-toast').exists()).toBe(false)
    app.unmount()
  })

  it('asks before Esc throws away what was written, and closes an untouched entry at once', async () => {
    const app = open()
    await settle()
    const start = () => app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    const escape = async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await settle()
    }
    await start()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Title')
    await escape()
    expect(app.find('.c-editor').exists()).toBe(false)
    await start()
    await app.get('.c-editor textarea').setValue('Leek soup')
    await escape()
    expect(app.get('.c-editor-foot').text()).toContain('Discard this entry?')
    await app.findAll('.c-editor-foot button').find(b => b.text() === 'Keep writing')!.trigger('click')
    expect((app.get('.c-editor textarea').element as HTMLTextAreaElement).value).toBe('Leek soup')
    await escape()
    await app.findAll('.c-editor-foot button').find(b => b.text() === 'Discard')!.trigger('click')
    expect(app.find('.c-editor').exists()).toBe(false)
    app.unmount()
  })

  it.each([
    ['the weather in their own words', 'input[placeholder="How was the weather?"]', 'Frost on the beds'],
    ['the time', 'input[type="time"]', '04:44'],
  ])('asks before Esc throws away %s', async (_what, field, value) => {
    const app = open()
    await settle()
    await app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    await app.get(field).setValue(value)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()
    expect(app.get('.c-editor-foot').text()).toContain('Discard this entry?')
    expect((app.get(field).element as HTMLInputElement).value).toBe(value)
    app.unmount()
  })

  it('opens on the title, and Enter goes on to the words without storing anything', async () => {
    const app = open()
    await settle()
    await app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    const fields = app.findAll('.c-editor input, .c-editor textarea').map(field => field.attributes('aria-label') ?? field.attributes('type'))
    expect(fields.slice(0, 2)).toEqual(['Title', 'Your entry'])
    const title = app.get('input[aria-label="Title"]')
    expect(document.activeElement).toBe(title.element)
    await title.setValue('Leek soup')
    await title.trigger('keydown', { key: 'Enter' })
    expect(document.activeElement).toBe(app.get('.c-editor textarea').element)
    await settle()
    expect([...storage.resources.keys()].filter(iri => storage.kinds(iri).includes(ENTRY))).toEqual([])
    expect(app.find('.c-editor').exists()).toBe(true)
    app.unmount()
  })

  it('stores no entry with nothing in it', async () => {
    const app = open()
    await settle()
    await app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    const save = () => app.get('.c-editor-save').attributes('disabled')
    expect(save()).toBeDefined()
    await app.get('form.c-editor').trigger('submit')
    await settle()
    expect([...storage.resources.keys()].filter(iri => storage.kinds(iri).includes(ENTRY))).toEqual([])
    await app.get('.c-editor textarea').setValue('Leek soup')
    expect(save()).toBeUndefined()
    app.unmount()
  })

  it('leaves an entry the person only looked at as it was, and stores one they changed', async () => {
    const app = await withSample()
    await app.findAll('.c-sidebar .c-nav')[0]!.trigger('click')
    const edit = () => app.findAll('.c-entry button').find(b => b.text() === 'Edit')!.trigger('click')
    const changes = () => storage.sent.filter(sent => !['GET', 'HEAD', 'POST'].includes(sent.method)).length
    const before = changes()
    await edit()
    const words = app.get('.c-editor textarea').element as HTMLTextAreaElement
    expect(document.activeElement).toBe(words)
    expect(words.selectionStart).toBe(words.value.length)
    await app.get('form.c-editor').trigger('submit')
    await settle()
    expect(app.find('.c-editor').exists()).toBe(false)
    expect(changes()).toBe(before)
    await edit()
    await app.get('.c-editor textarea').setValue('Anna brought tiles.')
    await app.get('form.c-editor').trigger('submit')
    await settle()
    expect(changes()).toBeGreaterThan(before)
    expect(app.get('.c-entry').text()).toContain('Anna brought tiles.')
    app.unmount()
  })

  it('does not ask about weather it filled in by itself', async () => {
    const app = open({ weather: true })
    await settle()
    await app.findAll('button').find(b => b.text().includes('Write the first entry'))!.trigger('click')
    const editor = app.getComponent({ name: 'WeatherStrip' })
    editor.vm.$emit('update:modelValue', '4° and clear sky')
    editor.vm.$emit('update:from', 'open-meteo')
    await settle()
    expect(app.get('.c-wstrip').text()).toContain('from Open-Meteo')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()
    expect(app.find('.c-editor').exists()).toBe(false)
    app.unmount()
  })
})

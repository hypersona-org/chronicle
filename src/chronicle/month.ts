import { occurrences } from '@hypersona-org/sdk/recurrence'
import type { CalendarEvent, Entry, Person, Todo } from './journal'
import { sunriseTime } from './sun'

// The month, the day and the places, worked out from what the journal holds. Nothing here reads the network.

export interface Cell {
  /** `YYYY-MM-DD`. */
  date: string
  day: number
}

/** The weeks of a month, Monday first. A day outside the month is `null`. `month` counts from 1. */
export function monthGrid(year: number, month: number): (Cell | null)[][] {
  const days = new Date(year, month, 0).getDate()
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7
  const cells: (Cell | null)[] = Array.from({ length: lead }, () => null)
  for (let day = 1; day <= days; day++) cells.push({ date: isoDate(new Date(year, month - 1, day)), day })
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: (Cell | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/** A date as `YYYY-MM-DD` in the person's own time zone. */
export function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** The local day and time of a stored date and time. A bare date stays the day it names. */
function local(value: string): { day: string, time?: string } {
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return { day: value }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return { day: value.slice(0, 10) }
  const pad = (n: number) => String(n).padStart(2, '0')
  return { day: isoDate(date), time: `${pad(date.getHours())}:${pad(date.getMinutes())}` }
}

export function inMonth(day: string, year: number, month: number): boolean {
  return day.startsWith(`${year}-${String(month).padStart(2, '0')}-`)
}

/**
 * The years the month and year picker offers, newest first: every year with an entry, the year shown and the five
 * years before this one, and next year, with no gaps between them.
 */
export function pickableYears(entries: Entry[], shown: number, thisYear: number): number[] {
  const years = entries.filter(entry => isDay(entry.day)).map(entry => Number(entry.day.slice(0, 4)))
  const from = Math.min(shown, thisYear - 5, ...years)
  const to = Math.max(shown, thisYear + 1, ...years)
  return Array.from({ length: to - from + 1 }, (_, i) => to - i)
}

/** How many entries each month of `year` holds, January first. */
export function entriesByMonth(entries: Entry[], year: number): number[] {
  const counts = Array.from({ length: 12 }, () => 0)
  entries.forEach(entry => {
    if (isDay(entry.day) && entry.day.startsWith(`${year}-`)) counts[Number(entry.day.slice(5, 7)) - 1]!++
  })
  return counts
}

/** How many entries `year` holds. */
export function entriesInYear(entries: Entry[], year: number): number {
  return entries.filter(entry => isDay(entry.day) && entry.day.startsWith(`${year}-`)).length
}

export type DayMark = { kind: 'photo', photo: string } | { kind: 'words' } | undefined

/** What a calendar day shows: the first photo of its entries, a dot for an entry with words only, or nothing. */
export function dayMark(entries: Entry[], date: string): DayMark {
  const that = entries.filter(entry => entry.day === date)
  if (that.length === 0) return undefined
  const photo = that.flatMap(entry => entry.body.photos)[0]
  return photo ? { kind: 'photo', photo: photo.iri } : { kind: 'words' }
}

export type Moment =
  | { kind: 'entry', time?: string, entry: Entry }
  /** `until` is set on the last day of an event of several days, when it ends at a time of that day. */
  | { kind: 'event', time?: string, until?: string, event: CalendarEvent }
  | { kind: 'todo', time?: string, todo: Todo, reason: 'due' | 'done' }

/**
 * The events from one day up to and including another, a repeating one once for each time it happens, with the start
 * and end of that time. Events that happen once are left as they are.
 */
export function happening(events: CalendarEvent[], first: string, last: string): CalendarEvent[] {
  const to = parseDay(last)
  to.setDate(to.getDate() + 1)
  const range = { from: parseDay(first), to }
  return events.flatMap(event => {
    const { recurrence, exceptions: _, ...once } = event
    // An all-day event goes through too: its day is the one of its own time zone, not of this device's.
    return recurrence || event.allDay ? occurrences(event, range).map(time => ({ ...once, ...time })) : [event]
  })
}

/** The time a moment shows: "10:00", or "Until 14:00" on the last day of a long event. */
export function timeLabel(moment: Moment): string | undefined {
  return moment.kind === 'event' && moment.until ? `Until ${moment.until}` : moment.time
}

const DAY = 24 * 60 * 60 * 1000

/** What an event shows on a day: its start time on the first, its end time on the last, neither in between, or nothing at all. */
function eventOn(event: CalendarEvent, date: string): { time?: string, until?: string } | undefined {
  // The day an all-day event ends on is not in it: its end is the midnight after its last day.
  if (event.allDay) {
    const first = event.start.slice(0, 10)
    return date === first || (date > first && date < (event.end ?? '').slice(0, 10)) ? {} : undefined
  }
  const start = local(event.start)
  if (date === start.day) return start.time && start.time !== '00:00' ? { time: start.time } : {}
  // An evening that ends after midnight belongs to the day it began.
  if (!event.end || date < start.day || Date.parse(event.end) - Date.parse(event.start) < DAY) return undefined
  const end = local(event.end)
  if (date < end.day) return {}
  return date === end.day && end.time && end.time !== '00:00' ? { until: end.time } : undefined
}

/**
 * One day: its entries, the calendar events on it (a repeating one on each day it happens, a long one on each day it
 * lasts), and the to-dos due or done on it. Timed moments come first, in time order, then the ones without a time.
 */
export function dayTimeline(date: string, entries: Entry[], events: CalendarEvent[], todos: Todo[]): Moment[] {
  const moments: Moment[] = []
  // An entry without a date has no day for the calendar or the to-dos to fall on.
  if (!isDay(date)) return moments
  entries.filter(entry => entry.day === date).forEach(entry => moments.push({ kind: 'entry', entry, ...(entry.body.time ? { time: entry.body.time } : {}) }))
  for (const event of happening(events, date, date)) {
    const on = eventOn(event, date)
    if (on) moments.push({ kind: 'event', event, ...on })
  }
  for (const todo of todos) {
    const done = todo.done && todo.doneAt ? local(todo.doneAt) : undefined
    if (done?.day === date) {
      moments.push({ kind: 'todo', todo, reason: 'done', ...(done.time ? { time: done.time } : {}) })
      continue
    }
    // A due time is stored as the start of the day, so it shows as a to-do of that day, not at midnight.
    if (todo.due && local(todo.due).day === date) moments.push({ kind: 'todo', todo, reason: 'due' })
  }
  return moments.sort((a, b) => {
    if (a.time && b.time) return a.time.localeCompare(b.time)
    if (a.time) return -1
    if (b.time) return 1
    return 0
  })
}

export interface MonthStats {
  entries: number
  photos: number
  places: number
  /** The person in most entries this month, when someone is in any. */
  companion?: { person: Person, count: number }
}

export function monthStats(entries: Entry[], people: Person[], year: number, month: number): MonthStats {
  const those = entries.filter(entry => inMonth(entry.day, year, month))
  const counts = new Map<Person, number>()
  for (const entry of those) {
    const seen = new Set(entry.about.map(link => people.find(p => p.iri === link || p.record === link)).filter(p => p !== undefined))
    seen.forEach(person => counts.set(person, (counts.get(person) ?? 0) + 1))
  }
  const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name))[0]
  return {
    entries: those.length,
    photos: those.reduce((sum, entry) => sum + entry.body.photos.length, 0),
    places: new Set(those.map(entry => entry.body.place?.toLowerCase()).filter(Boolean)).size,
    ...(top ? { companion: { person: top[0], count: top[1] } } : {}),
  }
}

export interface Place {
  name: string
  geo?: { lat: number, lon: number }
  /** Entries written there, newest first. */
  entries: Entry[]
  /** The newest photo taken there, for the pin. */
  photo?: string
  /** The day of the first entry there, or empty when none of them has a date. */
  since: string
}

/** The places named in these entries. A place is the name as written; the same name in any case is one place. */
export function places(entries: Entry[]): Place[] {
  const byName = new Map<string, Place>()
  for (const entry of [...entries].sort((a, b) => b.day.localeCompare(a.day))) {
    const name = entry.body.place?.trim()
    if (!name) continue
    const key = name.toLowerCase()
    const place = byName.get(key) ?? { name, entries: [], since: '' }
    place.entries.push(entry)
    if (isDay(entry.day) && (place.since === '' || entry.day < place.since)) place.since = entry.day
    place.geo ??= entry.body.geo
    place.photo ??= entry.body.photos[0]?.iri
    byName.set(key, place)
  }
  return [...byName.values()].sort((a, b) => b.entries.length - a.entries.length || a.name.localeCompare(b.name))
}

/**
 * Where each place with a position sits on the drawn map, as fractions of its width and height. The map is fitted to
 * the places, so it says where they are from each other, not on a street map.
 */
export function layout(placed: Place[], margin = 0.16, gap = 0.24): Map<Place, { x: number, y: number }> {
  const withGeo = placed.filter(place => place.geo)
  const result = new Map<Place, { x: number, y: number }>()
  if (withGeo.length === 0) return result
  const lats = withGeo.map(p => p.geo!.lat)
  const lons = withGeo.map(p => p.geo!.lon)
  const [minLat, maxLat, minLon, maxLon] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)]
  // Longitude shrinks with latitude; this keeps distances right for a town or a region.
  const squeeze = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180)
  const span = Math.max((maxLon - minLon) * squeeze, maxLat - minLat, 1e-9)
  for (const place of withGeo) {
    const x = (maxLon - minLon) * squeeze < 1e-9 ? 0.5 : 0.5 + ((place.geo!.lon - (minLon + maxLon) / 2) * squeeze) / span * (1 - 2 * margin)
    const y = maxLat - minLat < 1e-9 ? 0.5 : 0.5 - ((place.geo!.lat - (minLat + maxLat) / 2) / span) * (1 - 2 * margin)
    result.set(place, { x, y })
  }
  spread([...result.values()], gap, margin / 2)
  return result
}

/**
 * Moves pins that would cover each other apart until they are `gap` apart, a little at a time, and keeps them inside
 * the frame. Places in one street stay readable; the order between them stays as written.
 */
export function spread(points: { x: number, y: number }[], gap: number, edge: number): void {
  for (let round = 0; round < 60; round++) {
    let moved = false
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i]!
        const b = points[j]!
        let dx = b.x - a.x
        let dy = b.y - a.y
        const distance = Math.hypot(dx, dy)
        if (distance >= gap) continue
        if (distance < 1e-9) {
          dx = 1
          dy = 0
        }
        const push = (gap - distance) / 2 / Math.max(distance, 1e-9)
        a.x -= dx * push
        a.y -= dy * push
        b.x += dx * push
        b.y += dy * push
        moved = true
      }
    }
    for (const point of points) {
      point.x = Math.min(1 - edge, Math.max(edge, point.x))
      point.y = Math.min(1 - edge, Math.max(edge, point.y))
    }
    if (!moved) return
  }
}

const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long' })
const SHORT_WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long' })

/** Whether `day` is a `YYYY-MM-DD` day. An entry whose metadata has no date has an empty day. */
export function isDay(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/u.test(day)
}

/** What a day without a date says where the day would go. */
export const NO_DATE = 'No date'

export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d)
}

/** "Thursday 26". */
export function dayTitle(day: string): string {
  if (!isDay(day)) return NO_DATE
  const date = parseDay(day)
  return `${WEEKDAY.format(date)} ${date.getDate()}`
}

/** "THURSDAY 26 NOVEMBER 2026". */
export function dayLong(day: string, withYear = true): string {
  if (!isDay(day)) return NO_DATE
  const date = parseDay(day)
  return `${WEEKDAY.format(date)} ${date.getDate()} ${MONTH.format(date)}${withYear ? ` ${date.getFullYear()}` : ''}`
}

/** "Thu", or nothing for an entry without a date. */
export function weekdayShort(day: string): string {
  if (!isDay(day)) return ''
  return SHORT_WEEKDAY.format(parseDay(day))
}

/** "26", or a dash for an entry without a date. */
export function dayOfMonth(day: string): string {
  return isDay(day) ? String(parseDay(day).getDate()) : '–'
}

export function monthName(month: number): string {
  return MONTH.format(new Date(2026, month - 1, 1))
}

export interface DaySky {
  /** The weather as the entry says it. */
  weather?: string
  /** The place the sunrise is for. */
  place?: string
  /** The town of that place, when the entry names one. */
  town?: string
  /** `HH:MM` on this device's clock, from the entry's position and the day. */
  sunrise?: string
}

/**
 * The weather and the sunrise of a day, from what its entries say. The weather is the first entry's that names one;
 * the sunrise is worked out for the first entry with a position (see `sun.ts`), so `entry` first when given.
 */
export function daySky(day: string, entries: Entry[], entry?: Entry, timeZone?: string): DaySky {
  const ofDay = [...(entry ? [entry] : []), ...entries.filter(e => e.day === day && e !== entry)]
  const weather = ofDay.find(e => e.body.weather)?.body.weather
  const placed = ofDay.find(e => e.body.geo)
  const rise = placed?.body.geo && isDay(day) ? sunriseTime(day, placed.body.geo.lat, placed.body.geo.lon, timeZone) : undefined
  const where = (rise ? placed : undefined) ?? ofDay.find(e => e.body.place || e.body.town)
  const place = where?.body.place
  const town = where?.body.town
  return { ...(weather ? { weather } : {}), ...(place ? { place } : {}), ...(town ? { town } : {}), ...(rise ? { sunrise: rise } : {}) }
}

/** A count with its noun, singular for one: "1 entry", "3 entries". */
export function counted(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

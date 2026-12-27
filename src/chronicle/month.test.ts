import { describe, expect, it } from 'vitest'
import type { CalendarEvent, Entry, Person, Todo } from './journal'
import { counted, dayLong, dayMark, dayOfMonth, daySky, dayTimeline, dayTitle, entriesByMonth, entriesInYear, happening, isDay, layout, monthGrid, monthStats, pickableYears, places, weekdayShort } from './month'

const anna: Person = { iri: 'urn:uuid:anna', node: 'urn:uuid:anna', record: 'https://h.test/r/anna', name: 'Anna Peeters', email: [], telephone: [] }

function entry(day: string, extra: Partial<Entry['body']> = {}, about: string[] = []): Entry {
  return { iri: `https://h.test/r/${day}-${extra.time ?? ''}`, title: day, day, about, journal: 'daily', body: { text: '', photos: [], ...extra } }
}

describe('the month', () => {
  it('lays November 2026 out Monday first', () => {
    const weeks = monthGrid(2026, 11)
    expect(weeks).toHaveLength(6)
    expect(weeks[0]!.slice(0, 6).every(cell => cell === null)).toBe(true)
    expect(weeks[0]![6]).toEqual({ date: '2026-11-01', day: 1 })
    expect(weeks[5]![0]).toEqual({ date: '2026-11-30', day: 30 })
  })

  it('marks a day with its first photo, or a dot for words only', () => {
    const entries = [entry('2026-11-26', { photos: [{ iri: 'p1', caption: '' }] }), entry('2026-11-25')]
    expect(dayMark(entries, '2026-11-26')).toEqual({ kind: 'photo', photo: 'p1' })
    expect(dayMark(entries, '2026-11-25')).toEqual({ kind: 'words' })
    expect(dayMark(entries, '2026-11-24')).toBeUndefined()
  })

  it('puts entries, events and to-dos of a day in time order', () => {
    const events: CalendarEvent[] = [{ iri: 'e1', summary: 'Coffee with Anna', start: new Date(2026, 10, 26, 10, 0).toISOString(), attendees: [] }]
    const todos: Todo[] = [
      { iri: 't1', name: 'Order seed potatoes', done: false, due: new Date(2026, 10, 26).toISOString() },
      { iri: 't2', name: 'Fix the gate', done: true, doneAt: new Date(2026, 10, 26, 7, 30).toISOString(), due: new Date(2026, 10, 20).toISOString() },
      { iri: 't3', name: 'Another day', done: false, due: new Date(2026, 10, 27).toISOString() },
    ]
    const moments = dayTimeline('2026-11-26', [entry('2026-11-26', { time: '08:40' })], events, todos)
    expect(moments.map(m => [m.kind, m.time])).toEqual([['todo', '07:30'], ['entry', '08:40'], ['event', '10:00'], ['todo', undefined]])
  })

  it('puts a repeating event on every day it happens, without the times that are skipped', () => {
    // Noon, so that it is the same day in every time zone the tests run in.
    const lesson: CalendarEvent = { iri: 'e1', summary: 'Piano lesson', start: '2027-01-12T12:00:00Z', end: '2027-01-12T12:45:00Z', recurrence: 'FREQ=WEEKLY;BYDAY=TU;UNTIL=20270223', timeZone: 'UTC', exceptions: ['2027-02-09T12:00:00Z'], attendees: [] }
    const on = (day: string) => dayTimeline(day, [], [lesson], []).map(m => m.kind === 'event' && m.event.start.slice(0, 10))
    expect(on('2027-01-12')).toEqual(['2027-01-12'])
    expect(on('2027-01-26')).toEqual(['2027-01-26'])
    for (const none of ['2027-01-05', '2027-01-13', '2027-02-09', '2027-03-02']) expect(on(none)).toEqual([])
    const february = happening([lesson], '2027-02-01', '2027-02-28')
    expect(february.map(event => [event.start.slice(0, 10), event.recurrence])).toEqual([['2027-02-02', undefined], ['2027-02-16', undefined], ['2027-02-23', undefined]])
  })

  it('puts an all-day event on its own day without a time, wherever the person is', () => {
    const holiday: CalendarEvent = { iri: 'e1', summary: 'Holiday', start: '2027-05-13T00:00:00+14:00', end: '2027-05-14T00:00:00+14:00', timeZone: 'Pacific/Kiritimati', allDay: true, attendees: [] }
    const birthday = { ...holiday, iri: 'e2', start: '2020-05-13T00:00:00+14:00', end: '2020-05-14T00:00:00+14:00', recurrence: 'FREQ=YEARLY' }
    expect(dayTimeline('2027-05-13', [], [holiday, birthday], []).map(m => [m.kind, m.time])).toEqual([['event', undefined], ['event', undefined]])
    expect(dayTimeline('2027-05-12', [], [holiday, birthday], [])).toEqual([])
  })

  it('puts an event of several days on each of its days, and ends it where it ends', () => {
    const show = (event: Partial<CalendarEvent>, days: string[]) => days.map(day =>
      dayTimeline(day, [], [{ iri: 'e1', summary: 'Away', start: '', attendees: [], ...event }], []).map(m => m.kind === 'event' ? m.time ?? (m.until ? `until ${m.until}` : 'all day') : '')[0])
    const at = (day: number, hour: number) => new Date(2027, 3, day, hour).toISOString()

    const holiday = { start: '2027-04-05T00:00:00+02:00', end: '2027-04-08T00:00:00+02:00', timeZone: 'Europe/Brussels', allDay: true }
    const week = ['2027-04-04', '2027-04-05', '2027-04-06', '2027-04-07', '2027-04-08']
    expect(show(holiday, week)).toEqual([undefined, 'all day', 'all day', 'all day', undefined])
    // A repeating one, on the days of a later time.
    expect(show({ ...holiday, start: '2026-04-05T00:00:00+02:00', end: '2026-04-08T00:00:00+02:00', recurrence: 'FREQ=YEARLY' }, week)).toEqual([undefined, 'all day', 'all day', 'all day', undefined])
    expect(show({ ...holiday, end: undefined }, week)).toEqual([undefined, 'all day', undefined, undefined, undefined])

    expect(show({ start: at(5, 9), end: at(7, 14) }, week)).toEqual([undefined, '09:00', 'all day', 'until 14:00', undefined])
    expect(show({ start: at(5, 9), end: at(7, 0) }, week)).toEqual([undefined, '09:00', 'all day', undefined, undefined])
    // An evening past midnight, and an event without an end.
    expect(show({ start: at(5, 20), end: at(6, 2) }, week)).toEqual([undefined, '20:00', undefined, undefined, undefined])
    expect(show({ start: at(5, 20) }, week)).toEqual([undefined, '20:00', undefined, undefined, undefined])
  })

  it('counts the month, and who was there most', () => {
    const entries = [entry('2026-11-26', { place: 'Kouter', photos: [{ iri: 'a', caption: '' }, { iri: 'b', caption: '' }] }, [anna.iri]), entry('2026-11-20', { place: 'kouter' }, [anna.record!]), entry('2026-10-31', { place: 'Elsewhere' })]
    expect(monthStats(entries, [anna], 2026, 11)).toEqual({ entries: 2, photos: 2, places: 1, companion: { person: anna, count: 2 } })
  })

  it('makes one place of the same name, and fits the map to the places', () => {
    const found = places([
      entry('2026-11-26', { place: 'Kouter', geo: { lat: 51.04, lon: 3.74 }, photos: [{ iri: 'p', caption: '' }] }),
      entry('2026-11-02', { place: 'kouter' }),
      entry('2026-11-10', { place: 'The dyke', geo: { lat: 51.02, lon: 3.76 } }),
      entry('2026-11-11', { place: 'Somewhere unwritten' }),
    ])
    expect(found.map(p => [p.name, p.entries.length, p.since, p.photo])).toEqual([['Kouter', 2, '2026-11-02', 'p'], ['Somewhere unwritten', 1, '2026-11-11', undefined], ['The dyke', 1, '2026-11-10', undefined]])
    const at = layout(found)
    expect(at.size).toBe(2)
    const kouter = at.get(found[0]!)!
    const dyke = at.get(found[2]!)!
    expect(kouter.y).toBeLessThan(dyke.y)
    expect(kouter.x).toBeLessThan(dyke.x)
    for (const point of at.values()) {
      expect(point.x).toBeGreaterThanOrEqual(0)
      expect(point.x).toBeLessThanOrEqual(1)
    }
  })
})

describe('the drawn map', () => {
  it('keeps two places in one street far enough apart to read both names', () => {
    const found = places([
      entry('2026-12-02', { place: 'Ghent centre', geo: { lat: 51.0569, lon: 3.7213 } }),
      entry('2026-12-06', { place: 'Café on the square', geo: { lat: 51.0541, lon: 3.7276 } }),
      entry('2026-12-16', { place: 'The dyke', geo: { lat: 51.0252, lon: 3.7611 } }),
    ])
    const [cafe, ghent] = ['Café on the square', 'Ghent centre'].map(name => layout(found).get(found.find(p => p.name === name)!)!)
    expect(Math.hypot(cafe!.x - ghent!.x, cafe!.y - ghent!.y)).toBeGreaterThanOrEqual(0.239)
  })
})

describe('the month and year picker', () => {
  it('offers every year from the oldest entry to next year, newest first', () => {
    const entries = [entry('2014-03-02'), entry('2026-11-20'), entry('')]
    expect(pickableYears(entries, 2026, 2026)).toEqual(Array.from({ length: 14 }, (_, i) => 2027 - i))
  })

  it('offers the five years before this one and next year when the journal is new, and keeps the year shown', () => {
    expect(pickableYears([], 2026, 2026)).toEqual([2027, 2026, 2025, 2024, 2023, 2022, 2021])
    expect(pickableYears([], 2031, 2026)).toEqual([2031, 2030, 2029, 2028, 2027, 2026, 2025, 2024, 2023, 2022, 2021])
  })

  it('counts the entries of each month of a year, and of the year', () => {
    const entries = [entry('2026-01-05'), entry('2026-01-09', { time: '08:00' }), entry('2026-12-01'), entry('2025-01-05'), entry('')]
    expect(entriesByMonth(entries, 2026)).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
    expect(entriesInYear(entries, 2026)).toBe(3)
    expect(entriesInYear(entries, 2024)).toBe(0)
  })
})

describe('the sky of a day', () => {
  it('takes the weather from the entry and works the sunrise out from its position', () => {
    const plot = entry('2026-11-26', { weather: '-2° and frost', place: 'Kouter allotments', town: 'Ghent', geo: { lat: 51.0386, lon: 3.7402 } })
    expect(daySky('2026-11-26', [plot], undefined, 'Europe/Brussels')).toEqual({ weather: '-2° and frost', place: 'Kouter allotments', town: 'Ghent', sunrise: '08:19' })
  })

  it('says no sunrise for a day whose entries have no position, and nothing for a day without entries', () => {
    expect(daySky('2026-11-26', [entry('2026-11-26', { weather: 'Rain', place: 'Home' })])).toEqual({ weather: 'Rain', place: 'Home' })
    expect(daySky('2026-11-25', [entry('2026-11-26', { weather: 'Rain' })])).toEqual({})
  })
})

describe('counted', () => {
  it('says one entry, and two entries', () => {
    expect(counted(1, 'entry', 'entries')).toBe('1 entry')
    expect(counted(0, 'entry', 'entries')).toBe('0 entries')
    expect(counted(2, 'photo', 'photos')).toBe('2 photos')
  })
})

describe('an entry without a date (THU-674)', () => {
  it('says "No date" where a day would go, and never throws', () => {
    expect(isDay('')).toBe(false)
    expect(isDay('2026-11-26')).toBe(true)
    expect(dayLong('')).toBe('No date')
    expect(dayLong('', false)).toBe('No date')
    expect(dayTitle('')).toBe('No date')
    expect(weekdayShort('')).toBe('')
    expect(dayOfMonth('')).toBe('–')
    expect(dayOfMonth('2026-11-26')).toBe('26')
  })

  it('has no sunrise, no calendar and no to-dos, and leaves the first day of a place to the dated entries', () => {
    const undated = entry('', { place: 'Kouter allotments', geo: { lat: 51.0386, lon: 3.7402 } })
    const event: CalendarEvent = { iri: 'urn:uuid:e', summary: 'Market', start: '2026-11-26T09:00:00', attendees: [] }
    expect(daySky('', [undated], undated)).toEqual({ place: 'Kouter allotments' })
    expect(dayTimeline('', [undated], [event], [])).toEqual([])
    expect(places([undated, entry('2026-11-20', { place: 'Kouter allotments' })])[0]?.since).toBe('2026-11-20')
    expect(places([undated])[0]?.since).toBe('')
  })
})

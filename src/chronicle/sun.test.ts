import { describe, expect, it } from 'vitest'
import { sunrise, sunriseTime } from './sun'

const GHENT = { lat: 51.0543, lon: 3.7174 }

/** Minutes between the computed sunrise and a reference time on the clock of `timeZone`. */
function off(day: string, lat: number, lon: number, timeZone: string, expected: string): number {
  const [h, m] = sunriseTime(day, lat, lon, timeZone)!.split(':').map(Number) as [number, number]
  const [eh, em] = expected.split(':').map(Number) as [number, number]
  return Math.abs(h * 60 + m - (eh * 60 + em))
}

// Reference times from an independent implementation of the NOAA formulas (Python astral 3), to the minute.
describe('sunrise', () => {
  it('matches known sunrises in Ghent through the year, within a minute', () => {
    expect(off('2026-11-26', GHENT.lat, GHENT.lon, 'Europe/Brussels', '08:19')).toBeLessThanOrEqual(1)
    expect(off('2026-06-21', GHENT.lat, GHENT.lon, 'Europe/Brussels', '05:30')).toBeLessThanOrEqual(1)
    expect(off('2026-12-21', GHENT.lat, GHENT.lon, 'Europe/Brussels', '08:46')).toBeLessThanOrEqual(1)
  })

  it('works west of Greenwich and south of the equator', () => {
    expect(off('2026-05-15', 38.7223, -9.1393, 'Europe/Lisbon', '06:24')).toBeLessThanOrEqual(1)
    expect(off('2026-01-01', -33.8688, 151.2093, 'Australia/Sydney', '05:47')).toBeLessThanOrEqual(1)
  })

  it('has no sunrise in the polar night or under the midnight sun', () => {
    expect(sunrise('2026-12-21', 78.22, 15.65)).toBeUndefined()
    expect(sunrise('2026-06-21', 78.22, 15.65)).toBeUndefined()
  })

  it('refuses a day that is not a date', () => {
    expect(sunrise('November', GHENT.lat, GHENT.lon)).toBeUndefined()
    expect(sunriseTime('', GHENT.lat, GHENT.lon)).toBeUndefined()
    expect(sunrise('2026-02-31', GHENT.lat, GHENT.lon)).toBeUndefined()
  })
})

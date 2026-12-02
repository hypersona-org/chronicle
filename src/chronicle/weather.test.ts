import { describe as group, expect, it } from 'vitest'
import { describe, lookUpWeather, parseWeather, weatherUrl } from './weather'

const SERVICE = { forecast: 'https://api.open-meteo.com', archive: 'https://archive-api.open-meteo.com' }
const GHENT = { lat: 51.05830, lon: 3.72510 }
const HOURS = Array.from({ length: 24 }, (_, h) => `2026-11-26T${String(h).padStart(2, '0')}:00`)
const answer = (temperature: (h: number) => number, code: (h: number) => number) => ({
  hourly: { time: HOURS, temperature_2m: HOURS.map((_, h) => temperature(h)), weather_code: HOURS.map((_, h) => code(h)) },
})

group('weatherUrl', () => {
  it('asks the forecast API for a recent day, at a position rounded to about 1 km, in the place’s own time', () => {
    const url = new URL(weatherUrl(SERVICE, GHENT, '2026-11-26', '2026-11-26')!)
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast')
    expect(url.searchParams.get('latitude')).toBe('51.06')
    expect(url.searchParams.get('longitude')).toBe('3.73')
    expect(url.searchParams.get('hourly')).toBe('temperature_2m,weather_code')
    expect(url.searchParams.get('timezone')).toBe('auto')
    expect(url.searchParams.get('start_date')).toBe('2026-11-26')
    expect(url.searchParams.get('end_date')).toBe('2026-11-26')
  })

  it('asks the archive for a day more than three months back', () => {
    expect(weatherUrl(SERVICE, GHENT, '2026-05-01', '2026-11-26')).toMatch(/^https:\/\/archive-api\.open-meteo\.com\/v1\/archive\?/)
    expect(weatherUrl(SERVICE, GHENT, '2026-08-28', '2026-11-26')).toMatch(/^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/)
  })

  it('has nothing to ask for a day too far ahead, or an old day without an archive', () => {
    expect(weatherUrl(SERVICE, GHENT, '2026-12-11', '2026-11-26')).toMatch(/forecast/)
    expect(weatherUrl(SERVICE, GHENT, '2026-12-12', '2026-11-26')).toBeUndefined()
    expect(weatherUrl({ forecast: SERVICE.forecast }, GHENT, '2026-05-01', '2026-11-26')).toBeUndefined()
    expect(weatherUrl(SERVICE, GHENT, 'not a day', '2026-11-26')).toBeUndefined()
  })
})

group('parseWeather', () => {
  it('reads the hour nearest the entry’s time', () => {
    const body = answer(h => h - 10.4, h => (h === 8 ? 0 : 61))
    expect(parseWeather(body, '08:11')).toEqual({ degrees: -2, sky: 'clear sky' })
    expect(parseWeather(body, '07:45')).toEqual({ degrees: -2, sky: 'clear sky' })
    expect(parseWeather(body, '08:40')).toEqual({ degrees: -1, sky: 'light rain' })
  })

  it('uses noon without a time, and never reads past the last hour', () => {
    const body = answer(h => h, () => 3)
    expect(parseWeather(body)).toEqual({ degrees: 12, sky: 'overcast' })
    expect(parseWeather(body, '23:50')).toEqual({ degrees: 23, sky: 'overcast' })
  })

  it('gives a plain 0 for a temperature just below zero', () => {
    expect(Object.is(parseWeather(answer(() => -0.3, () => 0), '10:00')!.degrees, 0)).toBe(true)
  })

  it('gives nothing for an answer it cannot read or a code it does not know', () => {
    expect(parseWeather({})).toBeUndefined()
    expect(parseWeather({ hourly: { time: HOURS, temperature_2m: [], weather_code: [] } })).toBeUndefined()
    expect(parseWeather(answer(() => 5, () => 42), '10:00')).toBeUndefined()
    expect(parseWeather(null)).toBeUndefined()
  })
})

group('describe', () => {
  it('writes the weather the way an entry keeps it', () => {
    expect(describe({ degrees: -2, sky: 'clear sky' })).toBe('-2° and clear sky')
  })
})

group('lookUpWeather', () => {
  it('sends no cookie and no referrer, and reads the answer', async () => {
    const asked: [string, RequestInit | undefined][] = []
    const fetch = (async (url: string, init?: RequestInit) => {
      asked.push([url, init])
      return new Response(JSON.stringify(answer(() => -2, () => 0)), { status: 200 })
    }) as unknown as typeof globalThis.fetch
    await expect(lookUpWeather(SERVICE, GHENT, '2026-11-26', '08:11', '2026-11-26', { fetch })).resolves.toEqual({ degrees: -2, sky: 'clear sky' })
    expect(asked).toHaveLength(1)
    expect(asked[0][1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
  })

  it('asks nothing for a day no service covers, and fails on an error answer', async () => {
    let calls = 0
    const fetch = (async () => {
      calls++
      return new Response('busy', { status: 429 })
    }) as unknown as typeof globalThis.fetch
    await expect(lookUpWeather(SERVICE, GHENT, '2027-02-01', '08:00', '2026-11-26', { fetch })).resolves.toBeUndefined()
    expect(calls).toBe(0)
    await expect(lookUpWeather(SERVICE, GHENT, '2026-11-26', '08:00', '2026-11-26', { fetch })).rejects.toThrow('429')
  })
})

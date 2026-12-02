import type { InjectionKey } from 'vue'

/**
 * Where Chronicle looks up the weather of an entry, from `/config.json` (`weather`): Open-Meteo's forecast API, which
 * also answers for the last three months, and its archive API for older days. Absent: no lookup, the person writes
 * the weather. Open-Meteo's free API is for non-commercial use, which Chronicle is (it is free), with CC BY 4.0 data.
 */
export interface WeatherService {
  /** Open-Meteo's forecast API, such as `https://api.open-meteo.com`. */
  forecast: string
  /** Open-Meteo's archive API, such as `https://archive-api.open-meteo.com`. */
  archive?: string
}

export const WEATHER: InjectionKey<WeatherService | undefined> = Symbol('chronicle weather')

/** The weather of one hour at one place. */
export interface Weather {
  /** Degrees Celsius, rounded. */
  degrees: number
  /** The sky, in words: "clear sky", "light rain". */
  sky: string
}

/** The forecast API keeps past hours this many days back; older days go to the archive. */
export const FORECAST_PAST_DAYS = 90
/** And looks this many days ahead. */
export const FORECAST_DAYS_AHEAD = 15

/** The WMO weather codes Open-Meteo answers with, in words that follow "and" ("-2° and clear sky"). */
const SKY: Record<number, string> = {
  0: 'clear sky',
  1: 'mostly clear',
  2: 'partly cloudy',
  3: 'overcast',
  45: 'fog',
  48: 'freezing fog',
  51: 'light drizzle',
  53: 'drizzle',
  55: 'heavy drizzle',
  56: 'freezing drizzle',
  57: 'freezing drizzle',
  61: 'light rain',
  63: 'rain',
  65: 'heavy rain',
  66: 'freezing rain',
  67: 'freezing rain',
  71: 'light snow',
  73: 'snow',
  75: 'heavy snow',
  77: 'snow grains',
  80: 'light showers',
  81: 'showers',
  82: 'heavy showers',
  85: 'snow showers',
  86: 'heavy snow showers',
  95: 'thunderstorms',
  96: 'thunderstorms with hail',
  99: 'thunderstorms with hail',
}

/** "-2° and clear sky": the form an entry keeps its weather in, so the day card shows the degrees large. */
export function describe(weather: Weather): string {
  return `${weather.degrees}° and ${weather.sky}`
}

/** Days from `from` to `day`, both `YYYY-MM-DD`, counted in whole calendar days. */
function daysBetween(from: string, day: string): number {
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/**
 * The address to ask for the weather of `day` at `hour` near a point, or undefined when no service covers that day
 * (too far ahead, or older than three months without an archive). The position is rounded to two decimals, about
 * 1 km, so the service learns roughly where, not the exact spot. Times are the place's own (`timezone=auto`).
 */
export function weatherUrl(service: WeatherService, at: { lat: number, lon: number }, day: string, today: string): string | undefined {
  const ago = daysBetween(day, today)
  if (Number.isNaN(ago) || -ago > FORECAST_DAYS_AHEAD) return undefined
  const base = ago > FORECAST_PAST_DAYS ? service.archive : service.forecast
  if (!base) return undefined
  const url = new URL(ago > FORECAST_PAST_DAYS ? 'v1/archive' : 'v1/forecast', base.endsWith('/') ? base : `${base}/`)
  url.searchParams.set('latitude', at.lat.toFixed(2))
  url.searchParams.set('longitude', at.lon.toFixed(2))
  url.searchParams.set('hourly', 'temperature_2m,weather_code')
  url.searchParams.set('timezone', 'auto')
  url.searchParams.set('start_date', day)
  url.searchParams.set('end_date', day)
  return url.toString()
}

/** Reads the hour `HH:MM` (rounded to the nearest hour, noon when absent) out of Open-Meteo's hourly answer. */
export function parseWeather(body: unknown, time?: string): Weather | undefined {
  const hourly = (body as { hourly?: { time?: unknown, temperature_2m?: unknown, weather_code?: unknown } })?.hourly
  const times = hourly?.time
  const temperatures = hourly?.temperature_2m
  const codes = hourly?.weather_code
  if (!Array.isArray(times) || !Array.isArray(temperatures) || !Array.isArray(codes)) return undefined
  const [h, m] = (time ?? '12:00').split(':').map(Number)
  const hour = Math.min(23, (Number.isFinite(h) ? h : 12) + ((Number.isFinite(m) ? m : 0) >= 30 ? 1 : 0))
  const at = times.findIndex(t => typeof t === 'string' && Number(t.slice(11, 13)) === hour)
  const degrees = temperatures[at]
  const code = codes[at]
  if (at < 0 || typeof degrees !== 'number' || typeof code !== 'number') return undefined
  const sky = SKY[code]
  if (!sky) return undefined
  // Math.round(-0.4) is -0, which would print as "0°" anyway; keep it a plain 0.
  return { degrees: Math.round(degrees) || 0, sky }
}

export interface LookupOptions {
  fetch?: typeof fetch
  signal?: AbortSignal
}

/**
 * Looks up the weather of an entry. Only the day, the rounded position and the list of values asked for leave the
 * browser: no token, no cookie, no referrer. Undefined when no service covers the day or the answer names no weather.
 */
export async function lookUpWeather(service: WeatherService, at: { lat: number, lon: number }, day: string, time: string | undefined, today: string, options: LookupOptions = {}): Promise<Weather | undefined> {
  const url = weatherUrl(service, at, day, today)
  if (!url) return undefined
  const fetchImpl = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const response = await fetchImpl(url, { credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' }, signal: options.signal })
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`)
  return parseWeather(await response.json(), time)
}

// Sunrise from a position and a day, worked out in the browser with the formulas of NOAA's solar calculator
// (https://gml.noaa.gov/grad/solcalc/calcdetails.html, after Meeus). No weather or location service is asked, so where the person was
// never leaves the device. The result is within a minute of NOAA's own calculator for places outside the polar
// circles, which is all a journal needs.

const RAD = Math.PI / 180
/** The sun's centre 0.833° below the horizon: refraction and the sun's radius, as NOAA uses for sunrise. */
const ZENITH = 90.833 * RAD

/**
 * The moment the sun rises on `day` (`YYYY-MM-DD`, the date where the person was) at `lat`, `lon`. Undefined when the
 * sun does not rise or does not set that day (polar night or midnight sun), or the day is not a date.
 */
export function sunrise(day: string, lat: number, lon: number): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(day)
  if (!match) return undefined
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const midnight = Date.UTC(year, month - 1, date)
  if (new Date(midnight).getUTCDate() !== date || month > 12) return undefined
  // Local solar time of sunrise is about 6:00; start there and work it out again from each answer.
  let minutes = 720 - 4 * lon - 360
  for (let i = 0; i < 3; i++) {
    const next = riseMinutes(midnight / 86_400_000 + 2440587.5 + minutes / 1440, lat, lon)
    if (next === undefined) return undefined
    minutes = next
  }
  return new Date(midnight + Math.round(minutes * 60) * 1000)
}

/** Sunrise as `HH:MM` on the clock of `timeZone`, the browser's own when none is given. */
export function sunriseTime(day: string, lat: number, lon: number, timeZone?: string): string | undefined {
  const rise = sunrise(day, lat, lon)
  if (rise === undefined) return undefined
  // The clock drops the seconds; half a minute more rounds to the nearest minute.
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(timeZone ? { timeZone } : {}) }).format(rise.getTime() + 30_000)
}

/** Minutes after midnight UTC that the sun rises, with the sun's place worked out for `jd` (a Julian day). */
function riseMinutes(jd: number, lat: number, lon: number): number | undefined {
  const t = (jd - 2451545) / 36525
  const l0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t)
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
  const c = Math.sin(m * RAD) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(2 * m * RAD) * (0.019993 - 0.000101 * t) + Math.sin(3 * m * RAD) * 0.000289
  const omega = 125.04 - 1934.136 * t
  const lambda = l0 + c - 0.00569 - 0.00478 * Math.sin(omega * RAD)
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60
  const eps = (eps0 + 0.00256 * Math.cos(omega * RAD)) * RAD
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda * RAD))
  const y = Math.tan(eps / 2) ** 2
  const [L, M] = [l0 * RAD, m * RAD]
  const eqTime = 4 / RAD * (y * Math.sin(2 * L) - 2 * e * Math.sin(M) + 4 * e * y * Math.sin(M) * Math.cos(2 * L) - 0.5 * y * y * Math.sin(4 * L) - 1.25 * e * e * Math.sin(2 * M))
  const phi = lat * RAD
  const cosHa = Math.cos(ZENITH) / (Math.cos(phi) * Math.cos(decl)) - Math.tan(phi) * Math.tan(decl)
  if (cosHa < -1 || cosHa > 1) return undefined
  return 720 - 4 * (lon + Math.acos(cosHa) / RAD) - eqTime
}

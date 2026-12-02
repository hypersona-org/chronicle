// The Markdown of a journal entry. The journal package keeps the title, the day and the people in the entry's metadata.
// What it has no term for yet (where and in which town, at what time, the weather) sits in a small front matter block at the top of the
// file, the way Markdown journals and notes apps keep it, so it is still the person's own words in a file they can
// read anywhere. Photos are Markdown images that link to the Photo files.

export interface EntryText {
  /** The words, without the front matter and the photo lines. */
  text: string
  /** The place named in the entry, as written. */
  place?: string
  /** The town or city the place is in, as written, for short lines such as the sunrise. */
  town?: string
  /** Latitude and longitude, when the person gave them. Never filled in from tracking. */
  geo?: { lat: number, lon: number }
  /** The weather as written, such as "-2° and frost". */
  weather?: string
  /** Set when Chronicle looked the weather up rather than the person writing it: the service, for its credit. */
  weatherFrom?: 'open-meteo'
  /** The time of day, `HH:MM`. */
  time?: string
  /** True for an entry of the made-up sample journal. */
  sample?: boolean
  /** The photos in the entry, in order: the address of each Photo file and its caption. */
  photos: { iri: string, caption: string }[]
}

const FENCE = '---'
const KEYS = ['place', 'town', 'geo', 'weather', 'weatherFrom', 'time', 'sample'] as const
/** `weatherFrom` is `weather_from` in the front matter. */
const WEATHER_FROM = 'weather_from'
const IMAGE = /^!\[([^\]]*)\]\(<?([^)>\s]+)>?\)\s*$/u
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/u

export function parseEntry(markdown: string): EntryText {
  const lines = markdown.replace(/\r\n?/gu, '\n').split('\n')
  const result: EntryText = { text: '', photos: [] }
  let start = 0
  if (lines[0]?.trim() === FENCE) {
    const end = lines.indexOf(FENCE, 1)
    if (end > 0) {
      lines.slice(1, end).forEach(line => readField(result, line))
      start = end + 1
    }
  }
  const words: string[] = []
  for (const line of lines.slice(start)) {
    const image = IMAGE.exec(line.trim())
    if (image) result.photos.push({ caption: image[1]!, iri: image[2]! })
    else words.push(line)
  }
  result.text = words.join('\n').trim()
  return result
}

function readField(result: EntryText, line: string): void {
  const colon = line.indexOf(':')
  if (colon < 0) return
  const key = line.slice(0, colon).trim()
  const value = line.slice(colon + 1).trim()
  if (value === '') return
  if (key === 'place' || key === 'town' || key === 'weather') result[key] = value
  if (key === 'time' && TIME.test(value)) result.time = value
  if (key === 'sample' && value === 'true') result.sample = true
  if (key === WEATHER_FROM && value === 'open-meteo') result.weatherFrom = 'open-meteo'
  if (key === 'geo') {
    const geo = parseGeo(value)
    if (geo) result.geo = geo
  }
}

export function parseGeo(value: string): { lat: number, lon: number } | undefined {
  const parts = value.split(',').map(part => Number(part.trim()))
  if (parts.length !== 2 || parts.some(Number.isNaN)) return undefined
  const [lat, lon] = parts as [number, number]
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined
  return { lat, lon }
}

/** One line of front matter holds no line break, so a value cannot add a field of its own. */
function oneLine(value: string): string {
  return value.replace(/\s+/gu, ' ').trim()
}

export function writeEntry(entry: EntryText): string {
  const fields: string[] = []
  for (const key of KEYS) {
    if (key === 'geo') {
      if (entry.geo) fields.push(`geo: ${entry.geo.lat}, ${entry.geo.lon}`)
      continue
    }
    if (key === 'sample') {
      if (entry.sample) fields.push('sample: true')
      continue
    }
    if (key === 'weatherFrom') {
      if (entry.weatherFrom && entry.weather) fields.push(`${WEATHER_FROM}: ${entry.weatherFrom}`)
      continue
    }
    const value = entry[key]
    if (value !== undefined && oneLine(value) !== '') fields.push(`${key}: ${oneLine(value)}`)
  }
  const head = fields.length === 0 ? '' : `${FENCE}\n${fields.join('\n')}\n${FENCE}\n\n`
  const photos = entry.photos.map(photo => `![${photo.caption.replace(/[[\]\n]/gu, ' ').trim()}](<${photo.iri}>)`)
  const body = [entry.text.trim(), ...(photos.length === 0 ? [] : [photos.join('\n')])].filter(part => part !== '')
  return `${head}${body.join('\n\n')}\n`
}

/** The first sentence or so, for a list row. */
export function excerpt(text: string, length = 90): string {
  const flat = text.replace(/[*_#>`]/gu, '').replace(/\s+/gu, ' ').trim()
  if (flat.length <= length) return flat
  const cut = flat.slice(0, length)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), length / 2)).trim()}…`
}

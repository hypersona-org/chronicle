import { describe, expect, it } from 'vitest'
import { excerpt, parseEntry, parseGeo, writeEntry } from './entry-text'

describe('entry text', () => {
  it('reads the front matter, the words and the photos', () => {
    const entry = parseEntry('---\nplace: Kouter allotments\ntown: Ghent\ngeo: 51.04, 3.74\nweather: -2° and frost\ntime: 08:40\n---\n\nFrost on the beds.\n\n![The shed](<https://h.test/p/x/r/2>)\n')
    expect(entry).toEqual({ text: 'Frost on the beds.', place: 'Kouter allotments', town: 'Ghent', geo: { lat: 51.04, lon: 3.74 }, weather: '-2° and frost', time: '08:40', photos: [{ iri: 'https://h.test/p/x/r/2', caption: 'The shed' }] })
  })

  it('writes what it reads', () => {
    const entry = { text: 'Words.\n\nMore words.', place: 'The dyke', geo: { lat: 51.02, lon: 3.76 }, time: '16:45', sample: true, photos: [{ iri: 'https://h.test/r/1', caption: 'Dusk' }] }
    expect(parseEntry(writeEntry(entry))).toEqual(entry)
  })

  it('says when the weather was looked up, and only alongside a weather', () => {
    const looked = { text: 'x', weather: '-2° and clear sky', weatherFrom: 'open-meteo' as const, photos: [] }
    expect(writeEntry(looked)).toContain('weather_from: open-meteo\n')
    expect(parseEntry(writeEntry(looked))).toEqual(looked)
    expect(writeEntry({ text: 'x', weatherFrom: 'open-meteo', photos: [] })).not.toContain('weather_from')
    expect(parseEntry('---\nweather: sun\nweather_from: somewhere\n---\nx').weatherFrom).toBeUndefined()
  })

  it('keeps a value on its own line, so it cannot add a field', () => {
    const written = writeEntry({ text: 'x', place: 'Home\ntime: 23:59', photos: [] })
    expect(parseEntry(written).time).toBeUndefined()
    expect(parseEntry(written).place).toBe('Home time: 23:59')
  })

  it('treats a file without front matter as words only', () => {
    expect(parseEntry('Just words\n---\nnot: front matter')).toEqual({ text: 'Just words\n---\nnot: front matter', photos: [] })
  })

  it('ignores a time or a position it cannot read', () => {
    expect(parseEntry('---\ntime: 25:00\ngeo: north\n---\nx')).toEqual({ text: 'x', photos: [] })
    expect(parseGeo('91, 0')).toBeUndefined()
    expect(parseGeo('51.1, 3.7')).toEqual({ lat: 51.1, lon: 3.7 })
  })

  it('cuts a long text at a word', () => {
    expect(excerpt('Frost on the beds, but the garlic is up and Anna lends me the long ladder on Saturday.', 30)).toBe('Frost on the beds, but the…')
  })
})

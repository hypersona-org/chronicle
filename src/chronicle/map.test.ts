import { describe, expect, it } from 'vitest'
import { loadConfig } from '../session'
import { bounds, formatGeo, streetMapPossible } from './map'
import type { Place } from './month'

const place = (name: string, geo?: { lat: number, lon: number }): Place => ({ name, entries: [], since: '2026-11-01', ...(geo ? { geo } : {}) }) as Place

describe('the street map', () => {
  it('is tried only with a style, online, on a device that draws with WebGL', () => {
    const style = 'https://tiles.openfreemap.org/styles/positron'
    expect(streetMapPossible(style, true, () => true)).toBe(true)
    expect(streetMapPossible(undefined, true, () => true)).toBe(false)
    expect(streetMapPossible('', true, () => true)).toBe(false)
    expect(streetMapPossible(style, false, () => true)).toBe(false)
    expect(streetMapPossible(style, true, () => false)).toBe(false)
  })

  it('writes a dropped pin as the position field takes it, and boxes the places that have one', () => {
    expect(formatGeo(51.0543212, 3.7174321)).toBe('51.05432, 3.71743')
    expect(bounds([place('Kouter', { lat: 51.05, lon: 3.72 }), place('Home'), place('Coast', { lat: 51.23, lon: 2.91 })])).toEqual([[2.91, 51.05], [3.72, 51.23]])
    expect(bounds([place('Home')])).toBeUndefined()
  })

  it('takes its style from /config.json, an https address only', async () => {
    const answer = (body: object) => (async () => new Response(JSON.stringify(body))) as typeof fetch
    const base = { issuer: 'https://h.test', part: 'chronicle', parts: {} }
    expect((await loadConfig(answer({ ...base, map: 'https://tiles.openfreemap.org/styles/positron' }))).map).toBe('https://tiles.openfreemap.org/styles/positron')
    expect((await loadConfig(answer({ ...base, map: 'http://tiles.example/styles/a' }))).map).toBeUndefined()
    expect((await loadConfig(answer({ ...base, map: 'javascript:alert(1)' }))).map).toBeUndefined()
    expect((await loadConfig(answer(base))).map).toBeUndefined()
  })

  it('takes the weather services from /config.json, https origins only', async () => {
    const answer = (body: object) => (async () => new Response(JSON.stringify(body))) as typeof fetch
    const base = { issuer: 'https://h.test', part: 'chronicle', parts: {} }
    const both = { forecast: 'https://api.open-meteo.com', archive: 'https://archive-api.open-meteo.com' }
    expect((await loadConfig(answer({ ...base, weather: both }))).weather).toEqual(both)
    expect((await loadConfig(answer({ ...base, weather: { forecast: both.forecast, archive: 'http://x.test' } }))).weather).toEqual({ forecast: both.forecast })
    expect((await loadConfig(answer({ ...base, weather: { forecast: 'https://api.open-meteo.com/v1/forecast' } }))).weather).toBeUndefined()
    expect((await loadConfig(answer({ ...base, weather: 'https://api.open-meteo.com' }))).weather).toBeUndefined()
    expect((await loadConfig(answer(base))).weather).toBeUndefined()
  })
})

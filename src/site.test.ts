import { describe, expect, it } from 'vitest'
// @ts-expect-error The build script is plain JavaScript, run by node after vite build.
import { services } from '../scripts/site.mjs'

describe('services', () => {
  it('lists each origin the page talks to once, in order', () => {
    expect(services({}).origins).toEqual(['https://api.open-meteo.com', 'https://archive-api.open-meteo.com', 'https://photon.komoot.io', 'https://tiles.openfreemap.org'])
  })

  it('keeps one origin when two services share it', () => {
    const env = { CHRONICLE_GEOCODER: 'https://maps.example', CHRONICLE_MAP_STYLE: 'https://maps.example/styles/a', CHRONICLE_WEATHER: '' }
    expect(services(env).origins).toEqual(['https://maps.example'])
  })
})

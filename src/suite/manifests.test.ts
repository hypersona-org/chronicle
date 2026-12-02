import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PARTS } from './parts'

// Chronicle installs as an app of its own: public/manifest.webmanifest.
const PUBLIC = join(import.meta.dirname, '..', '..', 'public')
const manifest = JSON.parse(readFileSync(join(PUBLIC, 'manifest.webmanifest'), 'utf8')) as {
  name: string, icons: { src: string, sizes: string, purpose?: string }[]
} & Record<string, unknown>

describe('the app manifest', () => {
  it('is named Chronicle and opens at the root of its own host', () => {
    expect(manifest.name).toBe(PARTS.chronicle.name)
    expect(manifest).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone' })
  })

  it('takes Chronicle’s paper for its splash and its bar', () => {
    expect(manifest.background_color).toBe(PARTS.chronicle.background)
    expect(manifest.theme_color).toBe(PARTS.chronicle.background)
  })

  it('lists icons that are in the build, a maskable one among them, and the page and client find theirs', () => {
    for (const icon of manifest.icons) expect(existsSync(join(PUBLIC, icon.src)), icon.src).toBe(true)
    expect(manifest.icons.map(icon => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifest.icons.some(icon => icon.purpose === 'maskable')).toBe(true)
    for (const file of ['icon.svg', 'apple-touch-icon.png', 'logo.png']) expect(existsSync(join(PUBLIC, file)), file).toBe(true)
  })
})

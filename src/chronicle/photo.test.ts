import { describe, expect, it } from 'vitest'
import type { Canvas, PhotoTools } from './photo'
import { LONG_SIDE, MAX_BYTES, PhotoError, fit, preparePhoto } from './photo'

function tools(width: number, height: number, sizes: number[], fail = false): PhotoTools & { drawn: number[][], qualities: number[] } {
  const drawn: number[][] = []
  const qualities: number[] = []
  return {
    drawn,
    qualities,
    async decode() {
      if (fail) throw new Error('cannot decode')
      return { width, height, source: {} as CanvasImageSource }
    },
    canvas(w, h): Canvas {
      return {
        width: w,
        height: h,
        getContext: () => ({ drawImage: (_i, x, y, dw, dh) => void drawn.push([x, y, dw, dh]) }),
        toBlob: (done, type, quality) => {
          qualities.push(quality)
          done(new Blob([new Uint8Array(sizes[qualities.length - 1] ?? 10)], { type }))
        },
      }
    },
  }
}

describe('photos', () => {
  it('makes a big photo small and stores it as JPEG', async () => {
    const t = tools(6000, 4000, [1000])
    const file = new File([new Uint8Array(20)], 'IMG_1.jpg', { type: 'image/jpeg', lastModified: Date.UTC(2026, 10, 26, 8, 40) })
    const prepared = await preparePhoto(file, t)
    expect(prepared.image.type).toBe('image/jpeg')
    expect([prepared.width, prepared.height]).toEqual([LONG_SIDE, 1365])
    expect(t.drawn).toEqual([[0, 0, LONG_SIDE, 1365]])
    expect(prepared.taken).toBe('2026-11-26T08:40:00.000Z')
  })

  it('keeps a small photo its size', () => {
    expect(fit(800, 600)).toEqual({ width: 800, height: 600 })
  })

  it('lowers the quality until the photo is small enough', async () => {
    const t = tools(3000, 3000, [MAX_BYTES + 1, MAX_BYTES + 1, 500])
    await preparePhoto(new File([new Uint8Array(1)], 'a.png', { type: 'image/png' }), t)
    expect(t.qualities).toEqual([0.86, 0.78, 0.68])
  })

  it('says why a HEIC photo cannot be opened in this browser', async () => {
    await expect(preparePhoto(new File([new Uint8Array(1)], 'IMG_2.HEIC', { type: '' }), tools(1, 1, [], true))).rejects.toThrow(/HEIC/)
  })

  it('refuses a file that is not a photo', async () => {
    await expect(preparePhoto(new File(['x'], 'notes.txt', { type: 'text/plain' }), tools(1, 1, []))).rejects.toBeInstanceOf(PhotoError)
  })
})

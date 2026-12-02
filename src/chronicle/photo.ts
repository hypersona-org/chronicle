// Photos are made small in the browser before they leave it. Drawing the picture on a canvas and encoding it again as
// JPEG keeps the pixels only: the camera details (EXIF, including where it was taken) stay behind. A HEIC photo from an
// iPhone comes out as JPEG too, in a browser that can open HEIC (Safari); elsewhere the person is told so.

/** The long side of a stored photo, in pixels. */
export const LONG_SIDE = 2048
/** Well under the server's 16 MB limit for one file. */
export const MAX_BYTES = 4 * 1024 * 1024
const QUALITIES = [0.86, 0.78, 0.68, 0.56]

export class PhotoError extends Error {}

export interface Prepared {
  image: Blob
  width: number
  height: number
  /** When the file says it was last changed: the best guess at when the photo was taken that needs no camera details. */
  taken?: string
}

export interface Canvas {
  width: number
  height: number
  getContext(kind: '2d'): { drawImage(image: CanvasImageSource, x: number, y: number, w: number, h: number): void } | null
  toBlob(done: (blob: Blob | null) => void, type: string, quality: number): void
}

export interface PhotoTools {
  decode(file: Blob): Promise<{ width: number, height: number, source: CanvasImageSource, close?: () => void }>
  canvas(width: number, height: number): Canvas
}

export const browserTools: PhotoTools = {
  async decode(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close() }
  },
  canvas(width, height) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  },
}

export function fit(width: number, height: number, long = LONG_SIDE): { width: number, height: number } {
  const scale = Math.min(1, long / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export function isHeic(file: Blob & { name?: string }): boolean {
  return /image\/hei[cf]/u.test(file.type) || /\.hei[cf]$/iu.test(file.name ?? '')
}

export async function preparePhoto(file: Blob & { name?: string, lastModified?: number }, tools: PhotoTools = browserTools): Promise<Prepared> {
  if (!file.type.startsWith('image/') && !isHeic(file)) throw new PhotoError('That file is not a photo.')
  let decoded
  try {
    decoded = await tools.decode(file)
  }
  catch {
    throw new PhotoError(isHeic(file)
      ? 'This browser cannot open HEIC photos. Open Chronicle in Safari, or export the photo as JPEG first.'
      : 'Chronicle could not open that photo.')
  }
  try {
    const size = fit(decoded.width, decoded.height)
    const canvas = tools.canvas(size.width, size.height)
    const context = canvas.getContext('2d')
    if (context === null) throw new PhotoError('Chronicle could not draw that photo.')
    context.drawImage(decoded.source, 0, 0, size.width, size.height)
    for (const quality of QUALITIES) {
      const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (image === null) break
      if (image.size <= MAX_BYTES) {
        const taken = file.lastModified ? new Date(file.lastModified).toISOString() : undefined
        return { image, ...size, ...(taken ? { taken } : {}) }
      }
    }
    throw new PhotoError('That photo stays too large even when made smaller.')
  }
  finally {
    decoded.close?.()
  }
}

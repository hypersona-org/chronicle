// The drawn pictures of the sample journal and of empty photo places: flat scenes in the Chronicle colours, the same
// six the frames use. They are drawings, so nobody mistakes the sample for real photos.

export type Scene = 'garden' | 'frost' | 'city' | 'coffee' | 'shed' | 'dusk'

export const SCENES: Scene[] = ['garden', 'frost', 'city', 'coffee', 'shed', 'dusk']

interface Shape {
  kind: 'rect' | 'circle' | 'ellipse'
  fill: string
  /** Fractions of the picture's width and height. */
  x: number
  y: number
  w: number
  h: number
}

const SKY = { garden: '#F3D9B5', frost: '#B9D3E6', city: '#D9D1E6', coffee: '#F6DED6', shed: '#BCD5E5', dusk: '#3B3366' } as const

export function shapes(scene: Scene): { sky: string, shapes: Shape[] } {
  const hills = (back: string, front: string): Shape[] => [
    { kind: 'ellipse', fill: back, x: 0.55, y: 0.88, w: 1.3, h: 0.7 },
    { kind: 'ellipse', fill: front, x: 0.85, y: 1.0, w: 0.95, h: 0.62 },
  ]
  switch (scene) {
    case 'garden':
      return { sky: SKY.garden, shapes: [{ kind: 'circle', fill: '#E8A93A', x: 0.76, y: 0.24, w: 0.14, h: 0.14 }, ...hills('#93AF74', '#4F7A3E')] }
    case 'frost':
      return { sky: SKY.frost, shapes: [{ kind: 'circle', fill: '#F4F6F8', x: 0.3, y: 0.24, w: 0.16, h: 0.16 }, ...hills('#8FAE78', '#4F7A3E')] }
    case 'city':
      return { sky: SKY.city, shapes: [
        { kind: 'rect', fill: '#7A68A8', x: 0.12, y: 0.62, w: 0.2, h: 0.38 },
        { kind: 'rect', fill: '#5C4A8E', x: 0.4, y: 0.3, w: 0.2, h: 0.7 },
        { kind: 'rect', fill: '#8E7EBA', x: 0.68, y: 0.72, w: 0.2, h: 0.28 },
      ] }
    case 'coffee':
      return { sky: SKY.coffee, shapes: [
        { kind: 'circle', fill: '#FFFFFF', x: 0.5, y: 0.5, w: 0.6, h: 0.6 },
        { kind: 'circle', fill: '#E2684A', x: 0.5, y: 0.5, w: 0.44, h: 0.44 },
      ] }
    case 'shed':
      return { sky: SKY.shed, shapes: [{ kind: 'rect', fill: '#E07B55', x: 0.38, y: 0.42, w: 0.26, h: 0.36 }, { kind: 'ellipse', fill: '#4F7A3E', x: 0.5, y: 1.05, w: 1.4, h: 0.55 }] }
    case 'dusk':
      return { sky: SKY.dusk, shapes: [{ kind: 'circle', fill: '#F2B33D', x: 0.66, y: 0.5, w: 0.2, h: 0.2 }, { kind: 'rect', fill: '#5B93BF', x: 0, y: 0.74, w: 1, h: 0.26 }] }
  }
}

/** The scene as an SVG string, for a drawn placeholder in the page. */
export function sceneSvg(scene: Scene): string {
  const { sky, shapes: drawn } = shapes(scene)
  const body = drawn.map(shape => {
    if (shape.kind === 'rect') return `<rect x="${shape.x * 120}" y="${shape.y * 90}" width="${shape.w * 120}" height="${shape.h * 90}" fill="${shape.fill}"/>`
    const rx = shape.kind === 'circle' ? (shape.w * 90) / 2 : (shape.w * 120) / 2
    const ry = shape.kind === 'circle' ? (shape.h * 90) / 2 : (shape.h * 90) / 2
    return `<ellipse cx="${shape.x * 120}" cy="${shape.y * 90}" rx="${rx}" ry="${ry}" fill="${shape.fill}"/>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90" preserveAspectRatio="xMidYMid slice"><rect width="120" height="90" fill="${sky}"/>${body}</svg>`
}

export interface Drawing {
  fillStyle: string | CanvasGradient | CanvasPattern
  fillRect(x: number, y: number, w: number, h: number): void
  beginPath(): void
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, start: number, end: number): void
  fill(): void
}

/** Draws the scene at `width` by `height`. */
export function drawScene(context: Drawing, scene: Scene, width: number, height: number): void {
  const { sky, shapes: drawn } = shapes(scene)
  context.fillStyle = sky
  context.fillRect(0, 0, width, height)
  for (const shape of drawn) {
    context.fillStyle = shape.fill
    if (shape.kind === 'rect') {
      context.fillRect(shape.x * width, shape.y * height, shape.w * width, shape.h * height)
      continue
    }
    const rx = shape.kind === 'circle' ? (shape.w * height) / 2 : (shape.w * width) / 2
    context.beginPath()
    context.ellipse(shape.x * width, shape.y * height, rx, (shape.h * height) / 2, 0, 0, Math.PI * 2)
    context.fill()
  }
}

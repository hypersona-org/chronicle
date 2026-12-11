import { describe, expect, it } from 'vitest'
import { sceneSvg } from './scenes'

describe('sceneSvg', () => {
  it('draws a circle and an ellipse with their vertical radius from the height', () => {
    // dusk: a circle 0.2 high; shed: an ellipse 0.55 high, both on a 120 by 90 canvas.
    expect(sceneSvg('dusk')).toContain('rx="9" ry="9"')
    expect(sceneSvg('shed')).toContain('rx="84" ry="24.75')
  })
})

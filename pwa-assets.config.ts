import { defineConfig } from '@vite-pwa/assets-generator/config'

// The app icons of each part, made from public/icons/<part>.svg by `npm run icons`, next to it: <part>-192.png and so on.
// The maskable and Apple icons fill their square with the tile's own colour, so a mask of any shape cuts no corner.
const BACKGROUND: Record<string, string> = { tasks: '#6940a5', docs: '#0f7b6c', slides: '#ad1a72', chronicle: '#fbf7f2' }
const part = 'chronicle'
const background = BACKGROUND[part]
if (background === undefined) throw new Error(`PART must be one of ${Object.keys(BACKGROUND).join(', ')}`)

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    transparent: { sizes: [192, 512], padding: 0 },
    maskable: { sizes: [512], padding: 0.1, resizeOptions: { background } },
    apple: { sizes: [180], padding: 0, resizeOptions: { background } },
    assetName: (type, size) => `${part}-${type === 'transparent' ? '' : `${type}-`}${size.width}.png`,
  },
  images: [`public/icons/${part}.svg`],
})

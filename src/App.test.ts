import type { VueWrapper } from '@vue/test-utils'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.vue'
import { BASE, ORIGIN, PERSONA, Server, until } from './test/server'

let server: Server
let app: VueWrapper | undefined

function address(href: string) {
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(href)
}

function open(go: (href: string) => void = () => {}): VueWrapper {
  app?.unmount()
  app = mount(App, { props: { fetch: server.fetch, store: server.store, go }, attachTo: document.body })
  return app
}

const FOLIO = 'https://folio.example'
const PARTS = { tasks: `${FOLIO}/tasks`, docs: `${FOLIO}/docs`, slides: `${FOLIO}/slides`, chronicle: ORIGIN }

beforeEach(() => {
  window.sessionStorage.clear()
  server = new Server()
  server.config = { issuer: BASE, parts: PARTS }
  address(`${ORIGIN}/`)
})

afterEach(() => {
  app?.unmount()
  app = undefined
  vi.restoreAllMocks()
})

describe('Chronicle', () => {
  it('opens with its own welcome, in its own look', async () => {
    const welcome = open()
    await until(() => welcome.find('.welcome.is-chronicle').exists(), 'the welcome screen')
    expect(welcome.get('h1').text()).toBe('Your days, in a place you own.')
    expect(welcome.find('.so-parts').exists()).toBe(false)
    expect(welcome.get('button.connect').text()).toBe('Connect with Hypersona')
  })

  it('gives the browser bar its paper colour, with no wallpaper behind the page', async () => {
    const meta = document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'theme-color', content: '#fbf7f2' }))
    try {
      const welcome = open()
      await until(() => welcome.find('.welcome.is-chronicle').exists())
      expect(meta.content).toBe('#fbf7f2')
      expect(welcome.find('.wallpaper').exists()).toBe(false)
    }
    finally {
      meta.remove()
    }
  })

  it('is its own client, comes back to its root, and asks for the journal kinds with one purpose', async () => {
    let sent = ''
    const welcome = open(href => sent = href)
    await until(() => welcome.find('.welcome.is-chronicle').exists())
    await welcome.get('button.connect').trigger('click')
    await until(() => sent !== '', 'the trip to Hypersona')
    const params = new URL(sent).searchParams
    expect(params.get('client_id')).toBe(`${ORIGIN}/client.json`)
    const pushed = server.op.pushed.get(params.get('request_uri')!)!
    expect(pushed.get('redirect_uri')).toBe(`${ORIGIN}/`)
    const details = JSON.parse(pushed.get('authorization_details')!) as { datatypes: string[], actions: string[], purpose: string }[]
    // Hypersona refuses a request whose details name more than one purpose (AuthorizationDetails).
    expect(new Set(details.map(detail => detail.purpose)).size).toBe(1)
    expect(details.map(detail => [detail.datatypes, detail.actions])).toEqual([
      [['https://hypersona.org/shapehub/journal/1.0.0#Entry', 'https://hypersona.org/shapehub/journal/1.0.0#Photo'], ['read', 'create', 'modify', 'delete']],
      [['https://hypersona.org/shapehub/people/1.0.0#Person'], ['read', 'create', 'modify']],
      [['https://hypersona.org/shapehub/calendar/1.0.0#Event', 'https://hypersona.org/shapehub/todo/1.4.0#Todo'], ['read']],
    ])
  })

  it('links Folio with the persona in use, so it connects to the same one', async () => {
    const welcome = open()
    await until(() => welcome.find('.welcome.is-chronicle').exists())
    expect(welcome.get('a.so-sibling').attributes('href')).toBe(`${FOLIO}/tasks/`)
    expect(PERSONA).not.toBe('')
  })

  it('shows its terms at /legal/terms without connecting', async () => {
    address(`${ORIGIN}/legal/terms`)
    const page = open()
    await until(() => page.find('.legal.is-chronicle').exists(), 'the terms')
    expect(page.find('.legal-body h1').text()).toBe('Folio and Chronicle: Terms of Use')
  })
})

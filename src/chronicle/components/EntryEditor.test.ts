import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import type { Entry, Draft, Journal } from '../journal'
import EntryEditor from './EntryEditor.vue'

vi.mock('../photo', async original => ({
  ...await original<object>(),
  preparePhoto: async () => ({ image: new Blob(['x'], { type: 'image/jpeg' }) }),
}))

/** A journal whose photos are stored and whose first entry is refused, as when the network drops in between. */
function journalThatFailsOnce() {
  const entries: Draft[] = []
  let photos = 0
  let failed = false
  const store = async (draft: Draft) => {
    if (!failed) {
      failed = true
      throw new Error('You are offline.')
    }
    entries.push(draft)
    return draft
  }
  const journal = {
    state: { people: [], journals: [], photos: {} },
    journal: () => ({ key: 'daily', title: 'Daily' }),
    journalKey: (key: string) => key,
    personKey: (key: string) => key,
    addPhoto: async () => ({ iri: `https://example.org/photo-${++photos}`, about: [] }),
    createEntry: store,
    updateEntry: (_: Entry, draft: Draft) => store(draft),
    image: async () => undefined,
    photoUrl: async () => undefined,
  } as unknown as Journal
  return { journal, entries, storedPhotos: () => photos }
}

const existing = {
  iri: 'https://example.org/entry', title: 'Soup', day: '2026-12-01', about: [], journal: 'daily',
  body: { text: 'Leek', photos: [], time: '10:00' },
} as unknown as Entry

it.each([['a new', undefined], ['an existing', existing]])('keeps the photo of %s entry when saving fails and is tried again', async (_, entry) => {
  const { journal, entries, storedPhotos } = journalThatFailsOnce()
  const editor = mount(EntryEditor, {
    props: { journal, today: '2026-12-22', ...(entry ? { entry } : {}) },
    attachTo: document.body,
    global: { stubs: { JournalPicker: true, PlaceField: true, PinDrop: true, WeatherStrip: true, PhotoImg: true } },
  })
  const input = editor.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'soup.jpg', { type: 'image/jpeg' })] })
  await input.trigger('change')
  await flushPromises()

  await editor.get('form').trigger('submit')
  await flushPromises()
  expect(editor.text()).toContain('You are offline.')

  await editor.get('form').trigger('submit')
  await flushPromises()

  expect(entries.map(draft => draft.body.photos)).toEqual([[{ iri: 'https://example.org/photo-1', caption: '' }]])
  expect(storedPhotos()).toBe(1)
  editor.unmount()
})

it('leaves out a photo that is taken out while the one before it is being stored', async () => {
  const entries: Draft[] = []
  const stored: (() => void)[] = []
  const { journal } = journalThatFailsOnce()
  Object.assign(journal, {
    addPhoto: () => new Promise(done => stored.push(() => done({ iri: `https://example.org/photo-${stored.length}`, about: [] }))),
    createEntry: async (draft: Draft) => entries.push(draft),
  })
  const editor = mount(EntryEditor, {
    props: { journal, today: '2026-12-22' },
    global: { stubs: { JournalPicker: true, PlaceField: true, PinDrop: true, WeatherStrip: true, PhotoImg: true } },
  })
  const input = editor.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: ['soup.jpg', 'bread.jpg'].map(name => new File(['x'], name, { type: 'image/jpeg' })) })
  await input.trigger('change')
  await flushPromises()

  await editor.get('form').trigger('submit')
  await editor.findAll('[aria-label="Take this photo out"]')[1]!.trigger('click')
  stored[0]!()
  await flushPromises()

  expect(stored).toHaveLength(1)
  expect(entries.map(draft => draft.body.photos)).toEqual([[{ iri: 'https://example.org/photo-1', caption: '' }]])
  editor.unmount()
})

import { createClient } from '@hypersona-org/sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ENTRY, EVENT, PERSON, PHOTO, TODOS } from './kinds'
import { DAILY, Journal } from './journal'
import { BASE, FakeStorage, PERSONA, contextOf } from './test/fake'
import { testSync } from './test/sync'

const TODO_CONTEXT = contextOf('Todo')
const opened = (fetchImpl: typeof fetch) => new Journal(createClient({ base: BASE, persona: PERSONA, fetch: fetchImpl }), { fetch: fetchImpl, sync: testSync() })

let storage: FakeStorage
let journal: Journal

beforeEach(async () => {
  storage = new FakeStorage()
  journal = opened(storage.fetch)
  await journal.open()
})

afterEach(() => journal.close())

describe('the journal', () => {
  it('stores an entry as a Markdown file of the Entry kind, with its details about the file by its full address', async () => {
    const anna = journal.addPerson({ name: 'Anna Peeters', givenName: 'Anna', email: ['anna@example.org'], birthday: '1990-04-02' })
    const written = journal.createEntry({ title: 'Short morning at the plot', day: '2026-11-26', about: [anna.iri], body: { text: 'Frost on the beds.', place: 'Kouter allotments', time: '08:40', photos: [] } })
    // On this device at once, before the server has it.
    expect(journal.state.entries.map(e => e.title)).toEqual(['Short morning at the plot'])
    await journal.flush()
    const entry = journal.entry(written.iri)!
    const stored = entry.resource!
    // Stored, the entry is named by its address on every device; the key it had before still finds it on this one.
    expect(entry.iri).toBe(stored)
    expect(written.iri).toMatch(/^urn:uuid:/u)
    expect(journal.entryKey(written.iri)).toBe(stored)
    // The person was added on this device moments before: the entry names them by their address once both are stored.
    await journal.flush()
    const record = journal.person(anna.iri)!.record!

    const create = storage.sent.find(sent => sent.method === 'POST' && sent.contentType === 'text/markdown')!
    expect(create.link).toBe(`<${ENTRY}>; rel="http://purl.org/dc/terms/conformsTo"`)
    expect(String(create.body)).toBe('---\nplace: Kouter allotments\ntime: 08:40\n---\n\nFrost on the beds.\n')
    const metadata = storage.metadataOf(stored)
    expect(metadata).not.toContain('<>')
    expect(metadata).toContain(`<${stored}> <http://purl.org/dc/terms/title> "Short morning at the plot" .`)
    expect(metadata).toContain(`<${stored}> <http://purl.org/dc/terms/date> "2026-11-26"^^<http://www.w3.org/2001/XMLSchema#date> .`)
    expect(metadata).toContain(`<${stored}> <https://schema.org/about> <${record}> .`)
    expect(storage.kinds(stored)).toEqual([ENTRY])
    // A Person of the people package, written with its context, which reads the birthday as an xsd:date.
    expect(JSON.parse(String(storage.resources.get(record)!.body))).toMatchObject({ '@context': contextOf('Person'), '@id': '', '@type': 'Person', name: 'Anna Peeters', email: ['mailto:anna@example.org'], birthday: '1990-04-02' })
    expect(storage.kinds(record)).toEqual([PERSON])

    const again = opened(storage.fetch)
    await again.open()
    expect(again.state.entries).toMatchObject([{ resource: stored, title: 'Short morning at the plot', day: '2026-11-26', about: [record], body: { place: 'Kouter allotments', time: '08:40' } }])
    expect(again.state.people).toMatchObject([{ iri: record, record, name: 'Anna Peeters', givenName: 'Anna', birthday: '1990-04-02', email: ['mailto:anna@example.org'] }])
    expect(again.person(record)?.name).toBe('Anna Peeters')
    expect(again.person(record)?.name).toBe('Anna Peeters')
    again.close()
  })

  it('uploads a photo as an image of the Photo kind and links it from the entry', async () => {
    const photo = await journal.addPhoto(new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), { caption: 'Frost on the beds', taken: '2026-11-26T07:40:00.000Z' })
    const upload = storage.sent.find(sent => sent.method === 'POST' && sent.contentType === 'image/jpeg')!
    expect(upload.body).toBeInstanceOf(Blob)
    expect(upload.link).toBe(`<${PHOTO}>; rel="http://purl.org/dc/terms/conformsTo"`)
    expect(storage.metadataOf(photo.iri)).toContain(`<${photo.iri}> <https://schema.org/caption> "Frost on the beds" .`)

    journal.createEntry({ title: 'With a photo', day: '2026-11-26', about: [], body: { text: 'Look.', photos: [{ iri: photo.iri, caption: 'Frost on the beds' }] } })
    await journal.flush()
    await journal.refresh()
    expect(journal.state.entries[0]!.body.photos).toEqual([{ iri: photo.iri, caption: 'Frost on the beds' }])
    expect(journal.state.photos[photo.iri]).toMatchObject({ caption: 'Frost on the beds', taken: '2026-11-26T07:40:00.000Z' })
  })

  it('fetches only photos kept in this service, never a link to another address', async () => {
    const before = storage.sent.length
    await expect(journal.image('https://elsewhere.example/pixel.jpg')).rejects.toThrow()
    await expect(journal.image('not an address')).rejects.toThrow()
    expect(storage.sent).toHaveLength(before)
  })

  it('keeps what else the metadata says when it changes an entry', async () => {
    const entry = journal.createEntry({ title: 'First', day: '2026-11-25', about: [], body: { text: 'a', photos: [] } })
    await journal.flush()
    const stored = journal.state.entries[0]!.resource!
    const meta = storage.resources.get(`${stored}.meta`)!
    meta.body = `${String(meta.body)}<${stored}> <https://example.org/kept> "by another app" .\n`
    meta.version++
    await journal.refresh()
    const updated = journal.updateEntry(entry, { title: 'Second', day: '2026-11-26', about: [], body: { text: 'b', photos: [] } })
    await journal.flush()
    const metadata = storage.metadataOf(stored)
    expect(metadata).toContain('"by another app"')
    expect(metadata).toContain('"Second"')
    expect(metadata).not.toContain('"First"')
    expect(updated.day).toBe('2026-11-26')
    expect(String(storage.resources.get(stored)!.body)).toBe('b\n')
    expect(storage.kinds(stored)).toEqual([ENTRY])
  })

  it('keeps a journal as a folder in Journal, and shows entries in no folder under Daily', async () => {
    const before = journal.createEntry({ title: 'Before journals', day: '2026-11-20', about: [], body: { text: 'a', photos: [] } })
    const allotment = journal.addJournal('Allotment')
    expect(journal.addJournal(' allotment ').key).toBe(allotment.key)
    expect(journal.addJournal('Daily').key).toBe(DAILY)
    journal.createEntry({ title: 'At the plot', day: '2026-11-26', about: [], journal: allotment.key, body: { text: 'b', photos: [] } })
    expect(journal.state.journals.map(j => [j.title, j.count])).toEqual([['Allotment', 1], ['Daily', 1]])
    await journal.flush()

    const home = storage.resources.get(journal.entry(before.iri)!.resource!)!.parent!
    const plot = journal.state.entries.find(e => e.title === 'At the plot')!.resource!
    const folder = storage.resources.get(plot)!.parent!
    expect(storage.resources.get(folder)!.parent).toBe(home)
    expect(storage.metadataOf(folder)).toContain('"Allotment"')

    const again = opened(storage.fetch)
    await again.open()
    expect(again.state.journals.map(j => [j.title, j.count])).toEqual([['Allotment', 1], ['Daily', 1]])
    expect(again.state.entries.map(e => [e.title, again.journal(e.journal).title])).toEqual([['Before journals', 'Daily'], ['At the plot', 'Allotment']])
    again.close()
  })

  it('moves an entry to another journal: a copy in that folder first, then the old file goes', async () => {
    const entry = journal.createEntry({ title: 'Garlic check', day: '2026-11-23', about: [], body: { text: 'Every clove is up.', photos: [] } })
    await journal.flush()
    const old = journal.state.entries[0]!.resource!
    const lisbon = journal.addJournal('Lisbon in May')
    const moved = journal.updateEntry(entry, { title: 'Garlic check', day: '2026-11-23', about: [], journal: lisbon.key, body: { text: 'Every clove is up.', photos: [] } })
    expect(moved.journal).toBe(lisbon.key)
    expect(journal.state.entries).toHaveLength(1)
    await journal.flush()
    const stored = journal.state.entries[0]!.resource!
    expect(storage.resources.has(old)).toBe(false)
    expect(storage.metadataOf(storage.resources.get(stored)!.parent!)).toContain('"Lisbon in May"')
    expect(storage.metadataOf(stored)).toContain('"Garlic check"')
    const writes = storage.sent.filter(sent => sent.method === 'POST' || sent.method === 'DELETE').map(sent => sent.method)
    expect(writes.lastIndexOf('POST')).toBeLessThan(writes.lastIndexOf('DELETE'))
  })

  it('reads to-dos and calendar events other apps stored, and never writes them', async () => {
    storage.put(JSON.stringify({ '@context': TODO_CONTEXT, '@id': 'urn:uuid:t1', '@type': 'Todo', 'name': 'Order seed potatoes', 'actionStatus': 'PotentialActionStatus', 'dateCreated': '2026-11-20T09:00:00Z', 'due': '2026-11-25T23:00:00Z' }), 'application/ld+json', [TODOS[0]!])
    storage.put(JSON.stringify({ '@context': TODO_CONTEXT, '@id': 'urn:uuid:t2', '@type': 'Todo', 'name': 'A step', 'actionStatus': 'PotentialActionStatus', 'dateCreated': '2026-11-20T09:00:00Z', 'stepOf': 'urn:uuid:t1' }), 'application/ld+json', [TODOS[0]!])
    storage.put(JSON.stringify({ '@id': 'urn:uuid:e1', '@type': 'http://www.w3.org/2002/12/cal/ical#Vevent', 'http://www.w3.org/2002/12/cal/ical#summary': 'Coffee with Anna', 'http://www.w3.org/2002/12/cal/ical#dtstart': { '@value': '2026-11-26T09:00:00Z', '@type': 'http://www.w3.org/2001/XMLSchema#dateTime' }, 'http://www.w3.org/2002/12/cal/ical#location': 'Café on the square' }), 'application/ld+json', [EVENT])
    storage.sent.length = 0
    await journal.refresh()
    expect(journal.state.todos).toEqual([{ iri: 'urn:uuid:t1', name: 'Order seed potatoes', done: false, due: '2026-11-25T23:00:00Z' }])
    expect(journal.state.events).toMatchObject([{ summary: 'Coffee with Anna', start: '2026-11-26T09:00:00Z', location: 'Café on the square' }])
    expect(storage.sent.filter(sent => sent.method !== 'GET' && sent.method !== 'HEAD' && sent.url !== `${BASE}/p/${PERSONA}/types/search`)).toEqual([])
  })

  it('reads when a repeating event happens, also of an event stored with the first version of the kind', async () => {
    const ical = 'http://www.w3.org/2002/12/cal/ical#'
    const time = (value: string) => ({ '@value': value, '@type': 'http://www.w3.org/2001/XMLSchema#dateTime' })
    const event = { '@id': '', '@type': `${ical}Vevent`, [`${ical}dtstart`]: time('2027-01-12T17:00:00+01:00'), [`${ical}rrule`]: 'FREQ=WEEKLY;BYDAY=TU' }
    storage.put(JSON.stringify({ ...event, [`${ical}summary`]: 'Choir' }), 'application/ld+json', ['https://hypersona.org/shapehub/calendar@1.0.0#Event'])
    storage.put(JSON.stringify({ ...event, [`${ical}summary`]: 'Piano lesson', [`${ical}exdate`]: time('2027-02-09T17:00:00+01:00'), 'https://hypersona.org/ns/calendar#timeZone': 'Europe/Brussels', 'https://hypersona.org/ns/calendar#allDay': true }), 'application/ld+json', [EVENT])
    await journal.refresh()
    const [choir, lesson] = [...journal.state.events].sort((a, b) => a.summary.localeCompare(b.summary))
    expect(choir).toMatchObject({ summary: 'Choir', recurrence: 'FREQ=WEEKLY;BYDAY=TU' })
    expect(lesson).toMatchObject({ summary: 'Piano lesson', recurrence: 'FREQ=WEEKLY;BYDAY=TU', timeZone: 'Europe/Brussels', allDay: true, exceptions: ['2027-02-09T17:00:00+01:00'] })
  })

  it('finds entries and people wherever they are, by kind', async () => {
    const elsewhere = storage.put('Written by another journal app.', 'text/markdown', [ENTRY])
    storage.put(JSON.stringify({ '@id': 'urn:uuid:p', '@type': 'http://www.w3.org/2006/vcard/ns#Individual', 'http://www.w3.org/2006/vcard/ns#fn': 'Ruben Claes' }), 'application/ld+json', [PERSON])
    await journal.refresh()
    expect(journal.state.entries.map(e => [e.resource, e.title, e.body.text])).toEqual([[elsewhere, '', 'Written by another journal app.']])
    expect(journal.state.people.map(p => p.name)).toEqual(['Ruben Claes'])
  })

  it('opens from this device without a network, and reads the photos once it is back', async () => {
    const sync = testSync()
    let offline = false
    const reach: typeof fetch = async (input, init) => {
      if (offline) throw new TypeError('Failed to fetch')
      return storage.fetch(input, init)
    }
    const start = () => new Journal(createClient({ base: BASE, persona: PERSONA, fetch: reach }), { fetch: reach, sync })
    const first = start()
    await first.open()
    first.createEntry({ title: 'Kept here', day: '2026-11-26', about: [], body: { text: 'Frost.', photos: [] } })
    await first.addPhoto(new Blob([new Uint8Array([0xff, 0xd8])], { type: 'image/jpeg' }), { caption: 'The beds', about: [] })
    await first.flush()
    // The copy on this device is written a moment after the change.
    await new Promise(resolve => setTimeout(resolve, 400))
    first.close()

    offline = true
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const again = start()
    await again.open()
    expect(again.state.failed).toBeUndefined()
    expect(again.state.entries.map(entry => entry.title)).toEqual(['Kept here'])
    expect(Object.keys(again.state.photos)).toHaveLength(0)

    offline = false
    online.mockRestore()
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(Object.keys(again.state.photos)).toHaveLength(1))
    again.close()
  })

  it('says what failed when the journal cannot be read', async () => {
    const broken = new FakeStorage()
    broken.refuse = sent => (sent.url.endsWith('/storage') ? 503 : undefined)
    const failing = opened(broken.fetch)
    await expect(failing.open()).rejects.toThrow()
    failing.close()
    expect(failing.state).toMatchObject({ loaded: true, failed: 'Chronicle could not read your journal.' })
  })
})

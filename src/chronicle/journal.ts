import { reactive } from 'vue'
import type { Client, FileData, FileKind, Member } from '@hypersona-org/sdk'
import { LwsError, findOrCreateContainer, inParallel, sameVersion } from '@hypersona-org/sdk'
import type { Timed } from '@hypersona-org/sdk/recurrence'
import type { Folder, Row, Synced, SyncOptions } from '@hypersona-org/sdk/sync'
import { openFileSync, openSync } from '@hypersona-org/sdk/sync'
import type { Event as StoredEvent } from '@/generated/event'
import { eventShape } from '@/generated/event'
import type { Person as StoredPerson } from '@/generated/person'
import { personShape } from '@/generated/person'
import type { Todo as StoredTodo } from '@/generated/todo'
import { todoShape } from '@/generated/todo'
import { CONFORMS_TO, ENTRY, NS, PHOTO, TODOS } from './kinds'
import type { EntryText } from './entry-text'
import { parseEntry, writeEntry } from './entry-text'
import type { ContextLoader, Term, Triple } from './rdf'
import { first, lit, parse, ref, toTurtle, values } from './rdf'

/** The container Chronicle keeps entries and photos in. Entries and photos anywhere else in the persona show too. */
export const HOME = 'Journal'
/** The container Chronicle adds people to. */
export const PEOPLE_HOME = 'People'
/**
 * The journal an entry is in when it is in no folder: written straight into `Journal`, before journals existed, or by
 * another app elsewhere in the persona. New entries go there unless the person picks another journal.
 */
export const DAILY = 'daily'
export const DAILY_TITLE = 'Daily'
/** Daily's colour, and the colours other journals take by their title. */
const DAILY_COLOUR = '#e2684a'
const COLOURS = ['#b8862b', '#5b9bc8', '#c4650a', '#8a6bbf', '#4f7a45', '#3f8f8a', '#c0577a']

/** A journal: a folder of entries inside `Journal`, or Daily. */
export interface JournalFolder {
  /** `DAILY`, or the folder's key. */
  key: string
  title: string
  colour: string
  count: number
}

export interface Entry {
  /** The entry's key. It stays the same from the moment the entry is written, also while it waits on this device. */
  iri: string
  /** The stored file, once the server has it. */
  resource?: string
  title: string
  /** The day the entry is about, `YYYY-MM-DD`. */
  day: string
  /** The people the entry is about, by the address of their record. */
  about: string[]
  body: EntryText
  /** The journal it is in: `DAILY` or a folder's key. */
  journal: string
}

export interface Photo {
  iri: string
  caption?: string
  taken?: string
  about: string[]
}

export interface Person {
  /** The person's node in their record, which entries link to, as Folio Docs mentions do. It never changes. */
  iri: string
  /** The same node. */
  node: string
  /** The record's address, once stored. Older entries link to it, and a link to it counts too. */
  record?: string
  name: string
  givenName?: string
  familyName?: string
  nickname?: string
  email: string[]
  telephone: string[]
  birthday?: string
  organization?: string
  note?: string
}

/** An event as another app stored it: a repeating one is one event, with the start of its first time (`Timed`). */
export interface CalendarEvent extends Timed {
  iri: string
  summary: string
  location?: string
  attendees: string[]
}

export interface Todo {
  iri: string
  name: string
  done: boolean
  due?: string
  doneAt?: string
}

export interface Draft {
  title: string
  day: string
  about: string[]
  body: EntryText
  /** The journal to keep it in, `DAILY` when not given. */
  journal?: string
}

export interface PersonDraft {
  name: string
  givenName?: string
  familyName?: string
  nickname?: string
  email?: string[]
  telephone?: string[]
  birthday?: string
  organization?: string
  note?: string
}

/** Where an entry stands with the server. */
export type SaveState = 'saved' | 'saving' | 'waiting' | 'failed' | 'conflict'

interface State {
  loaded: boolean
  /** Where each entry stands with the server, by its key. Entries that are saved are left out. */
  saves: Record<string, SaveState>
  /** A sentence for the person when the first read failed. */
  failed?: string
  entries: Entry[]
  /** The journals, Daily among them, by title. */
  journals: JournalFolder[]
  photos: Record<string, Photo>
  people: Person[]
  events: CalendarEvent[]
  todos: Todo[]
}

export interface JournalOptions {
  /** A fetch that sends the app's token to the Hypersona service, for files that are not text. */
  fetch: typeof fetch
  /** Loads a JSON-LD context. Defaults to fetching it once and keeping it. */
  loadContext?: ContextLoader
  /** Called when the server no longer accepts the app's token. Changes wait on this device until it connects again. */
  onLost?: () => void
  /** Replaces where the device copies and the outbox are kept, for tests. */
  sync?: Pick<SyncOptions<unknown>, 'store' | 'outbox' | 'leaderElection' | 'onlineDetector' | 'refreshEvery' | 'broadcast' | 'live'>
}

interface EntryDetails {
  title: string
  day: string
  about: string[]
}
type EntryFile = FileData<EntryDetails>

/** A journal entry as a file: Markdown, with its title, day and people in its metadata, about the file by its IRI. */
export const entryKind: FileKind<EntryDetails> = {
  iri: ENTRY,
  name: 'Entry',
  mediaType: 'text/markdown',
  details: {
    title: { iri: `${NS.dcterms}title`, kind: 'string', required: false },
    day: { iri: `${NS.dcterms}date`, kind: 'date', required: false },
    about: { iri: `${NS.schema}about`, kind: 'iri', required: false, many: true },
  },
}


const S = NS.schema
const XSD = NS.xsd
const PHOTO_TERMS = [`${S}caption`, `${S}dateCreated`, `${S}about`]

/**
 * The person's journal, kept on this device by the SDK's offline-first sync: entries, people, calendar events and
 * to-dos. Entries are Markdown files in the `Journal` folder, people are vCard records in `People`; those of other
 * apps elsewhere in the persona show too. Events and to-dos belong to other apps and are only read. Photos are images,
 * which the sync does not keep, so they are uploaded and listed straight from the service.
 */
export class Journal {
  readonly state: State = reactive({ loaded: false, saves: {}, entries: [], journals: [], photos: {}, people: [], events: [], todos: [] })
  private readonly client: Client
  private readonly fetch: typeof fetch
  private readonly loadContext: ContextLoader
  private readonly images = new Map<string, Promise<string>>()
  private readonly options: JournalOptions
  private relinking = false
  private entries!: Synced<EntryFile>
  private people!: Synced<StoredPerson>
  private events!: Synced<StoredEvent>
  private todos!: Synced<StoredTodo>
  private readonly stops: (() => void)[] = []
  private search?: string
  private root?: string
  private homes = new Map<string, Promise<string>>()

  constructor(client: Client, options: JournalOptions) {
    this.client = client
    this.fetch = options.fetch
    this.loadContext = options.loadContext ?? cachedLoader(options.fetch)
    this.options = options
    this.start()
  }

  private start(): void {
    const { client, options } = this
    const shared = { onAuthRequired: () => options.onLost?.(), ...options.sync }
    this.entries = openFileSync(client, entryKind, { container: HOME, folders: true, ...shared } as SyncOptions<EntryFile>)
    this.people = openSync(client, personShape, { container: PEOPLE_HOME, ...shared } as SyncOptions<StoredPerson>)
    this.events = openSync(client, eventShape, { anywhere: true, ...shared } as SyncOptions<StoredEvent>)
    this.todos = openSync(client, todoShape, { anywhere: true, alsoReads: TODOS.slice(1), ...shared } as SyncOptions<StoredTodo>)
    for (const synced of this.synced()) {
      const rows = synced.rows.subscribeChanges(() => this.rebuild())
      this.stops.push(() => rows.unsubscribe(), synced.onStatus(() => this.rebuild()))
    }
    const folders = this.entries.folders.subscribeChanges(() => this.rebuild())
    this.stops.push(() => folders.unsubscribe())
  }

  /** Waits until the journal can be shown: from this device, or else from the server. After a failed open, starts again. */
  async open(): Promise<void> {
    if (this.state.failed !== undefined) {
      this.close()
      this.start()
    }
    try {
      await Promise.all([...this.own().map(synced => synced.ready), ...this.borrowed().map(synced => optional(synced.ready)), this.readPhotosOnline()])
      this.rebuild()
      this.state.failed = undefined
    }
    catch (error) {
      this.state.failed = error instanceof LwsError && error.problem.detail ? error.problem.detail : 'Chronicle could not read your journal.'
      throw error
    }
    finally {
      this.state.loaded = true
    }
  }

  /** Reads what changed on the server now. */
  async refresh(): Promise<void> {
    await Promise.all([...this.own().map(synced => synced.refresh()), ...this.borrowed().map(synced => optional(synced.refresh())), this.readPhotos()])
    this.rebuild()
  }

  /** The person a link points at: the record's address or the node inside it. */
  person(link: string): Person | undefined {
    const now = this.personKey(link)
    return this.state.people.find(person => person.iri === now || person.node === now || person.record === now)
  }

  /**
   * The key an entry has now. An entry written on this device is named by its address once the server has stored it;
   * the key it had before keeps naming it here, so what the app remembers (the open entry) is looked up through this.
   */
  entryKey(iri: string): string {
    return this.entries.currentKey(iri)
  }

  /** The entry by its key, also by the key it had before it was stored. */
  entry(iri: string | undefined): Entry | undefined {
    if (iri === undefined) return undefined
    const now = this.entryKey(iri)
    return this.state.entries.find(e => e.iri === now)
  }

  /** The key a person has now, as `entryKey` for an entry. */
  personKey(link: string): string {
    return this.people.currentKey(link)
  }

  /** The key a journal has now, as `entryKey` for an entry. Daily stays Daily. */
  journalKey(key: string): string {
    return key === DAILY ? key : this.entries.currentKey(key)
  }

  /** A browser address for the photo's bytes, read with the app's token. Kept for as long as the page is open. */
  image(iri: string): Promise<string> {
    let url = this.images.get(iri)
    if (url === undefined) {
      if (!this.onService(iri)) return Promise.reject(new LwsError({ status: 404 }))
      url = this.fetch(iri, { cache: 'no-store', credentials: 'omit' }).then(async response => {
        if (!response.ok) throw new LwsError({ status: response.status })
        return URL.createObjectURL(await response.blob())
      })
      url.catch(() => this.images.delete(iri))
      this.images.set(iri, url)
    }
    return url
  }

  /** Chronicle shows only photos kept in this service, so a link written by another app never makes it fetch an outside address. */
  private onService(iri: string): boolean {
    try {
      return new URL(iri).origin === new URL(this.client.base).origin
    } catch {
      return false
    }
  }

  // ----- entries and people: on this device at once, stored in the background -----

  createEntry(draft: Draft): Entry {
    const row = this.entries.insert(this.file(draft), this.into(draft.journal))
    this.rebuild()
    return this.entry(row.key) ?? entryOf(row, this.folderKeys(), link => this.personKey(link))
  }

  /**
   * Changes an entry. Another journal is another folder, so the entry is then written there under a new address and
   * the old file deleted, in one write stored in order: a copy refused for good keeps the entry where it was.
   */
  updateEntry(entry: Entry, draft: Draft): Entry {
    const file = this.file(draft)
    const journal = this.journalOf(draft.journal ?? entry.journal)
    if (journal === this.journalKey(entry.journal)) {
      this.entries.update(entry.iri, { body: file.body, title: file.title, day: file.day, about: file.about })
      this.rebuild()
      return this.entry(entry.iri) ?? { ...entry, ...draft, journal }
    }
    let moved = entry.iri
    this.entries.batch(() => {
      moved = this.entries.insert(file, this.into(journal)).key
      this.removeEntry(entry)
    })
    this.rebuild()
    return this.entry(moved) ?? { ...entry, ...draft, iri: moved, journal }
  }

  removeEntry(entry: Entry): void {
    if (this.entries.failure(entry.iri)?.kind === 'insert') this.entries.dismiss(entry.iri)
    else this.entries.remove(entry.iri)
    this.rebuild()
  }

  /** Adds a journal, or gives back the one that already has this title. It shows at once and is stored in the background. */
  addJournal(title: string): JournalFolder {
    const name = title.trim()
    if (name === '') throw new Error('Give the journal a name')
    const known = this.state.journals.find(j => j.title.toLowerCase() === name.toLowerCase())
    if (known) return known
    const folder = this.entries.addFolder(name)
    this.rebuild()
    return this.state.journals.find(j => j.key === folder.key) ?? { key: folder.key, title: name, colour: colourOf(name), count: 0 }
  }

  /** The journal by its key; Daily for a key no journal has, such as one deleted elsewhere. */
  journal(key: string | undefined): JournalFolder {
    const now = key === undefined ? undefined : this.journalKey(key)
    return this.state.journals.find(j => j.key === now) ?? this.state.journals.find(j => j.key === DAILY) ?? { key: DAILY, title: DAILY_TITLE, colour: DAILY_COLOUR, count: 0 }
  }

  private journalOf(key: string): string {
    const now = this.journalKey(key)
    return now === DAILY || this.folderKeys().has(now) ? now : DAILY
  }

  /** The entry as a file, with each person named by the key they have now: their address once they are stored. */
  private file(draft: Draft): EntryFile {
    return entryFile({ ...draft, about: draft.about.map(link => this.personKey(link)) })
  }

  private into(journal: string | undefined): { folder?: string } {
    const key = this.journalOf(journal ?? DAILY)
    return key === DAILY ? {} : { folder: key }
  }

  private folderKeys(): Set<string> {
    return new Set((this.entries.folders.toArray as Folder[]).map(folder => folder.key))
  }

  addPerson(draft: PersonDraft): Person {
    const row = this.people.insert(personData(draft))
    this.rebuild()
    return personOf(row)
  }

  /** Waits until every change so far is stored, refused or in conflict. */
  async flush(): Promise<void> {
    await Promise.all([this.entries.flush(), this.people.flush()])
  }

  /** The server's reason when a change to the entry was refused for good. */
  failure(entry: Entry): string | undefined {
    const failure = this.entries.failure(entry.iri)
    return failure === undefined ? undefined : failure.detail ?? `HTTP ${failure.status ?? ''}`.trim()
  }

  /** Keeps what is stored after a change made elsewhere at the same time, and drops this device's copy of it. */
  keepStored(entry: Entry): void {
    this.entries.dismiss(entry.iri)
  }

  /** Sends waiting changes now, for example after connecting again. */
  retryNow(): void {
    for (const synced of this.synced()) synced.retryNow()
  }

  /** Removes the copies on this device and the changes still waiting, as when the person disconnects. */
  async forget(): Promise<void> {
    this.close()
    await Promise.all(this.synced().map(synced => synced.disconnect()))
  }

  close(): void {
    this.stops.splice(0).forEach(stop => stop())
    for (const synced of this.synced()) synced.close()
  }

  private synced(): Synced<unknown>[] {
    return [...this.own(), ...this.borrowed()]
  }

  /** What Chronicle keeps: the journal cannot open without them. */
  private own(): Synced<unknown>[] {
    return [this.entries, this.people] as Synced<unknown>[]
  }

  /** What other apps keep and Chronicle only shows on the days. The journal opens without them. */
  private borrowed(): Synced<unknown>[] {
    return [this.events, this.todos] as Synced<unknown>[]
  }

  private rebuild(): void {
    const folders = this.entries.folders.toArray as Folder[]
    const keys = new Set(folders.map(folder => folder.key))
    const rows = this.entries.rows.toArray as Row<EntryFile>[]
    this.state.entries = rows.map(row => entryOf(row, keys, link => this.personKey(link))).sort(byDayThenTime)
    this.relink(rows)
    const counts = new Map<string, number>()
    this.state.entries.forEach(entry => counts.set(entry.journal, (counts.get(entry.journal) ?? 0) + 1))
    this.state.journals = [
      { key: DAILY, title: DAILY_TITLE, colour: DAILY_COLOUR, count: counts.get(DAILY) ?? 0 },
      ...folders.map(folder => {
        const title = folder.title.trim() || 'Untitled journal'
        return { key: folder.key, title, colour: colourOf(title), count: counts.get(folder.key) ?? 0 }
      }),
    ].sort((a, b) => a.title.localeCompare(b.title))
    this.state.saves = Object.fromEntries(this.state.entries.flatMap(entry => {
      const status = this.entries.status(entry.iri)
      return status === 'synced' ? [] : [[entry.iri, status as SaveState]]
    }))
    this.state.people = (this.people.rows.toArray as Row<StoredPerson>[]).map(personOf).sort((a, b) => a.name.localeCompare(b.name))
    this.state.events = (this.events.rows.toArray as Row<StoredEvent>[]).map(eventOf).sort((a, b) => a.start.localeCompare(b.start))
    this.state.todos = (this.todos.rows.toArray as Row<StoredTodo>[]).filter(row => row.data.stepOf === undefined).map(todoOf)
  }

  /**
   * An entry written about a person this device had not stored yet names them by the key they had then, which no
   * other device knows. Once both are stored, the entry is written again with the person's address.
   */
  private relink(rows: Row<EntryFile>[]): void {
    if (this.relinking) return
    this.relinking = true
    try {
      for (const row of rows) {
        const about = row.data.about ?? []
        const now = about.map(link => this.personKey(link))
        const settled = now.every(link => !link.startsWith('urn:uuid:'))
        if (row.resource !== undefined && settled && this.entries.status(row.key) === 'synced' && now.some((link, at) => link !== about[at])) {
          this.entries.update(row.key, { about: now })
        }
      }
    }
    finally {
      this.relinking = false
    }
  }

  // ----- photos: images, read and written straight from the service -----

  /**
   * The photos are listed by the service and not kept on this device. Without a network the journal opens from this
   * device all the same, and the photos follow once the network is back. An answer from the service still counts.
   */
  private async readPhotosOnline(): Promise<void> {
    try {
      await this.readPhotos()
    }
    catch (error) {
      if (error instanceof LwsError || typeof navigator === 'undefined' || navigator.onLine !== false) throw error
      const again = () => void this.readPhotos().catch((failure: unknown) => console.warn('Chronicle could not read the photos', failure))
      window.addEventListener('online', again, { once: true })
      this.stops.push(() => window.removeEventListener('online', again))
    }
  }

  private async readPhotos(): Promise<void> {
    if (this.search === undefined || this.root === undefined) {
      const storage = await this.client.lws.storage(this.client.base, this.client.persona)
      this.root = storage.root
      this.search = storage.search
    }
    const photos = await this.find([PHOTO]).then(found => inParallel(found, member => this.readPhoto(member.id)))
    this.state.photos = Object.fromEntries(photos.map(photo => [photo.iri, photo]))
  }

  /** Every resource of these kinds, wherever it is in the persona. */
  private async find(kinds: string[]): Promise<Member[]> {
    if (this.search === undefined) throw new LwsError({ status: 501, detail: 'This Hypersona cannot find things by their kind.' })
    return (await this.client.lws.search(this.search, { [CONFORMS_TO]: [kinds] })).flatMap(page => page.items)
  }

  private async readPhoto(iri: string): Promise<Photo> {
    const details = await this.details(iri)
    const caption = first(details, iri, `${S}caption`)
    const taken = first(details, iri, `${S}dateCreated`)
    return { iri, about: links(values(details, iri, `${S}about`)), ...(caption ? { caption } : {}), ...(taken ? { taken } : {}) }
  }

  private async details(iri: string): Promise<Triple[]> {
    const metadata = await this.client.lws.describedBy(iri)
    const fetched = await this.client.lws.read(metadata)
    return parse(fetched.text, fetched.mediaType, metadata, this.loadContext)
  }

  private home(title: string): Promise<string> {
    let home = this.homes.get(title)
    if (home === undefined) {
      if (this.root === undefined) throw new Error('Open the journal first')
      home = findOrCreateContainer(this.client.lws, this.root, title, this.loadContext)
      home.catch(() => this.homes.delete(title))
      this.homes.set(title, home)
    }
    return home
  }

  /** Stores a photo that is already made small and stripped of its camera details (see `photo.ts`). */
  async addPhoto(image: Blob, details: { caption?: string, taken?: string, about?: string[] } = {}): Promise<Photo> {
    const container = await this.home(HOME)
    const headers = new Headers({ 'Content-Type': image.type || 'image/jpeg' })
    headers.append('Link', `<${PHOTO}>; rel="${CONFORMS_TO}"`)
    headers.set('Idempotency-Key', `"${crypto.randomUUID()}"`)
    const response = await this.fetch(container, { method: 'POST', headers, body: image, cache: 'no-store', credentials: 'omit' })
    if (!response.ok) throw new LwsError(await problem(response))
    const location = response.headers.get('Location')
    if (location === null) throw new LwsError({ status: response.status, detail: 'The server named no address for the photo' })
    const iri = new URL(location, container).href
    const photo: Photo = { iri, about: (details.about ?? []).map(link => this.personKey(link)), ...(details.caption ? { caption: details.caption } : {}), ...(details.taken ? { taken: details.taken } : {}) }
    const triples: Triple[] = []
    if (photo.caption) triples.push(fact(iri, `${S}caption`, lit(photo.caption)))
    if (photo.taken) triples.push(fact(iri, `${S}dateCreated`, lit(photo.taken, `${XSD}dateTime`)))
    photo.about.forEach(link => triples.push(fact(iri, `${S}about`, ref(link))))
    await this.writeDetails(iri, PHOTO, PHOTO_TERMS, triples)
    this.state.photos = { ...this.state.photos, [iri]: photo }
    this.images.set(iri, Promise.resolve(URL.createObjectURL(image)))
    return photo
  }

  /**
   * Replaces the file's details in its metadata, about the file by its full address, and keeps every other statement
   * the metadata holds. The kind is stated again, so the file keeps it whatever the metadata said before.
   */
  private async writeDetails(iri: string, kind: string, managed: string[], details: Triple[]): Promise<void> {
    const metadata = await this.client.lws.describedBy(iri)
    const current = await this.client.lws.read(metadata)
    const kept = (await parse(current.text, current.mediaType, metadata, this.loadContext))
      .filter(t => !(t.subject.value === iri && (managed.includes(t.predicate) || (t.predicate === CONFORMS_TO && sameVersion(t.object.value, kind)))))
    const triples = [...kept, fact(iri, CONFORMS_TO, ref(kind)), ...details]
    await this.client.lws.replace(metadata, toTurtle(triples), 'text/turtle', current.etag)
  }
}

function fact(subject: string, predicate: string, object: Term): Triple {
  return { subject: ref(subject), predicate, object }
}

function entryFile(draft: Draft): EntryFile {
  const title = draft.title.trim()
  return {
    body: writeEntry(draft.body),
    ...(title === '' ? {} : { title }),
    ...(/^\d{4}-\d{2}-\d{2}$/u.test(draft.day) ? { day: draft.day } : {}),
    about: [...draft.about],
  }
}

function entryOf(row: Row<EntryFile>, folders: Set<string>, person: (link: string) => string): Entry {
  return {
    iri: row.key,
    journal: !row.elsewhere && row.folder !== undefined && folders.has(row.folder) ? row.folder : DAILY,
    ...(row.resource === undefined ? {} : { resource: row.resource }),
    title: row.data.title ?? '',
    day: (row.data.day ?? '').slice(0, 10),
    about: (row.data.about ?? []).map(person),
    body: parseEntry(row.data.body),
  }
}

/** A person as the people shape keeps them. E-mail and telephone are links, `mailto:` and `tel:`. */
function personData(draft: PersonDraft): StoredPerson {
  const text = (value: string | undefined) => (value === undefined || value.trim() === '' ? undefined : value.trim())
  const data: Record<string, unknown> = {
    name: draft.name.trim(),
    givenName: text(draft.givenName),
    familyName: text(draft.familyName),
    nickname: text(draft.nickname),
    organization: text(draft.organization),
    note: text(draft.note),
    birthday: text(draft.birthday),
    email: draft.email?.map(mail => (mail.startsWith('mailto:') ? mail : `mailto:${mail}`)),
    telephone: draft.telephone?.map(tel => (tel.startsWith('tel:') ? tel : `tel:${tel.replace(/\s+/gu, '')}`)),
  }
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0))) as unknown as StoredPerson
}

function personOf(row: Row<StoredPerson>): Person {
  const { name, givenName, familyName, nickname, birthday, organization, note } = row.data
  const optional = { givenName, familyName, nickname, birthday, organization, note }
  return {
    iri: row.key,
    node: row.key,
    ...(row.resource === undefined ? {} : { record: row.resource }),
    name,
    email: row.data.email ?? [],
    telephone: row.data.telephone ?? [],
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
  }
}

function eventOf(row: Row<StoredEvent>): CalendarEvent {
  const { summary, start, end, location, recurrence, timeZone, allDay, exceptions, attendee } = row.data
  return {
    iri: row.key, summary, start, attendees: attendee ?? [],
    ...(end ? { end } : {}), ...(location ? { location } : {}),
    ...(recurrence ? { recurrence } : {}), ...(timeZone ? { timeZone } : {}), ...(allDay ? { allDay } : {}), ...(exceptions?.length ? { exceptions } : {}),
  }
}

function todoOf(row: Row<StoredTodo>): Todo {
  const { name, due, endTime } = row.data
  return { iri: row.key, name, done: row.data.actionStatus === 'CompletedActionStatus', ...(due ? { due } : {}), ...(endTime ? { doneAt: endTime } : {}) }
}

/** A journal keeps its colour on every device: it comes from the title. */
function colourOf(title: string): string {
  let hash = 0
  for (const char of title.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return COLOURS[hash % COLOURS.length]!
}

function links(terms: Term[]): string[] {
  return terms.filter(t => t.kind === 'iri').map(t => t.value)
}

function byDayThenTime(a: Entry, b: Entry): number {
  return a.day.localeCompare(b.day) || (a.body.time ?? '').localeCompare(b.body.time ?? '') || a.iri.localeCompare(b.iri)
}

function cachedLoader(fetchImpl: typeof fetch): ContextLoader {
  const kept = new Map<string, Promise<unknown>>()
  return url => {
    let context = kept.get(url)
    if (context === undefined) {
      context = fetchImpl(url, { credentials: 'omit' }).then(response => {
        if (!response.ok) throw new Error(`The context ${url} could not be read`)
        return response.json()
      })
      context.catch(() => kept.delete(url))
      kept.set(url, context)
    }
    return context
  }
}

async function problem(response: Response): Promise<{ status: number, detail?: string }> {
  try {
    const body = await response.json() as { detail?: unknown }
    return typeof body.detail === 'string' ? { status: response.status, detail: body.detail } : { status: response.status }
  }
  catch {
    return { status: response.status }
  }
}

/**
 * Waits for a read the journal can do without, such as the to-dos on a connection made before Chronicle asked for
 * their newest version. A refused read leaves them off the days; only an ended connection (401) still counts, so
 * Chronicle asks the person to connect again.
 */
async function optional(read: Promise<void>): Promise<void> {
  try {
    await read
  }
  catch (error) {
    if (error instanceof LwsError && error.status === 401) throw error
    console.warn('Chronicle could not read the calendar events or to-dos it shows on the days', error)
  }
}

// FIXTURE: a small in-memory stand-in for one persona's Linked Web Storage, enough for Chronicle: the storage
// description, a type search, containers, files of any media type with their metadata, ETags and If-Match. It checks
// no token and no consent, so it is not evidence about the real server. Like the server after THU-496, it refuses a
// metadata write that names the metadata itself (`<>`) instead of the file. It serves the shape catalog for the
// shapes Chronicle keeps through the SDK's sync (people, calendar events, to-dos), with the contexts and schemas
// recorded in `shape/`.

import eventContext from '../../../shape/Event.context.jsonld?raw'
import eventSchema from '../../../shape/Event.schema.json?raw'
import personContext from '../../../shape/Person.context.jsonld?raw'
import personSchema from '../../../shape/Person.schema.json?raw'
import todoContext from '../../../shape/Todo.context.jsonld?raw'
import todoSchema from '../../../shape/Todo.schema.json?raw'
import { compatibleWith } from '@hypersona-org/sdk'

/** What the server sends for a listing since the LWS drafts of 23 Nov 2026. */
const LWS_JSON = 'application/ld+json; profile="https://www.w3.org/ns/lws/v1"'

export const BASE = 'https://hypersona.test'
export const PERSONA = '0b5e3c9a-8f1e-4c35-9d0a-2a6f0e7d1b42'
const ROOT = `${BASE}/p/${PERSONA}/r/`
const SEARCH = `${BASE}/p/${PERSONA}/types/search`
const CONFORMS_TO = 'http://purl.org/dc/terms/conformsTo'

const SHAPES = [
  { slug: 'people', version: '1.0.0', name: 'Person', targetClass: 'http://www.w3.org/2006/vcard/ns#Individual', context: personContext, schema: personSchema },
  { slug: 'calendar', version: '1.0.0', name: 'Event', targetClass: 'http://www.w3.org/2002/12/cal/ical#Vevent', context: eventContext, schema: eventSchema },
  { slug: 'todo', version: '1.4.0', name: 'Todo', targetClass: 'https://schema.org/Action', context: todoContext, schema: todoSchema },
]
const shapeFile = (shape: typeof SHAPES[number], file: string) => `${BASE}/shapes/${shape.slug}/${shape.version}/${shape.name}.${file}`
/** The address of a shape's context in the catalog, as a document written with it names it. */
export const contextOf = (name: string) => shapeFile(SHAPES.find(shape => shape.name === name)!, 'context.jsonld')

interface Stored {
  container: boolean
  parent?: string
  body: string | Blob
  mediaType: string
  version: number
  conformsTo: string[]
}

export interface Sent {
  method: string
  url: string
  contentType?: string
  link?: string
  body?: string | Blob
}

export class FakeStorage {
  readonly resources = new Map<string, Stored>()
  readonly sent: Sent[] = []
  readonly contexts = new Map<string, unknown>()
  /** Answers every request to this address, or of this method, with this status. */
  refuse?: (request: Sent) => number | undefined
  private next = 0

  constructor() {
    this.resources.set(ROOT, { container: true, body: '', mediaType: '', version: 1, conformsTo: [] })
  }

  get root(): string {
    return ROOT
  }

  /** Stores a resource as another app would, straight into the storage. */
  put(body: string | Blob, mediaType: string, conformsTo: string[] = [], parent = ROOT): string {
    const iri = `${ROOT}${++this.next}`
    this.resources.set(iri, { container: false, parent, body, mediaType, version: 1, conformsTo })
    // As the server does: the metadata states the kinds the resource declares, about it by its full IRI.
    const kinds = conformsTo.map(kind => `<${iri}> <${CONFORMS_TO}> <${kind}> .\n`).join('')
    this.resources.set(`${iri}.meta`, { container: false, body: kinds, mediaType: 'text/turtle', version: 1, conformsTo: [] })
    return iri
  }

  metadataOf(iri: string): string {
    return String(this.resources.get(`${iri}.meta`)?.body ?? '')
  }

  /** The kinds a resource has: what its create declared and what its metadata states. */
  kinds(iri: string): string[] {
    const stated = [...this.metadataOf(iri).matchAll(new RegExp(`<${escape(iri)}> <${CONFORMS_TO}> <([^>]+)>`, 'gu'))].map(m => m[1]!)
    return [...new Set([...this.resources.get(iri)!.conformsTo, ...stated])]
  }

  readonly fetch: typeof fetch = async (input, given = {}) => {
    const init = input instanceof Request ? await fromRequest(input) : given
    const url = input instanceof Request ? input.url : String(input)
    const headers = new Headers(init.headers)
    const request: Sent = { method: init.method ?? 'GET', url, ...(headers.get('Content-Type') ? { contentType: headers.get('Content-Type')! } : {}), ...(headers.get('Link') ? { link: headers.get('Link')! } : {}), ...(init.body === undefined || init.body === null ? {} : { body: init.body as string | Blob }) }
    this.sent.push(request)
    const refused = this.refuse?.(request)
    if (refused) return problem(refused)
    if (this.contexts.has(url)) return json(this.contexts.get(url), 'application/ld+json')
    if (url === `${BASE}/shapes`) {
      return json({ packages: SHAPES.map(shape => ({ slug: shape.slug, version: shape.version, shapes: [{ iri: `https://hypersona.org/shapehub/${shape.slug}/${shape.version}#${shape.name}`, name: shape.name, targetClass: shape.targetClass, context: shapeFile(shape, 'context.jsonld'), schema: shapeFile(shape, 'schema.json') }] })) })
    }
    for (const shape of SHAPES) {
      if (url === shapeFile(shape, 'context.jsonld')) return new Response(shape.context, { headers: { 'Content-Type': 'application/ld+json' } })
      if (url === shapeFile(shape, 'schema.json')) return new Response(shape.schema, { headers: { 'Content-Type': 'application/json' } })
    }
    if (url === `${BASE}/p/${PERSONA}/storage`) {
      return json({ service: [{ type: 'StorageRoot', serviceEndpoint: ROOT }, { type: 'TypeSearchService', serviceEndpoint: SEARCH }] })
    }
    if (url === SEARCH) return this.search(String(init.body ?? '{}'))
    const stored = this.resources.get(url)
    if (!stored) return problem(404)
    const etag = stored.container ? `"listing-${this.members(url).map(m => `${m.id}@${m.modified}`).join('|')}"` : `"${stored.version}"`
    const ifMatch = headers.get('If-Match')
    if (ifMatch && ifMatch !== '*' && ifMatch !== etag) return problem(412)
    if ((request.method === 'GET' || request.method === 'HEAD') && headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag } })
    const link = url.endsWith('.meta') ? '' : `<${url}.meta>; rel="describedby"`
    switch (request.method) {
      case 'HEAD':
        return new Response(null, { headers: { ETag: etag, Link: link } })
      case 'GET':
        if (stored.container) return new Response(JSON.stringify({ items: this.members(url) }), { headers: { 'Content-Type': LWS_JSON, ETag: etag, Link: link } })
        return new Response(stored.body, { headers: { 'Content-Type': stored.mediaType, ETag: etag, Link: link } })
      case 'POST':
        return this.create(url, headers, init.body as string | Blob | undefined)
      case 'PUT': {
        const body = init.body instanceof Blob ? init.body : String(init.body ?? '')
        if (url.endsWith('.meta') && typeof body === 'string' && /<>/u.test(body)) return problem(422)
        stored.body = body
        stored.mediaType = headers.get('Content-Type') ?? stored.mediaType
        stored.version++
        return new Response(null, { status: 204, headers: { ETag: `"${stored.version}"` } })
      }
      case 'DELETE':
        this.resources.delete(url)
        this.resources.delete(`${url}.meta`)
        return new Response(null, { status: 204 })
      default:
        return problem(405)
    }
  }

  private create(container: string, headers: Headers, body: string | Blob | undefined): Response {
    const link = headers.get('Link') ?? ''
    if (link.includes('lws#Container')) {
      const iri = `${ROOT}c${++this.next}/`
      this.resources.set(iri, { container: true, parent: container, body: '', mediaType: '', version: 1, conformsTo: [] })
      this.resources.set(`${iri}.meta`, { container: false, body: '', mediaType: 'text/turtle', version: 1, conformsTo: [] })
      return new Response(null, { status: 201, headers: { Location: iri } })
    }
    const conformsTo = link.split(',').map(part => part.trim())
      .filter(part => part.startsWith('<') && part.endsWith('>; rel="http://purl.org/dc/terms/conformsTo"'))
      .map(part => part.slice(1, part.indexOf('>')))
    const iri = this.put(body ?? '', headers.get('Content-Type') ?? 'application/octet-stream', conformsTo, container)
    return new Response(null, { status: 201, headers: { Location: iri, ETag: '"1"' } })
  }

  private members(container: string) {
    return [...this.resources].filter(([, r]) => r.parent === container).map(([id, r]) => ({ id, type: r.container ? ['Container'] : ['DataResource'], modified: String(r.version) }))
  }

  private search(query: string): Response {
    const wanted = (JSON.parse(query) as Record<string, (string | string[])[]>)[CONFORMS_TO] ?? []
    const items = [...this.resources]
      .filter(([iri, r]) => !r.container && !iri.endsWith('.meta'))
      .filter(([iri]) => wanted.every(group => [group].flat().some(kind => this.kinds(iri).some(held => compatibleWith(kind, held)))))
      .map(([id, r]) => ({ id, type: ['DataResource'], modified: String(r.version) }))
    return new Response(JSON.stringify({ items }), { headers: { 'Content-Type': LWS_JSON, ETag: `"s${items.length}"` } })
  }
}

async function fromRequest(request: Request): Promise<RequestInit> {
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
  const type = request.headers.get('Content-Type') ?? ''
  const body = hasBody ? (type.startsWith('image/') ? await request.blob() : await request.text()) : undefined
  return { method: request.method, headers: request.headers, ...(body === undefined ? {} : { body }) }
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

function json(value: unknown, type = 'application/json'): Response {
  return new Response(JSON.stringify(value), { headers: { 'Content-Type': type } })
}

function problem(status: number): Response {
  return new Response(JSON.stringify({ status, title: 'Refused by the fixture' }), { status, headers: { 'Content-Type': 'application/problem+json' } })
}

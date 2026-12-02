// The kinds Chronicle reads and writes. All of them are shipped with the server: journal, people and calendar 1.0.0
// (PR 320) and todo. Journal entries and photos are ordinary kinds: a grant on Markdown files or on images covers them.

export const ENTRY = 'https://hypersona.org/shapehub/journal@1.0.0#Entry'
export const PHOTO = 'https://hypersona.org/shapehub/journal@1.0.0#Photo'
export const PERSON = 'https://hypersona.org/shapehub/people@1.0.0#Person'
export const EVENT = 'https://hypersona.org/shapehub/calendar@1.0.0#Event'
/** Every version of the to-do shape another app may have written. Chronicle only reads them. */
export const TODOS = [
  'https://hypersona.org/shapehub/todo@1.4.0#Todo',
  'https://hypersona.org/shapehub/todo/1.3.0#Todo',
  'https://hypersona.org/shapehub/todo/1.2.0#Todo',
  'https://hypersona.org/shapehub/todo/1.1.0#Todo',
  'https://hypersona.org/shapehub/todo/1.0.0#Todo',
]

export const NS = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  dcterms: 'http://purl.org/dc/terms/',
  schema: 'https://schema.org/',
  vcard: 'http://www.w3.org/2006/vcard/ns#',
  ical: 'http://www.w3.org/2002/12/cal/ical#',
  jr: 'https://hypersona.org/ns/journal#',
} as const

export const RDF_TYPE = `${NS.rdf}type`
export const CONFORMS_TO = `${NS.dcterms}conformsTo`

/** What one access request asks for, in the shape `OAuthSession` takes. */
export interface Access {
  datatypes: string[]
  actions: ('read' | 'create' | 'modify' | 'delete')[]
  purpose: string
}

/** One purpose for the whole request: the server refuses a request whose details name different purposes. */
const purpose = 'Keep your journal entries and photos, know the people you write about, and show your calendar and to-dos on the day they belong to'

/**
 * What Chronicle asks for, kind by kind. Chronicle only reads to-dos and calendar events: they belong to Folio Tasks and
 * the calendar. Each ask is its own authorization detail, so the grant keeps these actions per kind (THU-510).
 */
export const ASKS: Access[] = [
  { datatypes: [ENTRY, PHOTO], actions: ['read', 'create', 'modify', 'delete'], purpose },
  { datatypes: [PERSON], actions: ['read', 'create', 'modify'], purpose },
  { datatypes: [EVENT, TODOS[0]!], actions: ['read'], purpose },
]

/** The sign-in request: one authorization detail per ask. */
export function access(): Access[] {
  return ASKS.map(ask => ({ ...ask, datatypes: [...ask.datatypes], actions: [...ask.actions] }))
}

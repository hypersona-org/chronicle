import jsonld from 'jsonld'
import type { JsonLd } from 'jsonld/jsonld-spec.js'
import { Parser } from 'n3'

// Reading and writing the few RDF documents Chronicle touches: a file's metadata (Turtle or JSON-LD) and the people,
// events and to-dos other apps store as JSON-LD. Chronicle reads terms by their full IRI, so it does not depend on the
// context another app wrote with.

export type Term =
  | { kind: 'iri', value: string }
  | { kind: 'blank', value: string }
  | { kind: 'literal', value: string, datatype: string, language?: string }

export interface Triple {
  subject: Term
  predicate: string
  object: Term
}

export type ContextLoader = (url: string) => Promise<unknown>

const N3_TYPES = new Set(['text/turtle', 'application/n-triples', 'application/n-quads', 'application/trig'])

function essence(mediaType: string): string {
  return mediaType.split(';')[0]!.trim().toLowerCase()
}

export async function parse(text: string, mediaType: string, base: string, loadContext: ContextLoader): Promise<Triple[]> {
  if (text.trim() === '') return []
  const type = essence(mediaType)
  if (type === 'application/ld+json' || type === 'application/json') {
    const quads = await jsonld.toRDF(JSON.parse(text) as JsonLd, {
      base,
      documentLoader: async (url: string) => ({ contextUrl: undefined, documentUrl: url, document: await loadContext(url) as JsonLd }),
    }) as unknown as Quad[]
    return quads.map(toTriple)
  }
  if (!N3_TYPES.has(type)) throw new Error(`${type} is not RDF`)
  return (new Parser({ baseIRI: base, format: type }).parse(text) as unknown as Quad[]).map(toTriple)
}

interface Quad {
  subject: { termType: string, value: string }
  predicate: { value: string }
  object: { termType: string, value: string, datatype?: { value: string }, language?: string }
}

function toTriple(quad: Quad): Triple {
  return { subject: term(quad.subject), predicate: quad.predicate.value, object: term(quad.object) }
}

function term(node: Quad['object']): Term {
  if (node.termType === 'Literal') {
    return { kind: 'literal', value: node.value, datatype: node.datatype?.value ?? 'http://www.w3.org/2001/XMLSchema#string', ...(node.language ? { language: node.language } : {}) }
  }
  return { kind: node.termType === 'BlankNode' ? 'blank' : 'iri', value: node.value.replace(/^_:/u, '') }
}

/** The values of `predicate` on `subject`. */
export function values(triples: Triple[], subject: string, predicate: string): Term[] {
  return triples.filter(t => t.subject.kind !== 'literal' && t.subject.value === subject && t.predicate === predicate).map(t => t.object)
}

export function first(triples: Triple[], subject: string, predicate: string): string | undefined {
  return values(triples, subject, predicate)[0]?.value
}

/** The subjects typed with `type`. */
export function typed(triples: Triple[], type: string): string[] {
  return [...new Set(triples.filter(t => t.predicate === 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type' && t.object.value === type).map(t => t.subject.value))]
}

function iri(value: string): string {
  if (/[\s<>"{}|\\^`]/u.test(value)) throw new Error(`Not an IRI: ${value}`)
  return `<${value}>`
}

function literal(value: string): string {
  // JSON escapes quotes, backslashes and control characters the way Turtle reads them (ECHAR and UCHAR).
  return JSON.stringify(value)
}

function serialize(t: Term, blankAllowed: boolean): string {
  if (t.kind === 'iri') return iri(t.value)
  if (t.kind === 'blank') {
    if (!blankAllowed) throw new Error('A blank node cannot be a predicate')
    return `_:${t.value.replace(/[^A-Za-z0-9_-]/gu, '_')}`
  }
  if (t.language) return `${literal(t.value)}@${t.language}`
  if (t.datatype === 'http://www.w3.org/2001/XMLSchema#string') return literal(t.value)
  return `${literal(t.value)}^^${iri(t.datatype)}`
}

/** N-Triples, which is also Turtle. Every subject is written in full, so nothing depends on the document's own address. */
export function toTurtle(triples: Triple[]): string {
  return triples.map(t => `${serialize(t.subject, true)} ${iri(t.predicate)} ${serialize(t.object, true)} .`).join('\n') + (triples.length ? '\n' : '')
}

export const lit = (value: string, datatype = 'http://www.w3.org/2001/XMLSchema#string'): Term => ({ kind: 'literal', value, datatype })
export const ref = (value: string): Term => ({ kind: 'iri', value })

import type { AccessRequest } from '@hypersona-org/sdk'
import { access as chronicleAccess } from '@/chronicle/kinds'

/**
 * The apps of the suite. This is Chronicle, an app of its own at its own address, with its own client and consent.
 * Folio (Tasks, Docs and Slides) is one app at its own address (hypersona-org/folio); it is listed here so the pages
 * can link to it.
 */
export type PartId = 'tasks' | 'docs' | 'slides' | 'chronicle'

export const PART_IDS: readonly PartId[] = ['tasks', 'docs', 'slides', 'chronicle']

export interface Part {
  /** The name the person sees. */
  name: string
  /** Folio parts share the Folio look. Chronicle has its own. */
  folio: boolean
  /**
   * The part's page colour. It is the browser's theme colour and the manifest's, and it matches the page background,
   * which shows when the page scrolls past its ends (`html` in chronicle.css).
   */
  background: string
}

export const PARTS: Record<PartId, Part> = {
  tasks: { name: 'Folio Tasks', folio: true, background: '#ffffff' },
  docs: { name: 'Folio Docs', folio: true, background: '#ffffff' },
  slides: { name: 'Folio Slides', folio: true, background: '#ffffff' },
  chronicle: { name: 'Chronicle', folio: false, background: '#fbf7f2' },
}

/** What Chronicle asks Hypersona for. Read-only on calendar events and to-dos; see ASKS in chronicle/kinds.ts. */
export function chronicleRequest(): AccessRequest[] {
  return chronicleAccess()
}

export function isPartId(value: unknown): value is PartId {
  return typeof value === 'string' && (PART_IDS as readonly string[]).includes(value)
}

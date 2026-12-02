import chronicleShot from './chronicle.webp'

/**
 * What each part says before Connect, from the approved signed-out frames (round v51: Tasks 457:8658, Docs 457:9171,
 * Slides 457:10015, Chronicle 458:8770; phone 458:9615 and on). Pictures and rows here are a picture of the app,
 * stored nowhere.
 */
export interface SignedOutCopy {
  kicker: string
  /** The headline is `{lead} you own.`, the last two words under a highlighter. */
  lead: string
  body: string
  /** A screenshot of the built app, shown in the window on a wide screen. */
  shot: string
  /** What the consent card in the picture lists: every kind the part asks for (src/suite/parts.ts), with its actions. */
  rows: { kind: string, actions: string, on: boolean }[]
  note: string
  steps: [string, string][]
}

const connect = (name: string): [string, string] => ['Connect', `Sign in on Hypersona. ${name} never sees how you sign in.`]

export const SIGNED_OUT: { chronicle: SignedOutCopy } = {
  chronicle: {
    kicker: 'Photos, people and places, day by day',
    lead: 'Your days, in a place',
    body: 'Chronicle keeps every entry and photo in your own Hypersona persona, not in this app. Your calendar and your to-dos from Folio Tasks show up on the day they belong to.',
    shot: chronicleShot,
    rows: [
      { kind: 'Journal', actions: 'See, add, change and delete', on: true },
      { kind: 'People', actions: 'See, add and change', on: true },
      { kind: 'Calendar and to-dos', actions: 'See only', on: true },
    ],
    note: 'Thursday 26 November · 1 entry · 2 to-dos',
    steps: [
      connect('Chronicle'),
      ['Choose what it sees', 'Hypersona shows what Chronicle asks for: your journal and people, and to see your calendar and to-dos. You say yes or no.'],
      ['Write, and look back', 'Your day gathers its photos, places and finished to-dos. Every change shows in your Hypersona activity.'],
    ],
  },
}

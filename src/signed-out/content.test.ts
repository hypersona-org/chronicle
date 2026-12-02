import { describe, expect, it } from 'vitest'
import { chronicleRequest } from '@/suite/parts'
import { SIGNED_OUT } from './content'

const WORDS: Record<string, string> = { read: 'See', create: 'add', modify: 'change', delete: 'delete' }

function said(actions: string[]): string {
  const words = ['read', 'create', 'modify', 'delete'].filter(action => actions.includes(action)).map(action => WORDS[action])
  if (words.length === 1 && words[0] === 'See') return 'See only'
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
}
describe('the consent card on the signed-out page', () => {
  it('lists one row per request of Chronicle, with the actions it asks for, and no more', () => {
    const asked = chronicleRequest().map(request => said(request.actions))
    const shown = SIGNED_OUT.chronicle.rows.filter(row => row.on).map(row => row.actions)
    expect(shown).toEqual(asked)
  })
})

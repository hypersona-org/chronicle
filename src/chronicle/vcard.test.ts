import { describe, expect, it } from 'vitest'
import { parseVcards, toVcard } from './vcard'

describe('vCard', () => {
  it('reads cards, folded lines and escapes', () => {
    const text = 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Peeters;Anna;;;\r\nFN:Anna Peeters\r\nEMAIL;TYPE=home:anna@example.org\r\nTEL;TYPE=cell:+32 470 00 00 00\r\nBDAY:1990-04-02\r\nNOTE:Plot 14\\, by the\r\n  gate\r\nEND:VCARD\r\nBEGIN:VCARD\r\nN:Claes;Ruben;;;\r\nEND:VCARD\r\n'
    expect(parseVcards(text)).toEqual([
      { name: 'Anna Peeters', givenName: 'Anna', familyName: 'Peeters', email: ['anna@example.org'], telephone: ['+32 470 00 00 00'], birthday: '1990-04-02', note: 'Plot 14, by the gate' },
      { name: 'Ruben Claes', givenName: 'Ruben', familyName: 'Claes', email: [], telephone: [] },
    ])
  })

  it('writes a card that reads back the same', () => {
    const person = { iri: 'x', node: 'y', name: 'Mira Jacobs', givenName: 'Mira', familyName: 'Jacobs', email: ['mailto:mira@example.org'], telephone: ['tel:+3200000000'], organization: 'Allotments; North', email2: undefined }
    const read = parseVcards(toVcard(person))[0]!
    expect(read).toMatchObject({ name: 'Mira Jacobs', givenName: 'Mira', familyName: 'Jacobs', email: ['mira@example.org'], telephone: ['+3200000000'], organization: 'Allotments; North' })
    expect(toVcard(person)).toContain(String.raw`ORG:Allotments\; North`)
  })
})

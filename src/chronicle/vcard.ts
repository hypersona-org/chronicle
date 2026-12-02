import type { Person, PersonDraft } from './journal'

// vCard (RFC 6350) in and out, for the fields the people package keeps. Folded lines are unfolded; parameters such as
// TYPE are read past; a card without FN takes its name from N.

function unfold(text: string): string[] {
  return text.replace(/\r\n?/gu, '\n').replace(/\n[ \t]/gu, '').split('\n')
}

function unescape(value: string): string {
  return value.replace(/\\([\\,;nN])/gu, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c))
}

function escape(value: string): string {
  return value.replace(/[\\,;]/gu, c => `\\${c}`).replace(/\n/gu, '\\n')
}

/** Splits a structured value at the semicolons that are not escaped. */
function components(value: string): string[] {
  return value.split(/(?<!\\);/u).map(unescape)
}

function vdate(value: string): string | undefined {
  const plain = value.replace(/-/gu, '')
  const match = /^(\d{4})(\d{2})(\d{2})$/u.exec(plain)
  return match ? `${match[1]}-${match[2]}-${match[3]}` : undefined
}

export function parseVcards(text: string): PersonDraft[] {
  const cards: PersonDraft[] = []
  let card: (PersonDraft & { email: string[], telephone: string[] }) | undefined
  let n: string[] | undefined
  for (const line of unfold(text)) {
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const name = line.slice(0, colon).split(';')[0]!.split('.').pop()!.toUpperCase()
    const value = line.slice(colon + 1)
    if (name === 'BEGIN' && value.toUpperCase() === 'VCARD') {
      card = { name: '', email: [], telephone: [] }
      n = undefined
      continue
    }
    if (card === undefined) continue
    switch (name) {
      case 'FN': card.name = unescape(value).trim(); break
      case 'N': n = components(value); break
      case 'NICKNAME': card.nickname = unescape(value).trim(); break
      case 'EMAIL': card.email.push(value.replace(/^mailto:/iu, '').trim()); break
      case 'TEL': card.telephone.push(value.replace(/^tel:/iu, '').trim()); break
      case 'BDAY': { const day = vdate(value.trim()); if (day) card.birthday = day; break }
      case 'ORG': card.organization = components(value)[0]!.trim(); break
      case 'NOTE': card.note = unescape(value).trim(); break
      case 'END':
        if (n) {
          if (n[1]?.trim()) card.givenName = n[1].trim()
          if (n[0]?.trim()) card.familyName = n[0].trim()
        }
        if (card.name === '') card.name = [card.givenName, card.familyName].filter(Boolean).join(' ')
        if (card.name !== '') cards.push(card)
        card = undefined
        break
      default: break
    }
  }
  return cards
}

export function toVcard(person: Person): string {
  const lines = ['BEGIN:VCARD', 'VERSION:4.0', `FN:${escape(person.name)}`]
  if (person.givenName || person.familyName) lines.push(`N:${escape(person.familyName ?? '')};${escape(person.givenName ?? '')};;;`)
  if (person.nickname) lines.push(`NICKNAME:${escape(person.nickname)}`)
  person.email.forEach(mail => lines.push(`EMAIL:${mail.replace(/^mailto:/u, '')}`))
  person.telephone.forEach(tel => lines.push(`TEL;VALUE=uri:${tel.startsWith('tel:') ? tel : `tel:${tel}`}`))
  if (person.birthday) lines.push(`BDAY:${person.birthday.replace(/-/gu, '')}`)
  if (person.organization) lines.push(`ORG:${escape(person.organization)}`)
  if (person.note) lines.push(`NOTE:${escape(person.note)}`)
  lines.push('END:VCARD')
  return lines.join('\r\n') + '\r\n'
}

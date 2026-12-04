import type { Journal, Person } from './journal'
import { DAILY } from './journal'
import { isoDate } from './month'
import type { Scene } from './scenes'
import { drawScene } from './scenes'

// A made-up journal to try Chronicle with: three invented people and two weeks of entries at invented places, with
// drawn pictures. Every entry says it is a sample, and the screens say so while any sample entry is there.

interface SampleEntry {
  /** Days before today. */
  ago: number
  title: string
  text: string
  time: string
  place: string
  weather?: string
  with: string[]
  pictures: Scene[]
}

const PLACES: Record<string, { lat: number, lon: number }> = {
  'Kouter allotments': { lat: 51.0386, lon: 3.7402 },
  'Café on the square': { lat: 51.0541, lon: 3.7276 },
  'The dyke': { lat: 51.0252, lon: 3.7611 },
  'Ghent centre': { lat: 51.0569, lon: 3.7213 },
}

const PEOPLE = [
  { name: 'Anna Peeters', givenName: 'Anna', familyName: 'Peeters', note: 'Made up for the sample journal.' },
  { name: 'Ruben Claes', givenName: 'Ruben', familyName: 'Claes', note: 'Made up for the sample journal.' },
  { name: 'Mira Jacobs', givenName: 'Mira', familyName: 'Jacobs', note: 'Made up for the sample journal.' },
]

export const SAMPLE: SampleEntry[] = [
  { ago: 0, title: 'Short morning at the plot', time: '08:40', place: 'Kouter allotments', weather: '-2° and frost', with: ['Anna Peeters'], pictures: ['frost', 'garden', 'shed'],
    text: 'Frost on the beds, but the garlic is up. I cleared the last of the bean poles and stacked them by the shed. Coffee with Anna at the gate, and she lends me the long ladder on Saturday. The roof can wait one more week.' },
  { ago: 1, title: 'Seed catalogue on the sofa', time: '20:10', place: 'Ghent centre', with: [], pictures: [],
    text: 'Circled three kinds of potato and one squash I will never have room for.' },
  { ago: 2, title: 'Frost walk', time: '07:55', place: 'The dyke', weather: '-1°', with: ['Mira Jacobs'], pictures: ['frost'],
    text: 'Mira wanted to see the geese. We saw two, and a heron that did not care about us.' },
  { ago: 3, title: 'Garlic check', time: '15:20', place: 'Kouter allotments', with: [], pictures: [],
    text: 'Every clove is up. Covered the bed with straw before the cold.' },
  { ago: 5, title: 'Dusk walk along the dyke', time: '16:45', place: 'The dyke', with: [], pictures: ['dusk'],
    text: 'Cold hands, the best light of the week.' },
  { ago: 6, title: 'Market list', time: '10:30', place: 'Ghent centre', with: [], pictures: [],
    text: 'Leeks, a bag of onions, string for the beans next year.' },
  { ago: 9, title: 'Roof for the shed', time: '11:20', place: 'Kouter allotments', with: ['Anna Peeters', 'Ruben Claes'], pictures: ['shed'],
    text: 'Anna knows a man with spare tiles. Ruben measured twice and still got it wrong once.' },
  { ago: 12, title: 'Bonfire at the allotments', time: '17:00', place: 'Kouter allotments', with: ['Anna Peeters'], pictures: ['garden', 'dusk'],
    text: 'Anna brought the leftover pumpkins. We burned the bean haulm and stood too close.' },
  { ago: 15, title: 'Slow coffee, long list', time: '09:15', place: 'Café on the square', with: ['Anna Peeters'], pictures: ['coffee'],
    text: 'Wrote the spring plan in Folio Docs. Anna wants potatoes where the squash was.' },
  { ago: 16, title: 'Rain day', time: '14:00', place: 'Ghent centre', with: [], pictures: [],
    text: 'Did nothing useful and enjoyed it.' },
  { ago: 19, title: 'City errands', time: '13:30', place: 'Ghent centre', with: ['Ruben Claes'], pictures: ['city'],
    text: 'Ruben needed a new bike light. We found one and three bookshops.' },
  { ago: 22, title: 'Plot in the sun', time: '12:10', place: 'Kouter allotments', with: [], pictures: ['garden'],
    text: 'Last warm day, perhaps. The chard does not know it is November.' },
]

export interface Painter {
  /** Draws a scene and gives it back as a JPEG. */
  paint(scene: Scene): Promise<Blob>
}

export const canvasPainter: Painter = {
  paint(scene) {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 900
    const context = canvas.getContext('2d')
    if (context === null) return Promise.reject(new Error('This browser cannot draw the sample pictures'))
    drawScene(context, scene, canvas.width, canvas.height)
    return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('No picture'))), 'image/jpeg', 0.85))
  },
}

const CAPTIONS: Record<Scene, string> = {
  garden: 'The beds in the sun', frost: 'Frost on the beds', city: 'Rooftops in town',
  coffee: 'Coffee on the square', shed: 'The shed', dusk: 'Dusk over the water',
}

/** Adds the sample journal. People already there by the same name are used, not added twice. */
export async function addSample(journal: Journal, painter: Painter = canvasPainter, today: Date = new Date()): Promise<void> {
  // The allotment entries go in a journal of their own, the rest in Daily, to show what journals are for.
  const allotment = journal.addJournal('Allotment').key
  const people = new Map<string, Person>()
  for (const draft of PEOPLE) {
    people.set(draft.name, journal.state.people.find(person => person.name === draft.name) ?? await journal.addPerson(draft))
  }
  // An entry names a person by their address, which they have once they are stored.
  await journal.flush()
  for (const sample of SAMPLE) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - sample.ago)
    const about = sample.with.map(name => journal.personKey(people.get(name)!.iri))
    const photos = []
    for (const [index, scene] of sample.pictures.entries()) {
      const taken = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, index * 3).toISOString()
      const photo = await journal.addPhoto(await painter.paint(scene), { caption: CAPTIONS[scene], taken, about })
      photos.push({ iri: photo.iri, caption: CAPTIONS[scene] })
    }
    await journal.createEntry({
      title: sample.title,
      day: isoDate(day),
      about,
      journal: sample.place === 'Kouter allotments' ? allotment : DAILY,
      body: { text: sample.text, time: sample.time, place: sample.place, town: 'Ghent', geo: PLACES[sample.place], photos, sample: true, ...(sample.weather ? { weather: sample.weather } : {}) },
    })
  }
}

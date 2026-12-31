// Words for the certificates' cases: usual, the least there can be, very long, two who sign, another language, a name written by hand.
const en = { signature: 'Signature', date: 'Date' }, S = (text) => ({ text, sample: true })
export const usual = { labels: en, lead: 'Presented to', title: 'Reader of the Month', who: 'Emma Lindqvist', why: 'For reading 41 books this fall', more: 'Grade 4', host: 'Maple Hill School', day: 'June 12, 2027', signs: [{ name: 'Dale Ortiz', role: 'Principal' }], thing: 'books' }
export const AWARDS = {
  usual: { content: usual },
  a4: { content: { ...usual, title: 'Certificate of Completion', who: 'Maya Okonkwo', why: 'Beginner welding, 40 hours', more: null, host: 'Harbor Trade School', signs: [{ name: 'Luis Ferrer', role: 'Instructor' }], thing: null }, size: 'a4wide' },
  least: { content: { labels: en, lead: 'Presented to', title: 'Certificate of Achievement', who: 'Bo', why: null, more: null, host: null, day: null, signs: [], thing: null } },
  byhand: { content: { labels: en, lead: 'With thanks to', title: 'Certificate of Appreciation', who: null, blank: true, why: 'For our volunteers', more: null, host: 'Riverside Food Bank', day: null, signs: [], thing: 'basket' } },
  long: { content: { labels: en, lead: 'Presented to', title: 'Outstanding Contribution to the Neighborhood', who: 'Priyanka Venkataraghavan-Sundaresan', why: 'For staying late every night of the flood, calling every patient on the list herself, finding dry blankets for forty people and a ride home for each of them before morning', more: 'Class of the evening program, room 12, forty hours from January to June 2027', host: 'Harbor Street Community Health and Care Clinic', day: 'Wednesday, September 22, 2027', signs: [{ name: 'Bartholomew Featherstonehaugh-Montgomery', role: 'Head of nursing and patient services' }, { name: 'Ana Ruiz', role: 'Director' }] }, size: 'a4wide' },
  two: { content: { ...usual, signs: [{ name: 'Dale Ortiz', role: 'Principal' }, { name: null, role: 'Teacher' }], day: null } },
  german: { content: { labels: { signature: 'Unterschrift', date: 'Datum' }, lead: 'Verliehen an', title: 'Ehrenurkunde', who: 'Jörg Weißenböck', why: 'Für 25 Jahre im Chor', more: null, host: 'Gesangverein Eintracht', day: '12. Juni 2027', signs: [], thing: 'note' }, size: 'a4wide' },
  samples: { content: { labels: en, lead: 'Presented to', title: 'Certificate of Achievement', who: S('Name'), why: S('What it is for, in a sentence'), more: null, host: S('Your name or group'), day: null, signs: [], thing: null } },
}

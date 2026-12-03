// A small infographic slate as saved, for the export tests (scripts/infographic-{export,pptx,canva}.test.mjs):
// a portrait frame, a title band, a gradient card with e2 elevation and a big stat, a three-bar
// chart, a ring drawn as a path, an artwork note with token slots, and a footer with the source.
export const ART = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c7d2fe" data-sb-token-stop="sky"/><stop offset="1" stop-color="#eef2ff"/></linearGradient></defs><rect width="120" height="80" fill="url(#sky)"/><circle cx="90" cy="22" r="10" fill="#fbbf24" data-sb-token-fill="sun"/><path d="M0 60 Q30 40 60 58 T120 52 V80 H0 Z" fill="#4f46e5" data-sb-token-fill="hill"/></svg>'

const note = (id, o) => ({ options: { id, ...o }, relationships: { associations: [] } })

export function sampleSlate() {
  const X = 1000
  const Y = 2000
  const facts = [
    { id: 'f1', text: 'Share of teams that plan on a shared canvas', value: 62, unit: '%', display: '62%', source: { kind: 'url', ref: 'https://example.org/survey-2026', title: 'Example survey 2026' }, status: 'sourced' },
    { id: 'f2', text: 'Planning meetings per month before', value: 9, display: '9', source: { kind: 'document', ref: 'Ops review.pdf', title: 'Ops review' }, status: 'sourced' },
    { id: 'f3', text: 'Planning meetings per month after', value: 4, display: '4', source: { kind: 'document', ref: 'Ops review.pdf', title: 'Ops review' }, status: 'sourced' },
    { id: 'f4', text: 'Hours saved per person each month', value: 6, display: '6 h', source: { kind: 'none' }, status: 'unsourced' },
  ]
  const record = {
    v: 1,
    content: { v: 1, title: 'Plans that stay current', subtitle: 'What changed when the team moved planning onto one canvas', keyMessage: 'Fewer meetings, one living plan.', facts, sections: [] },
    styleId: 'editorial', layout: 'stack', seed: 7,
    frame: { preset: 'portrait', box: { x: X, y: Y, width: 1080, height: 1350 }, noteId: 'frame' },
    sections: {},
  }
  const nodes = [
    note('frame', { xPos: X, yPos: Y, width: 1080, height: 1350, text: '', backgroundColor: '#fbfaf7', borderWidth: 0, shape: 'rectangle', sbRole: 'frame' }),
    note('title', { xPos: X + 72, yPos: Y + 64, width: 936, height: 120, text: 'Plans that stay current', fontFamily: 'Manrope', fontSize: 64, fontWeight: 800, letterSpacing: -0.02, lineHeight: 1.05, fontColor: '#0f172a', textXAlign: 'left', textYAlign: 'top', backgroundColor: 'transparent', borderWidth: 0, sbRole: 'title', sbPart: { section: 'title', slot: 'title' } }),
    note('kicker', { xPos: X + 72, yPos: Y + 40, width: 600, height: 28, text: 'Team planning, 2026', fontFamily: 'Inter', fontSize: 16, fontWeight: 700, letterSpacing: 0.12, textTransform: 'uppercase', fontColor: '#4f46e5', textXAlign: 'left', backgroundColor: 'transparent', borderWidth: 0, sbRole: 'kicker', sbPart: { section: 'title', slot: 'kicker' } }),
    note('card1', { xPos: X + 72, yPos: Y + 230, width: 440, height: 300, text: '', shape: 'roundedrectangle', backgroundColor: '#4f46e5', fillGradient: { type: 'linear', angle: 135, stops: [{ offset: 0, color: '#6366f1' }, { offset: 1, color: '#312e81' }] }, elevation: 'e2', borderWidth: 0, sbRole: 'card', sbPart: { section: 's1', slot: 'card' } }),
    note('stat1', { xPos: X + 100, yPos: Y + 260, width: 380, height: 150, text: '62%', fontFamily: 'Manrope', fontSize: 120, fontWeight: 800, numeric: 'tabular', fontColor: '#ffffff', textXAlign: 'left', backgroundColor: 'transparent', borderWidth: 0, sbRole: 'stat', sbPart: { section: 's1', slot: 'value', index: 0 } }),
    note('label1', { xPos: X + 100, yPos: Y + 420, width: 380, height: 80, text: 'of teams plan on a shared canvas', fontFamily: 'Inter', fontSize: 22, fontColor: '#e0e7ff', textXAlign: 'left', textYAlign: 'top', backgroundColor: 'transparent', borderWidth: 0, sbRole: 'label', sbPart: { section: 's1', slot: 'label', index: 0 } }),
    note('ring', { xPos: X + 600, yPos: Y + 240, width: 280, height: 280, text: '', vectorPath: 'M 140 0 A 140 140 0 1 1 6.9 183.3 L 49.5 169.4 A 95 95 0 1 0 140 45 Z', backgroundColor: '#f59e0b', borderWidth: 0, sbRole: 'chart-mark', sbPart: { section: 's2', slot: 'ring' } }),
    note('ringtrack', { xPos: X + 600, yPos: Y + 240, width: 280, height: 280, text: '62%', shape: 'ellipse', backgroundColor: 'transparent', borderColor: '#e5e7eb', borderWidth: 2, fontFamily: 'Manrope', fontSize: 48, fontWeight: 700, fontColor: '#0f172a', sbRole: 'stat', sbPart: { section: 's2', slot: 'center' } }),
    note('bar1', { xPos: X + 72, yPos: Y + 640, width: 600, height: 56, text: 'Before: 9 meetings', fontFamily: 'Inter', fontSize: 20, fontWeight: 600, fontColor: '#ffffff', textXAlign: 'left', shape: 'roundedrectangle', backgroundColor: '#94a3b8', borderWidth: 0, sbRole: 'chart-mark', sbPart: { section: 's3', slot: 'bar', index: 0 } }),
    note('bar2', { xPos: X + 72, yPos: Y + 716, width: 267, height: 56, text: 'After: 4', fontFamily: 'Inter', fontSize: 20, fontWeight: 600, fontColor: '#ffffff', textXAlign: 'left', shape: 'roundedrectangle', backgroundColor: '#4f46e5', borderWidth: 0, elevation: 'e1', sbRole: 'chart-mark', sbPart: { section: 's3', slot: 'bar', index: 1 } }),
    note('star', { xPos: X + 760, yPos: Y + 630, width: 120, height: 120, text: '', shape: 'star', backgroundColor: '#f59e0b', borderWidth: 0, glow: { color: '#fbbf24', radius: 16, opacity: 0.6 }, sbRole: 'badge' }),
    note('art', { xPos: X + 72, yPos: Y + 820, width: 936, height: 360, text: '', svgContent: ART, artwork: { fit: 'meet', align: 'xMidYMid', tokens: { sky: '#bae6fd', sun: '#f97316', hill: '#0f766e' }, viewBox: [0, 0, 120, 80] }, backgroundColor: 'transparent', borderWidth: 0, sbRole: 'art', sbPart: { section: 'hero', slot: 'art' } }),
    note('footer', { xPos: X + 72, yPos: Y + 1230, width: 936, height: 60, text: 'Sources: Example survey 2026; Ops review.\nMade in Slatebox.', fontFamily: 'Inter', fontSize: 14, fontStyle: 'italic', lineHeight: 1.4, fontColor: '#475569', textXAlign: 'left', textYAlign: 'top', backgroundColor: 'transparent', borderWidth: 0, sbRole: 'source', sbPart: { section: 'footer', slot: 'sources' } }),
    note('outside', { xPos: X - 600, yPos: Y, width: 200, height: 100, text: 'Not in the frame', backgroundColor: '#ff0000' }),
  ]
  return {
    shareId: 'ig-sample',
    options: { id: 'ig-sample', name: 'Plans that stay current', infographic: record, containerStyle: { backgroundColor: '#f1f5f9', backgroundGradientStops: [{ offset: 0, color: '#f8fafc' }, { offset: 1, color: '#e2e8f0' }], backgroundGradientAngle: 180, backgroundGlows: [{ x: X + 900, y: Y + 200, radius: 300, color: '#a5b4fc', opacity: 0.5 }], backgroundGrain: { opacity: 0.06 } } },
    nodes,
  }
}

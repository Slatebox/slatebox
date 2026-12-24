// The fonts a slate's words can be set in, for an agent: found by feeling, by what they are for, or by the languages
// they write, each with what goes with it. The person's picker (ui/components/design/fonts) uses the same list and
// the same search. A font is put on a note by its name: style.fontFamily in slates.applyOperations. Changes nothing.
import { defineAction } from './registry.mjs'
import { FEELINGS, findFonts, goesWith } from '../../imports/api/common/design/fonts/find.mjs'

export const FONTS_OFF = 'The font list is part of the design studio, which is not turned on on this server. The fonts a note can use are in describe({ include: ["instance"] }).'
const SCRIPTS = ['Cyrillic', 'Greek', 'Vietnamese', 'Hebrew', 'Devanagari']

export const fontsList = defineAction({
  id: 'fonts.list',
  title: 'Find a font',
  description:
    'The fonts a note\'s words can be set in, best match first: found by a few plain words (q: "a wedding card", "tall poster", "handwriting"), by feeling, or by script. Each has what it is for, its weights, the scripts it writes beyond Latin, and goesWith: tried pairs, saying which is the heading and which the text, and why. Use at most two families on a design. Set one with slates.applyOperations: style or changes { fontFamily: name }. All are open-licensed and served by this Slatebox.',
  // Its own typed tool waits while the directories review the tool lists; exec, describe, REST and the clients have it.
  heldTool: true,
  tool: { name: 'list_fonts', title: 'Find a font', description: 'Find a font for a slate\'s words by how it feels, what it is for or the script it writes, with the fonts that go with it.' },
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/fonts', operationId: 'listFonts' } },
  input: {
    type: 'object',
    properties: {
      q: { type: 'string', maxLength: 200, description: 'A few words: what it is for or how it should feel, or a name.' },
      feeling: { type: 'string', enum: FEELINGS.map((f) => f.id) },
      script: { type: 'string', enum: SCRIPTS, description: 'Only fonts that write this script too.' },
      limit: { type: 'integer', minimum: 1, maximum: 200, description: '12 when q is given, else all of them.' },
    },
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      fonts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'The value fontFamily takes.' },
            feeling: { type: 'string', enum: FEELINGS.map((f) => f.id) },
            use: { type: 'string', description: 'What it is good for.' },
            weights: { type: 'array', items: { type: 'integer' } },
            italic: { type: 'boolean' },
            scripts: { type: 'array', items: { type: 'string' }, description: 'What it writes beyond Latin.' },
            goesWith: {
              type: 'array',
              items: {
                type: 'object',
                properties: { name: { type: 'string' }, as: { type: 'string', enum: ['heading', 'text'], description: 'What the other font is for beside this one.' }, why: { type: 'string' }, good: { type: 'string', description: 'What the pair suits.' } },
                required: ['name', 'as', 'why', 'good'],
              },
            },
          },
          required: ['name', 'feeling', 'use', 'weights', 'italic', 'scripts', 'goesWith'],
        },
      },
      total: { type: 'integer', description: 'How many match.' },
      feelings: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, hint: { type: 'string' } }, required: ['id', 'name', 'hint'] } },
    },
    required: ['fonts', 'total', 'feelings'],
  },
  async handler(_principal, { q = '', feeling, script, limit }) {
    const found = findFonts(q, { feeling, script })
    return {
      fonts: found.slice(0, limit ?? (q.trim() ? 12 : found.length)).map((f) => ({ name: f.name, feeling: f.feel, use: f.use, weights: f.weights, italic: f.italic, scripts: f.scripts, goesWith: goesWith(f.name) })),
      total: found.length,
      feelings: FEELINGS.map(({ id, name, hint }) => ({ id, name, hint })),
    }
  },
})

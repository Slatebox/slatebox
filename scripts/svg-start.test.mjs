import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startsAsSvg } from '../web/app/server/common/svg-start.mjs'
import { drawioFromSvg } from '../web/app/server/diagram-import/readers/drawio.mjs'

const is = (text) => startsAsSvg(Buffer.from(text))
const source = (file) => readFileSync(new URL('../web/app/server/' + file, import.meta.url), 'utf8')
const parts = ['<?xml version="1.0"?>', '<!-- a -->', '<!---->', '<!DOCTYPE svg>', '<!doctype html>', '<svg', '<svg>', '<svg ', '>', ' ', '\n', 'x', '<!--']

test('uploads, diagram imports and photos in exports use this one check', () => {
  for (const file of ['common/upload-kinds.mjs', 'diagram-import/pictures.mjs', 'infographics/photos.mjs']) {
    assert.match(source(file), /startsAsSvg\(/)
    assert.doesNotMatch(source(file), /\(<!--/)
  }
  assert.match(source('diagram-import/readers/drawio.mjs'), /tag\.lastIndex = /)
})

test('an SVG is known by its start', () => {
  for (const text of [
    '<svg xmlns="http://www.w3.org/2000/svg">', '<svg>', '  \n<SVG\n width="4">', '\ufeff<svg >',
    '<?xml version="1.0" encoding="UTF-8"?>\n<svg >', '<!-- a -->\n<!-- b --><svg >', '<!----><svg>',
    '<?xml version="1.0"?><!-- Generator: a tool -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg version="1.1">',
  ]) assert.equal(is(text), true, text)
})

test('anything else is not', () => {
  for (const text of ['', '<', '<svg', '<svgx>', 'plain', '<html><svg>', '<!-- open <svg>', '<?xml <svg', '<!DOCTYPE html><svg>', '<!-- a --> words <svg>', '<!DOCTYPE svg'])
    assert.equal(is(text), false, text)
})

test('it follows XML for short files of every shape', () => {
  // A comment ends at its first -->, as in XML.
  const grammar = (text) => /^\s*(<\?xml[^>]*>\s*)?(<!--(?:(?!-->)[\s\S])*-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(text)
  let checked = 0
  const walk = (text, left) => {
    checked++
    assert.equal(is(text), grammar(text), JSON.stringify(text))
    if (left) for (const part of parts) walk(text + part, left - 1)
  }
  walk('', 4)
  assert.ok(checked > 30000)
})

test('any 4 KB is read in about the same time', () => {
  for (const part of parts) {
    const file = Buffer.from(part.repeat(Math.ceil(5000 / part.length)))
    const started = performance.now()
    startsAsSvg(file)
    assert.ok(performance.now() - started < 250, JSON.stringify(part))
  }
})

test('a draw.io picture gives the diagram its first <svg> tag carries', () => {
  const diagram = '&lt;mxfile&gt;&lt;diagram name=&quot;Page&quot;&gt;&lt;mxGraphModel&gt;&lt;root&gt;&lt;mxCell id=&quot;0&quot;/&gt;&lt;mxCell id=&quot;1&quot; parent=&quot;0&quot;/&gt;&lt;mxCell id=&quot;2&quot; value=&quot;Hello&quot; vertex=&quot;1&quot; parent=&quot;1&quot;&gt;&lt;mxGeometry x=&quot;0&quot; y=&quot;0&quot; width=&quot;80&quot; height=&quot;40&quot; as=&quot;geometry&quot;/&gt;&lt;/mxCell&gt;&lt;/root&gt;&lt;/mxGraphModel&gt;&lt;/diagram&gt;&lt;/mxfile&gt;'
  const read = drawioFromSvg(`<?xml version="1.0"?>\n<!DOCTYPE svg>\n<svg xmlns="http://www.w3.org/2000/svg" width="80"\n content="${diagram}"><g/></svg>`)
  assert.equal(read.notes.length, 1)
  assert.throws(() => drawioFromSvg('<svg width="4"><g/></svg>'), /holds no draw\.io diagram/)
  assert.throws(() => drawioFromSvg('no picture'), /holds no draw\.io diagram/)
})

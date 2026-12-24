"""The app's font library: every family people can pick, as files the app serves itself.

  uv run --with fonttools==4.69.1 --with brotli==1.2.1 --with uharfbuzz==0.57.0 python scripts/design-fonts/build.py

Reads families.json (which families, how they feel, what they pair with; "page": true for a family fonts.css serves from
a file made here) and takes each family from the Google Fonts
repository at the commit written there. Writes, for the families that public/fonts/fonts.css does not already serve:

  web/app/public/fonts/lib/<family>.css          its @font-face rules, asked for only when a slate uses the family
  web/app/public/fonts/lib/<family>/*.woff2      its files
  web/app/public/fonts/lib/<family>/OFL.txt      its license (LICENSE.txt for the Apache ones)
  web/app/public/fonts/lib/names.json            every family's name in its own letters, as outlines: the picker's one file
  web/app/public/fonts/lib/SOURCES.json          where each file came from, its SHA-256, copyright and license
  web/app/imports/api/common/design/fonts/catalog.mjs   the list the app reads

A family whose license reserves its name is served whole: the font as its makers released it, only compressed. The Open
Font License does not let a cut-down copy keep a reserved name. Every other family is split by script (Latin, more
Latin, Cyrillic, Greek, Hebrew, Devanagari), so a page asks only for the letters it draws, and its extra axes are set
to one place: optical size changes a word's width with the zoom, and words must not move.
"""
import concurrent.futures as cf, hashlib, io, json, os, re, shutil, sys, tempfile, urllib.request
from fontTools import subset
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
import uharfbuzz as hb

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..', 'web', 'app')
FONTS = os.path.join(APP, 'public', 'fonts')
LIB = os.path.join(FONTS, 'lib')
CATALOG = os.path.join(APP, 'imports', 'api', 'common', 'design', 'fonts', 'catalog.mjs')
CACHE = os.environ.get('FONT_CACHE') or os.path.join(tempfile.gettempdir(), 'slatebox-font-sources')
DATA = json.load(open(os.path.join(HERE, 'families.json')))
STATIC_WEIGHTS = {'Thin': 100, 'ExtraLight': 200, 'Light': 300, 'Regular': 400, 'Medium': 500, 'SemiBold': 600, 'Bold': 700, 'ExtraBold': 800, 'Black': 900}


def spans(text):
    out = []
    for part in text.replace('U+', '').split(','):
        a, _, b = part.strip().partition('-')
        out.append((int(a, 16), int(b or a, 16)))
    return out


# The Latin range is fonts.css's own. A letter is asked for from the first of these that lists it.
RANGES = {
    'latin': 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
    'latin-more': 'U+0100-0130,U+0132-0151,U+0154-02BA,U+02BD-02C5,U+02C7-02D9,U+02DB,U+02DD-036F,U+1D00-1DBF,U+1E00-1EFF,U+20A0-20AB,U+20AD-20B3,U+20B5-20C0,U+2100-2115,U+2117-2121,U+2123-2190,U+2192,U+2194-2211,U+2213-2214,U+2216-25CB,U+25CD-27BF,U+2C60-2C7F,U+A720-A7FF,U+FB00-FB06',
    'cyrillic': 'U+0400-052F,U+1C80-1C8A,U+20B4,U+2116,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F',
    'greek': 'U+0370-03FF,U+1F00-1FFF',
    'hebrew': 'U+0590-05FF,U+20AA,U+FB1D-FB4F',
    'devanagari': 'U+0900-097F,U+1CD0-1CF9,U+20B9,U+20F0,U+25CC,U+A830-A839,U+A8E0-A8FF',
}
LANGUAGE = {'cyrillic': 'Cyrillic', 'greek': 'Greek', 'hebrew': 'Hebrew', 'devanagari': 'Devanagari'}
# A script counts when the font has these: the letters its languages need, not a stray symbol.
NEEDS = {
    'latin': 'AZaz09', 'latin-more': 'ĄČĘŁŃŐŘŚŞŠŻŽąčęłńőřśşšżž', 'cyrillic': 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя',
    'greek': 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρστυφχψωάέήίόύώ', 'hebrew': 'אבגדהוזחטיכלמנסעפצקרשת', 'devanagari': 'अआइईउऊएऐओऔकखगघचछजझटठडढणतथदधनपफबभमयरलवशषसह',
}
VIETNAMESE = 'ẠẢẤẦẨẪẬẮẰẲẴẶẸẺẼẾỀỂỄỆỈỊỌỎỐỒỔỖỘỚỜỞỠỢỤỦỨỪỬỮỰỲỴỶỸĂÂĐÊÔƠƯ'


def slug(name):
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')


def fetch(url):
    os.makedirs(CACHE, exist_ok=True)
    kept = os.path.join(CACHE, hashlib.sha256(url.encode()).hexdigest())
    if os.path.exists(kept):
        return open(kept, 'rb').read()
    for attempt in range(4):
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'font-build'}), timeout=60).read()
            break
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            if attempt == 3:
                raise
        except OSError:
            if attempt == 3:
                raise
    with open(kept + '.part', 'wb') as out:
        out.write(data)
    os.replace(kept + '.part', kept)
    return data


def reserved_names(*texts):
    """The Reserved Font Names a license or a font's own copyright line names."""
    found = set()
    for text in texts:
        for rest in re.findall(r'[Rr]eserved [Ff]ont [Nn]ames?:?\s*,?\s*([^\n]{0,90})', text or ''):
            rest = re.split(r'(?i)all rights|https?:|this font', rest)[0]
            quoted = re.findall(r'["“”\'‘’]([^"“”\'‘’]{3,40})["“”\'‘’]', rest)
            found.update(quoted or [word.strip(' .,;)(') for word in re.split(r'\band\b|,', rest)])
    # (the license's own sentences about reserved names are not names)
    return sorted({word.strip(' .,\r\n') for word in found if len(word.strip(' .,\r\n')) > 2 and not re.search(r'["()]|unless|refers', word)})


def source_of(family):
    ref = family.get('ref') or DATA['source']['commit']
    folder = re.sub(r'[^a-z0-9]', '', family['name'].lower())
    for kind, text in (('ofl', 'OFL.txt'), ('apache', 'LICENSE.txt')):
        base = f"https://raw.githubusercontent.com/google/fonts/{ref}/{kind}/{folder}/"
        license_text = fetch(base + text)
        if license_text is None:
            continue
        meta = fetch(base + 'METADATA.pb')
        files = re.findall(r'filename: "([^"]+)"', meta.decode()) if meta else ['FredokaOne-Regular.ttf']
        designer = re.search(r'^designer: "([^"]+)"', meta.decode(), re.M).group(1) if meta else 'Milena Brandao'
        return dict(base=base, kind=kind, text=text, license=license_text.decode('utf-8', 'replace').replace('\r\n', '\n'), files=files, designer=designer)
    raise SystemExit(f"{family['name']} is not in the Google Fonts repository at {ref}")


def wanted(family, files):
    """[(file, italic, weight or None when it is variable)]"""
    out = []
    for name in files:
        italic = 'Italic' in name.split('-')[-1] if '[' not in name else '-Italic[' in name
        if '[' in name:
            if not italic or family.get('italics') != []:
                out.append((name, italic, None))
            continue
        # the word after the last dash (PT_Sans-Narrow-Web-Bold); GravitasOne has none
        _, dash, word = name.rsplit('.', 1)[0].rpartition('-')
        word = word if dash else ''
        weight = STATIC_WEIGHTS[word.replace('Italic', '') or 'Regular']
        if len(files) == 1 or weight in (family.get('italics', [400, 700]) if italic else family.get('weights', [400, 700])):
            out.append((name, italic, weight))
    return sorted(out, key=lambda item: (item[1], item[2] or 0))


def woff2(font):
    out = io.BytesIO()
    font.flavor = 'woff2'
    font.save(out)
    return out.getvalue()


def cut(font, name):
    """The part of the font that draws one script, as woff2; None when the font does not write it."""
    cmap = font.getBestCmap()
    if not all(ord(ch) in cmap for ch in NEEDS[name]) and not (name == 'latin'):
        if name != 'latin-more' or sum(ord(ch) in cmap for ch in NEEDS[name]) < 8:
            return None
    codes = [code for a, b in spans(RANGES[name]) for code in range(a, b + 1) if code in cmap]
    copy = io.BytesIO()
    font.save(copy)
    copy.seek(0)
    part = TTFont(copy)
    options = subset.Options(hinting=False, notdef_outline=True, name_IDs=[0, 1, 2, 3, 4, 5, 6, 13, 14], legacy_kern=False)
    options.layout_features += ['tnum', 'lnum']
    options.drop_tables += ['DSIG', 'MVAR'] if 'fvar' not in part else ['DSIG']
    worker = subset.Subsetter(options)
    # combining marks travel with the letters they sit on
    worker.populate(unicodes=codes + ([code for code in range(0x300, 0x370) if code in cmap] if name != 'latin' else []))
    worker.subset(part)
    return woff2(part)


class Outline(BasePen):
    """An outline as a short SVG path: whole numbers, each step from the last, 200 to the em."""

    def __init__(self, glyphs, scale, dx):
        super().__init__(glyphs)
        self.scale, self.dx, self.out, self.at = scale, dx, [], (0, 0)

    def _pt(self, p):
        return round((p[0] + self.dx) * self.scale), round(-p[1] * self.scale)

    def _step(self, letter, *points):
        at, words = self.at, []
        for p in points:
            x, y = self._pt(p)
            words += [x - at[0], y - at[1]]
        self.at = self._pt(points[-1])
        text = ''.join((str(n) if i == 0 or n < 0 else f' {n}') for i, n in enumerate(words))
        self.out.append(letter + text)

    def _moveTo(self, p):
        self._step('m', p)
        self.start = self.at

    def _lineTo(self, p):
        if self._pt(p) != self.at:
            self._step('l', p)

    def _curveToOne(self, a, b, c):
        self._step('c', a, b, c)

    def _qCurveToOne(self, a, b):
        if self._pt(b) != self.at or self._pt(a) != self.at:
            self._step('q', a, b)

    def _closePath(self):
        self.out.append('z')
        self.at = self.start

    _endPath = _closePath


def drawn_name(name, raw, weight, pins):
    """The family's name set in the family: [width, path], every family about as tall as the next."""
    font = TTFont(io.BytesIO(raw))
    if 'fvar' in font:
        place = {axis.axisTag: pins.get(axis.axisTag, axis.defaultValue) for axis in font['fvar'].axes}
        if 'wght' in place:
            axis = next(a for a in font['fvar'].axes if a.axisTag == 'wght')
            place['wght'] = max(axis.minValue, min(axis.maxValue, weight or 400))
        font = instancer.instantiateVariableFont(font, place)
    data = io.BytesIO()
    font.save(data)
    face = hb.Face(data.getvalue())
    shaper = hb.Font(face)
    buffer = hb.Buffer()
    buffer.add_str(name)
    buffer.guess_segment_properties()
    hb.shape(shaper, buffer, {})
    glyphs, order, em = font.getGlyphSet(), font.getGlyphOrder(), font['head'].unitsPerEm

    def tall(ch):
        from fontTools.pens.boundsPen import BoundsPen
        pen = BoundsPen(glyphs)
        glyphs[font.getBestCmap()[ord(ch)]].draw(pen)
        return pen.bounds[3] / em

    size = 0.62 / ((tall('H') + 1.35 * tall('x')) / 2)
    size = max(0.6, min(1.5, size))
    scale, x, out, at = 200 * size / em, 0, [], (0, 0)
    for info, place in zip(buffer.glyph_infos, buffer.glyph_positions):
        pen = Outline(glyphs, scale, x + place.x_offset)
        pen.at = at
        glyphs[order[info.codepoint]].draw(pen)
        out += pen.out
        at = pen.at
        x += place.x_advance
    return [round(x * scale), ''.join(out)]


def css_rule(name, italic, weight, url, ranges):
    return ('@font-face{' + f"font-family:'{name}';font-style:{'italic' if italic else 'normal'};font-weight:{weight};font-display:block;"
            + f'src:url({url}) format("woff2")' + (f';unicode-range:{ranges}' if ranges else '') + '}')


def build(family):
    name, key = family['name'], slug(family['name'])
    row = dict(name=name, slug=key, feel=family['feel'], words=family['words'], use=family['use'], set=family['set'], designer='', weights=[], italic=False, scripts=[])
    if family['set'] == 'system':
        row.update(weights=[400, 700], italic=True, scripts=['Cyrillic', 'Greek', 'Vietnamese'])
        return row, None, None, {}
    source = source_of(family)
    files, pins = wanted(family, source['files']), family.get('pins', {})
    raws = {file: fetch(source['base'] + urllib.request.quote(file)) for file, _, _ in files}
    first = TTFont(io.BytesIO(raws[files[0][0]]))
    copyright_line = str(first['name'].getDebugName(0) or '').strip()
    reserved = reserved_names(source['license'].split('This Font Software is licensed')[0], copyright_line, str(first['name'].getDebugName(13) or ''))
    whole = any(word.lower() in name.lower() for word in reserved)
    cmap = first.getBestCmap()
    row['designer'] = source['designer']
    row['scripts'] = [LANGUAGE[s] for s in LANGUAGE if all(ord(ch) in cmap for ch in NEEDS[s])] + (['Vietnamese'] if all(ord(ch) in cmap for ch in VIETNAMESE) else [])
    row['italic'] = any(italic for _, italic, _ in files)
    weights = set()
    out, rules = {}, []
    for file, italic, weight in files:
        font = TTFont(io.BytesIO(raws[file]), recalcTimestamp=False)
        axes = {axis.axisTag: axis for axis in font['fvar'].axes} if 'fvar' in font else {}
        span = str(weight or 400)
        if 'wght' in axes:
            low, high = max(100, round(axes['wght'].minValue)), min(900, round(axes['wght'].maxValue))
            span = f'{low} {high}'
            weights.update(range(-(-low // 100) * 100, high + 1, 100))
        else:
            weights.add(weight or 400)
        stem = ('italic' if italic else 'roman') + ('' if weight in (None, 400) else f'-{weight}')
        if whole:
            out[f'{stem}.woff2'] = woff2(font)
            rules.append(css_rule(name, italic, span, f'{key}/{stem}.woff2', None))
            continue
        extra = {tag: pins.get(tag, axis.defaultValue) for tag, axis in axes.items() if tag != 'wght'}
        if extra:
            font = instancer.instantiateVariableFont(font, extra)
        for script in RANGES:
            data = cut(font, script)
            if data:
                out[f'{stem}-{script}.woff2'] = data
                rules.append(css_rule(name, italic, span, f'{key}/{stem}-{script}.woff2', RANGES[script]))
    row['weights'] = sorted(weights)
    record = dict(family=name, designer=source['designer'], license='SIL Open Font License 1.1' if source['kind'] == 'ofl' else 'Apache License 2.0',
                  copyright=copyright_line, reservedNames=reserved, served='whole' if whole else 'split by script',
                  from_=[dict(url=source['base'] + urllib.request.quote(f), sha256=hashlib.sha256(raws[f]).hexdigest()) for f, _, _ in files])
    drawn = drawn_name(name, raws[files[0][0]] if files[0][2] is None else raws[next(f for f, i, w in files if not i and w == min((w for _, i, w in files if not i), key=lambda w: abs(w - family.get('show', 400))))], family.get('show', 400), pins)
    if family['set'] == 'eager' and not family.get('page'):
        return row, None, drawn, {}
    files_out = {**{f'{key}/{f}': d for f, d in out.items()}, f"{key}/{source['text']}": source['license'].encode()}
    if family['set'] != 'eager':
        files_out[f'{key}.css'] = ('\n'.join(rules) + '\n').encode()
    return row, record, drawn, files_out


def served_by_the_page(row):
    """An eager family can do what the faces in fonts.css can, no more: its weights, italics and scripts are read there."""
    cmap, weights, italic = set(), set(), False
    for rule in re.findall(r'@font-face\s*{[^}]*}', open(os.path.join(FONTS, 'fonts.css')).read()):
        if f"'{row['name']}'" not in rule:
            continue
        low, _, high = re.search(r'font-weight:\s*([\d ]+)', rule).group(1).strip().partition(' ')
        weights.update(range(int(low), int(high or low) + 1, 100))
        italic = italic or 'font-style: italic' in rule
        cmap.update(TTFont(os.path.join(FONTS, re.search(r"url\('([^']+)'", rule).group(1))).getBestCmap())
    holds = lambda letters: all(ord(ch) in cmap for ch in letters)
    row.update(weights=sorted(weights), italic=italic, scripts=[LANGUAGE[s] for s in LANGUAGE if holds(NEEDS[s])] + (['Vietnamese'] if holds(VIETNAMESE) else []))


def main():
    with cf.ProcessPoolExecutor(max_workers=int(os.environ.get('FONT_JOBS', '4'))) as pool:
        made, failed = [], []
        for family, job in [(family, pool.submit(build, family)) for family in DATA['families']]:
            try:
                made.append(job.result())
            except Exception as error:
                failed.append(f"{family['name']}: {error!r}")
        if failed:
            sys.exit('\n'.join(failed))
    if os.path.isdir(LIB):
        shutil.rmtree(LIB)
    names, sources = {}, []
    for (row, record, drawn, files), family in zip(made, DATA['families']):
        # the page's own faces ("page": true) sit where fonts.css names them
        for path, data in files.items():
            target = os.path.join(FONTS if row['set'] == 'eager' else LIB, path)
            os.makedirs(os.path.dirname(target), exist_ok=True)
            with open(target, 'wb') as out:
                out.write(data)
        if drawn:
            names[row['slug']] = drawn
        if record and files:
            record['from'] = record.pop('from_')
            record['files'] = {path: hashlib.sha256(data).hexdigest() for path, data in sorted(files.items()) if path.endswith('.woff2')}
            sources.append(record)
        print(row['name'], record and record['served'], sum(len(d) for p, d in files.items() if p.endswith('.woff2')), ' '.join(row['scripts']), flush=True)
    with open(os.path.join(LIB, 'names.json'), 'w') as out:
        json.dump(dict(v=1, box=[-170, 230], names=names), out, separators=(',', ':'))
    with open(os.path.join(LIB, 'SOURCES.json'), 'w') as out:
        json.dump(sources, out, indent=1, ensure_ascii=False)
        out.write('\n')
    rows = [row for row, _, _, _ in made]
    for row in rows:
        if row['set'] == 'eager':
            served_by_the_page(row)
    line = lambda value: json.dumps(value, ensure_ascii=False)
    os.makedirs(os.path.dirname(CATALOG), exist_ok=True)
    with open(CATALOG, 'w') as out:
        out.write('// Made by scripts/design-fonts/build.py from scripts/design-fonts/families.json: change that file, then build again.\n'
                  '// set: system (on every computer), eager (public/fonts/fonts.css serves it), offered (always offered), design (offered\n'
                  '// where the design studio is on). Files, licenses and sources: public/fonts/lib.\n')
        out.write('export const FEELINGS = Object.freeze([\n' + ''.join(f'  {line(f)},\n' for f in DATA['feelings']) + '])\n\n')
        out.write('export const FAMILIES = Object.freeze([\n' + ''.join(f'  {line(r)},\n' for r in rows) + '])\n\n')
        out.write('export const PAIRS = Object.freeze([\n' + ''.join(f'  {line(p)},\n' for p in DATA['pairs']) + '])\n')


if __name__ == '__main__':
    main()

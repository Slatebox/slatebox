"""The app's own fonts as system fonts, for the pictures the server draws (librsvg reads fonts through fontconfig, and
it reads TrueType, not woff2). Both image builds run it, so an image downloads no font and a slate's picture is in the
same letters as the page:

  python3 system-fonts.py web/app/public/fonts /usr/share/fonts/slatebox [LICENSES.md]

Reads fonts.css and lib/*.css: every file they name is written out uncompressed. LICENSES.md, when asked for, lists each
family's copyright and license from the files beside them. Needs fontTools and brotli (py3-fonttools py3-brotli, or
python3-fonttools python3-brotli).
"""
import concurrent.futures as cf, glob, json, os, re, sys
from fontTools.ttLib import TTFont


def faces(css):
    """(family, italic, file) of every @font-face in a stylesheet."""
    text = open(css, encoding='utf-8').read()
    for rule in re.findall(r'@font-face\s*{[^}]*}', text):
        family = re.search(r"font-family:\s*['\"]?([^;'\"]+)", rule).group(1).strip()
        file = re.search(r"url\(['\"]?([^)'\"]+)", rule).group(1)
        yield family, bool(re.search(r'font-style:\s*italic', rule)), os.path.normpath(os.path.join(os.path.dirname(css), file))


def write(family, italic, file, out):
    font = TTFont(file, recalcTimestamp=False)
    font.flavor = None
    names = font['name']
    # fontconfig finds a family by the name in the file: a file named otherwise says the page's name too
    if family not in {str(names.getDebugName(i)) for i in (1, 16)}:
        for record in [r for r in names.names if r.nameID in (16, 17, 21, 22)]:
            names.names.remove(record)
        names.setName(family, 1, 3, 1, 0x409)
        names.setName('Italic' if italic else 'Regular', 2, 3, 1, 0x409)
    target = os.path.join(out, f"{os.path.basename(os.path.dirname(file))}-{os.path.splitext(os.path.basename(file))[0]}.ttf")
    font.save(target)
    return os.path.getsize(target)


def license_row(folder, family):
    for name, title in (('OFL.txt', 'SIL Open Font License 1.1'), ('LICENSE.txt', 'Apache License 2.0')):
        path = os.path.join(folder, name)
        if os.path.exists(path):
            text = open(path, encoding='utf-8-sig').read()
            # a notice has a year; the license's own words about copyright do not (the Apache text names nobody: SOURCES.json does)
            line = next((l.strip() for l in text.splitlines() if re.match(r'\s*(Copyright|\(c\)|©).{0,30}[12]\d{3}', l, re.I)), None)
            return family, line, title, name
    raise SystemExit(f'{family}: no license file in {folder}')


def main(fonts, out, licenses=None):
    os.makedirs(out, exist_ok=True)
    found = {}
    for css in [os.path.join(fonts, 'fonts.css'), *sorted(glob.glob(os.path.join(fonts, 'lib', '*.css')))]:
        for family, italic, file in faces(css):
            found.setdefault(file, (family, italic))
    with cf.ProcessPoolExecutor() as pool:
        size = sum(pool.map(write, *zip(*[(family, italic, file, out) for file, (family, italic) in found.items()])))
    folders = {family: os.path.dirname(file) for file, (family, _) in found.items()}
    if licenses:
        sources = {}
        path = os.path.join(fonts, 'lib', 'SOURCES.json')
        if os.path.exists(path):
            sources = {s['family']: s for s in json.load(open(path, encoding='utf-8'))}
        with open(licenses, 'w', encoding='utf-8') as md:
            md.write('# Fonts\n\nServed to browsers at /fonts/ and used when the server draws a slate. Each folder there holds the license text.\n\n| Family | Copyright | License |\n| --- | --- | --- |\n')
            for family in sorted(folders):
                _, line, title, _ = license_row(folders[family], family)
                line = line or sources.get(family, {}).get('copyright')
                if not line:
                    raise SystemExit(f'{family}: no copyright line')
                if not line.lower().startswith('copyright'):
                    line = f'Copyright {line}'
                md.write(f"| {family} | {' '.join(line.replace('|', '/').split())} | {title} |\n")
    print(f'{len(folders)} families, {len(found)} files, {size / 1e6:.1f} MB')


if __name__ == '__main__':
    main(*sys.argv[1:4])

#!/usr/bin/env python3
"""Lists every text src/ passes to t() (and the keyboard definitions' labels), and reports the ones
src/i18n/en.json does not translate yet. `--write` adds them to en.json with an empty value."""
import re, glob, json, sys
keys = []
def add(k):
    if k and k not in keys: keys.append(k)
for f in sorted(glob.glob('src/**/*.ts*', recursive=True)):
    if 'mock' in f or f.endswith('i18n.ts'): continue
    src = open(f).read()
    for m in re.finditer(r"\bt\('((?:[^'\\]|\\.)*)'\)", src): add(m.group(1).replace("\\'", "'").replace('\\n', '\n'))
    # t`…` with ${…} (which may hold nested templates) → "…{0}…"
    for m in re.finditer(r"\bt`", src):
        i, out, n = m.end(), '', 0
        while i < len(src) and src[i] != '`':
            if src.startswith('${', i):
                j, d = i + 2, 1
                while j < len(src) and d:
                    if src[j] == '`':  # skip a nested template
                        j = src.index('`', j + 1)
                    d += {'{': 1, '}': -1}.get(src[j], 0); j += 1
                out += '{%d}' % n; n += 1; i = j
            else:
                out += src[i]; i += 1
        add(out.replace('\\n', '\n'))
JP = re.compile(r'[぀-ヿ一-鿿]')
for f in sorted(glob.glob('src/keyboards/*/keyboard.json')) + ['src/app.config.json']:
    d = json.load(open(f))
    def walk(x):
        if isinstance(x, str) and JP.search(x): add(x)
        elif isinstance(x, dict):
            for k, v in x.items():
                if k not in ('layout', 'defaults'): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(d)
en = json.load(open('src/i18n/en.json'))
missing = [k for k in keys if k not in en]
unused = [k for k in en if k not in keys]
print(f'{len(keys)} texts, {len(missing)} not translated, {len(unused)} unused')
if '--write' in sys.argv:
    for k in missing: en[k] = ''
    json.dump(en, open('src/i18n/en.json', 'w'), ensure_ascii=False, indent=1); open('src/i18n/en.json', 'a').write('\n')
if '--list' in sys.argv:
    for k in missing: print(json.dumps(k, ensure_ascii=False))

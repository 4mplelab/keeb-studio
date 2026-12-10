#!/usr/bin/env python3
"""One-off: wrap the Japanese UI text of src/ in t() so src/i18n/en.json can translate it.
   'テキスト' -> t('テキスト'),  `…${x}…` -> t`…${x}…`,  attr="テキスト" -> attr={t('テキスト')},  JSX text -> {t('テキスト')}."""
import re, glob, sys
JP = re.compile(r'[぀-ヿ一-鿿]')
SKIP = ('mock', 'i18n')
def wrap_line(line, tsx):
    s = line.strip()
    if s.startswith(('//', '*', '/*', 'import ')): return line
    # JSX attributes with double quotes
    line = re.sub(r'(\b[\w-]+)="([^"\n]*)"', lambda m: f"{m.group(1)}={{t('{m.group(2)}')}}" if JP.search(m.group(2)) else m.group(0), line)
    # single-quoted strings (not already in t(...))
    line = re.sub(r"(?<![\w`])'((?:[^'\\\n]|\\.)*)'", lambda m: m.group(0) if not JP.search(m.group(1)) or line[max(0, m.start()-2):m.start()] == 't(' else f"t('{m.group(1)}')", line)
    # template literals (not already tagged)
    if line.count('`') == 2:  # nested templates are left for hand editing
        line = re.sub(r"(?<![\w])`([^`\n]*)`", lambda m: f"t`{m.group(1)}`" if JP.search(m.group(1)) else m.group(0), line)
    # JSX text between > and < / {
    def jsx(m):
        text = m.group(2)
        if not JP.search(text) or 't(' in text or any(c in text for c in ('`', '$', '=>', ';', ' ? ', "'", '"', '(')): return m.group(0)
        lead = len(text) - len(text.lstrip()); trail = len(text) - len(text.rstrip())
        core = text.strip().replace("'", "\\'")
        return m.group(1) + text[:lead] + "{t('" + core + "')}" + (text[len(text)-trail:] if trail else '') + m.group(3)
    line = re.sub(r"(>)([^<>{}\n]*[぀-ヿ一-鿿][^<>{}\n]*)(<|\{|$)", jsx, line)
    return line
for f in sorted(glob.glob('src/**/*.ts*', recursive=True)):
    if any(x in f for x in SKIP): continue
    src = open(f).read()
    out = '\n'.join(wrap_line(l, f.endswith('.tsx')) for l in src.split('\n'))
    if out != src:
        if "from '../lib/i18n'" not in out and "from './i18n'" not in out and "from './lib/i18n'" not in out:
            rel = {'src/App.tsx': './lib/i18n', 'src/main.tsx': './lib/i18n'}.get(f) or ("./i18n.ts" if f.startswith('src/lib/') else '../lib/i18n')
            # after the last import line
            lines = out.split('\n'); last = max([i for i, l in enumerate(lines) if l.startswith('import ') or (l.startswith('}') and 'from' in l)], default=-1)
            lines.insert(last + 1, f"import {{t}} from '{rel}';"); out = '\n'.join(lines)
        open(f, 'w').write(out); print('wrapped', f)

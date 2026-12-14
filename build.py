# Build the single-file app: python3 build.py  ->  index.html
import json, os
here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, 'src')
rd = lambda *p: open(os.path.join(*p), encoding='utf-8').read()
shell = rd(src, 'shell.html')
sd = rd(here, 'vendor', 'smiles-drawer.min.js')  # SmilesDrawer 2.1.7 (npm), MIT
el = json.load(open(os.path.join(here, 'el.json'), encoding='utf-8'))
data = 'const ELEMENTS=' + json.dumps(el, ensure_ascii=False, separators=(',', ':')) + ';\n'
for f in ['content_gen.js', 'content_topics.js', 'content_org.js', 'content_bio.js',
          'content_light.js', 'content_hard.js', 'content_levels.js'] + sorted(f for f in os.listdir(src) if f.startswith('content_more')):
    data += rd(src, f) + '\n'
app = rd(src, 'app.js')
for s in (sd, data, app):
    assert '</script' not in s.lower()
out = shell.replace('/*SMILESDRAWER*/', sd).replace('/*DATA*/', data).replace('/*APP*/', app)
open(os.path.join(here, 'index.html'), 'w', encoding='utf-8').write(out)
print(len(out))

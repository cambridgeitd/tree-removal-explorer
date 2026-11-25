"""Create a single-file candidate for SharePoint HTML-page compatibility testing.

This does not publish anything or claim compatibility with a tenant's sandbox.
Data, styles, and JavaScript are embedded; street tiles still use OpenStreetMap.
"""
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
html = (ROOT / 'index.html').read_text(encoding='utf-8')
html = re.sub(r'\s*<link\b[^>]*(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>', '', html)

def inline_style(match):
    css = (ROOT / match.group(1)).read_text(encoding='utf-8')
    return '<style>\n' + css + '\n</style>'

html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', inline_style, html)
bundle = [(ROOT / 'data' / name).read_text(encoding='utf-8') for name in ('trees.json', 'geography.json')]
# Parsing/re-encoding validates JSON and protects the HTML script boundary.
bundle_json = json.dumps([json.loads(x) for x in bundle], ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
html = html.replace('<script src="model.js">', '<script type="application/json" id="tree-bundle">' + bundle_json + '</script>\n<script src="model.js">')

def inline_script(match):
    name = match.group(1)
    js = (ROOT / name).read_text(encoding='utf-8')
    if name == 'app.js':
        before = """    const responses=await Promise.all([fetch('data/trees.json'),fetch('data/geography.json')]);
    if(responses.some(r=>!r.ok))throw new Error('Dataset could not be loaded');
    [data,geography]=await Promise.all(responses.map(r=>r.json()));"""
        assert before in js, 'App data loading changed: update the portable builder.'
        js = js.replace(before, "    [data,geography]=JSON.parse(document.getElementById('tree-bundle').textContent);")
        js = js.replace('Open this viewer through the local web server, then reload.', 'The embedded data could not be read.')
    js = re.sub(r'^\s*//# sourceMappingURL=.*$', '', js, flags=re.MULTILINE)
    js = re.sub(r'</script', r'<\\/script', js, flags=re.IGNORECASE)
    return '<script>\n' + js + '\n</script>'

html = re.sub(r'<script src="([^"]+)"></script>', inline_script, html)
html = html.replace('Separate local prototype. The original viewer is available <a href="../index.html">here</a>.',
                    'Snapshot: November 2, 2026. Street-map tiles require access to OpenStreetMap; tree data and area boundaries are embedded in this page.')
licenses = '\n\n'.join((ROOT / 'vendor' / n).read_text(encoding='utf-8') for n in
                       ('leaflet-LICENSE.txt', 'leaflet-heat-LICENSE.txt', 'markercluster-LICENSE.txt'))
html = html.replace('</body>', '<!-- Bundled library license notices:\n' + licenses.replace('--', '- -') + '\n-->\n</body>')
encoded = html.encode('utf-8')
assert len(encoded) < 10_000_000, 'SharePoint HTML-page upload limit exceeded.'
assert '<script src=' not in html and "fetch('data/" not in html
destination = ROOT / 'sharepoint/tree-explorer.html'
destination.parent.mkdir(exist_ok=True)
destination.write_bytes(encoded)
print(f'{destination}\n{len(encoded):,} bytes; data and code embedded; no publication performed.')

"""Build the separate explorer. Never infer one removed tree from a missing count.

Run from any directory: python explorer/scripts/build_data.py
Requires shapely and pyproj; cached official GIS sources are included.
"""
import csv
import hashlib
import html
import json
import math
import re
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from shapely.geometry import shape, Point, mapping
from shapely.strtree import STRtree
from shapely.ops import transform
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'input/milo_removed_trees_snapshot_20261125.csv'
SPECIES_RULES = Path(__file__).resolve().with_name('species_normalization.json')
SNAPSHOT_DATE = '2026-11-25'
PATHS = {
    'neighborhoods': 'Boundary/CDD_Neighborhoods/BOUNDARY_CDDNeighborhoods.geojson',
    'tracts': 'Demographics/Census_2020/2020_Tracts/DEMOGRAPHICS_Tracts2020.geojson',
    'blockgroups': 'Demographics/Census_2020/2020_Block_Groups/DEMOGRAPHICS_BlockGroups2020.geojson',
    'blocks': 'Demographics/Census_2020/2020_Blocks/DEMOGRAPHICS_Blocks2020.geojson',
}

def number(value):
    try:
        n = float(value.replace(',', ''))
        return n if math.isfinite(n) and n >= 0 else None
    except (ValueError, AttributeError):
        return None

def date(value):
    value = (value or '').strip()
    if not value:
        return ''
    if re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        return datetime.strptime(value, '%Y-%m-%d').strftime('%Y-%m-%d')
    return datetime.strptime(value, '%Y %b %d %I:%M:%S %p').strftime('%Y-%m-%d')

def clean_space(value):
    return ' '.join((value or '').replace('\xa0', ' ').split())

def clean_html(value):
    if not value:
        return ''
    text = re.sub(r'<\s*(?:br|/?p|/?div|/?li|/?tr|/?h[1-6])\b[^>]*>', ' ', value, flags=re.IGNORECASE)
    text = re.sub(r'<[^>]+>', '', text)
    text = re.sub(r'<[a-zA-Z!/][^>]*$', '', text)
    text = html.unescape(text).replace('\xa0', ' ')
    return ' '.join(text.split())

def load_species_normalizer():
    cfg = json.loads(SPECIES_RULES.read_text(encoding='utf-8'))
    canonical = cfg['canonical']
    canonical_set = set(canonical)
    assert len(canonical) == len({c.lower() for c in canonical}), 'Duplicate canonical species'
    bad_targets = {k: v for k, v in cfg['aliases'].items() if v not in canonical_set}
    assert not bad_targets, f'Invalid alias targets: {bad_targets}'
    lookup = {c.lower(): c for c in canonical}
    for k, v in cfg['aliases'].items():
        kl = k.lower()
        assert kl not in lookup or lookup[kl] == v, f'Conflicting species rule for {k}'
        lookup[kl] = v
    patterns = [(re.compile(p['pattern'], re.IGNORECASE), p['replace']) for p in cfg.get('cleanup_patterns', [])]

    scientific_names = cfg.get('scientific_names', {})
    bad_sci_keys = set(scientific_names) - canonical_set
    assert not bad_sci_keys, f'Invalid scientific_names keys: {sorted(bad_sci_keys)}'

    def normalize(raw_value):
        raw = (raw_value or '').strip()
        if not raw:
            return 'Species not recorded', '', True
        cleaned = clean_space(raw)
        if cleaned.lower() in lookup:
            return lookup[cleaned.lower()], raw, True
        stripped = cleaned
        for pat, repl in patterns:
            stripped = pat.sub(repl, stripped).strip()
        stripped = clean_space(stripped)
        if stripped.lower() in lookup:
            return lookup[stripped.lower()], raw, True
        return stripped, raw, False

    return normalize, scientific_names

def main():
    projected = Transformer.from_crs(4326, 26986, always_xy=True).transform
    geometry, lookups = {}, {}
    for key, path in PATHS.items():
        raw = json.loads((ROOT / 'data' / f'{key}.source.geojson').read_text())
        polygons, features = [], []
        for feature in raw['features']:
            p = feature['properties']
            g = shape(feature['geometry'])
            identifier = p.get('GEOID20', p.get('N_HOOD'))
            tract = str(int(p.get('TRACTCE20', '0')) / 100).rstrip('0').rstrip('.')
            name = p.get('NAME') if key == 'neighborhoods' else (
                f"Tract {p['NAME20']}" if key == 'tracts' else
                f"Tract {tract} · group {p['BLKGRPCE20']}" if key == 'blockgroups' else
                f"Tract {tract} · block {p['BLOCKCE20']}")
            # Land denominator from Census where available; neighborhood uses full polygon area.
            land_area = p.get('ALAND20')
            area = land_area if land_area is not None else transform(projected, g).area
            features.append({'type': 'Feature', 'properties': {'id': identifier, 'name': name,
                'acres': area / 4046.8564224}, 'geometry': mapping(g.simplify(0.000002, preserve_topology=True))})
            polygons.append(g)
        geometry[key] = {'type': 'FeatureCollection', 'features': features}
        lookups[key] = (STRtree(polygons), polygons, features)

    normalize_species, scientific_names = load_species_normalizer()
    rows = list(csv.DictReader(SOURCE.open(encoding='utf-8-sig', newline='')))
    grouped = defaultdict(list)
    for r in rows:
        grouped[r['id']].append(r)
    permits, conflicts, unmapped_species = [], [], set()
    scientific_backfilled = 0
    for pid, group in grouped.items():
        r = group[0]
        items = {}
        for x in group:
            entry_id = (x.get('source_entry_id') or '').strip()
            if entry_id:
                species, species_raw, mapped = normalize_species(x['rem_species'])
                if not mapped:
                    unmapped_species.add(species_raw)
                raw_scientific = clean_space(x['rem_scientific_name'])
                scientific = scientific_names.get(species) or raw_scientific
                if not raw_scientific and scientific:
                    scientific_backfilled += 1
                item = {'row': entry_id, 'species': species, 'species_raw': species_raw,
                    'scientific': scientific, 'dbh': number(x['rem_diameter']),
                    'height': number(x['rem_height']), 'location': clean_html(x['rem_location']), 'count': 1, 'itemized': True}
                if entry_id in items:
                    conflicts.append([pid, entry_id])
                items[entry_id] = item
        reported = number(r['trees_removed_count'])
        known = max(len(items), reported or 0) if items or reported is not None else None
        trees = list(items.values())
        if not trees or (known is not None and known > len(trees)):
            trees.append({'row': 'unitemized', 'species': 'Not individually recorded', 'species_raw': '', 'dbh': None,
                'height': None, 'location': '', 'count': known - len(items) if known is not None else None,
                'itemized': False, 'scientific': ''})
        raw_category = r['reason_category']
        category = (raw_category.split('. ', 1)[-1] if raw_category else
                    'Mitigation' if r['mitigation_plan'] or r['reason'] or r['special_circumstances'] == 'No' else 'Not recorded')
        category = {'Provide a healthier tree canopy on your property': 'Healthier canopy',
                    'Tree poses a significant impact to an adjacent existing structure': 'Structure impact',
                    'Significant utility infrastructure project.': 'Utility infrastructure',
                    'Emergency Circumstances': 'Emergency', 'City Parks Project': 'City parks project',
                    'Dead or Dangerous': 'Dead or dangerous'}.get(category, category)
        lat, lng = None, None
        try:
            lat, lng = float(r['latitude']), float(r['longitude'])
            if not (math.isfinite(lat) and math.isfinite(lng) and -90 <= lat <= 90 and -180 <= lng <= 180):
                lat, lng = None, None
        except (ValueError, TypeError):
            pass
        areas = {}
        if lat is not None and lng is not None:
            point = Point(lng, lat)
            for key, (tree, polygons, features) in lookups.items():
                matches = [int(i) for i in tree.query(point) if polygons[int(i)].covers(point)]
                # Deterministic boundary tie handling, no nearest-neighbor guessing.
                areas[key] = features[min(matches)]['properties']['id'] if matches else None
        neighborhood = next((f['properties']['name'] for f in geometry['neighborhoods']['features']
                             if f['properties']['id'] == areas.get('neighborhoods')), 'Outside / unmatched')
        permits.append({'id': pid.replace(',', ''), 'address': r['full_address'] or r['street'] or 'Address not recorded',
            'date': date(r['issue_date']), 'status': r['status'] or 'Not recorded', 'category': category,
            'category_raw': raw_category, 'reason': r['reason'], 'description': clean_html(r['reason_description']),
            'specialCircumstances': r['special_circumstances'].strip(), 'replacementTree': r['replacement_tree'].strip(),
            'applicant': clean_space(r.get('applicant_name')), 'removalCompany': clean_space(r.get('removal_company_name')),
            'plantingCompany': clean_space(r.get('planting_company_name')),
            'condition': r['dead_or_dangerous'], 'mitigation': r['mitigation_plan'], 'neighborhood': neighborhood,
            'lat': lat, 'lng': lng, 'areas': areas, 'trees': trees, 'known': known,
            'reported': reported, 'replacements': number(r['replacements_count']),
            'replacement_items': [], 'url': r['viewpoint_id']})
    permits.sort(key=lambda p: (p['date'], p['id']), reverse=True)
    itemized_list = [t for p in permits for t in p['trees'] if t['itemized']]
    summary = {'raw_rows': len(rows), 'permits': len(permits), 'itemized_trees': len(itemized_list),
               'recorded_removals': sum(p['known'] or 0 for p in permits),
               'unknown_count_permits': sum(p['known'] is None for p in permits),
               'unmapped_permits': sum(p['lat'] is None or p['lng'] is None for p in permits),
               'unmatched': {k: sum(not p['areas'].get(k) for p in permits) for k in PATHS},
               'conflicting_removed_rows': len(conflicts),
               'distinct_species': len({t['species'] for t in itemized_list}),
               'distinct_species_raw': len({t['species_raw'] for t in itemized_list if t['species_raw']}),
               'normalized_species_rows': sum(t['species_raw'] != t['species'] for t in itemized_list),
               'scientific_backfilled_rows': scientific_backfilled,
               'unmapped_species': sorted(unmapped_species)}
    assert not conflicts, conflicts
    payload = {'source': SOURCE.name, 'snapshot': SNAPSHOT_DATE, 'sha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
               'summary': summary, 'permits': permits,
               'geography_sources': {k: 'https://github.com/cambridgegis/cambridgegis_data/blob/main/' + v for k, v in PATHS.items()}}
    for name, obj in [('trees.json', payload), ('geography.json', geometry)]:
        (ROOT / 'data' / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (ROOT / 'data' / 'validation.json').write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))

if __name__ == '__main__':
    main()

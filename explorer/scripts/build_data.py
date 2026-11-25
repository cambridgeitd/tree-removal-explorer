"""Build the separate explorer. Never infer one removed tree from a missing count.

Run from any directory: python explorer/scripts/build_data.py
Requires shapely and pyproj; cached official GIS sources are included.
"""
import csv
import hashlib
import json
import math
from collections import defaultdict, Counter
from datetime import datetime
from pathlib import Path

from shapely.geometry import shape, Point, mapping
from shapely.strtree import STRtree
from shapely.ops import transform
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'input/Private_view_of_Tree_Removal_permits_20261102.csv'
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
    return datetime.strptime(value, '%Y %b %d %I:%M:%S %p').strftime('%Y-%m-%d') if value else ''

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

    rows = list(csv.DictReader(SOURCE.open(encoding='utf-8-sig', newline='')))
    grouped = defaultdict(list)
    for r in rows:
        grouped[r['id']].append(r)
    permits, conflicts = [], []
    for pid, group in grouped.items():
        r = group[0]
        items, repl = {}, {}
        for x in group:
            if x['rem_rownumber']:
                key = x['rem_rownumber']
                item = {'row': key, 'species': x['rem_species'] or 'Species not recorded',
                    'scientific': x['rem_scientific_name'], 'dbh': number(x['rem_diameter']),
                    'height': number(x['rem_height']), 'location': x['rem_location'], 'count': 1, 'itemized': True}
                if key in items and items[key] != item:
                    conflicts.append([pid, key])
                items[key] = item
            if x['repl_rownumber']:
                repl[x['repl_rownumber']] = {'species': x['repl_species'] or 'Species not recorded',
                    'dbh': number(x['repl_diameter']), 'date': x['repl_replanting_date']}
        reported = number(r['trees_removed_count'])
        known = max(len(items), reported or 0) if items or reported is not None else None
        trees = list(items.values())
        if not trees or (known is not None and known > len(trees)):
            trees.append({'row': 'unitemized', 'species': 'Not individually recorded', 'dbh': None,
                'height': None, 'location': '', 'count': known - len(items) if known is not None else None,
                'itemized': False, 'scientific': ''})
        raw_category = r['reason_category']
        category = (raw_category.split('. ', 1)[-1] if raw_category else
                    'Standard mitigation' if r['mitigation_plan'] or r['reason'] or r['special_circumstances'] == 'No' else 'Not recorded')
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
            'category_raw': raw_category, 'reason': r['reason'], 'description': r['reason_description'],
            'specialCircumstances': r['special_circumstances'].strip(), 'replacementTree': r['replacement_tree'].strip(),
            'condition': r['dead_or_dangerous'], 'mitigation': r['mitigation_plan'], 'neighborhood': neighborhood,
            'lat': lat, 'lng': lng, 'areas': areas, 'trees': trees, 'known': known,
            'reported': reported, 'replacements': max(len(repl), number(r['replacements_count']) or 0)
                if repl or number(r['replacements_count']) is not None else None,
            'replacement_items': list(repl.values()), 'url': r['viewpoint_id']})
    permits.sort(key=lambda p: (p['date'], p['id']), reverse=True)
    summary = {'raw_rows': len(rows), 'permits': len(permits), 'itemized_trees': sum(sum(t['itemized'] for t in p['trees']) for p in permits),
               'recorded_removals': sum(p['known'] or 0 for p in permits),
               'unknown_count_permits': sum(p['known'] is None for p in permits),
               'unmapped_permits': sum(p['lat'] is None or p['lng'] is None for p in permits),
               'unmatched': {k: sum(not p['areas'].get(k) for p in permits) for k in PATHS},
               'conflicting_removed_rows': len(conflicts)}
    assert not conflicts, conflicts
    payload = {'source': SOURCE.name, 'snapshot': '2026-11-02', 'sha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
               'summary': summary, 'permits': permits,
               'geography_sources': {k: 'https://github.com/cambridgegis/cambridgegis_data/blob/main/' + v for k, v in PATHS.items()}}
    for name, obj in [('trees.json', payload), ('geography.json', geometry)]:
        (ROOT / 'data' / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (ROOT / 'data' / 'validation.json').write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))

if __name__ == '__main__':
    main()

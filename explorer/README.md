# Cambridge tree removal explorer — separate prototype

A tree-first, map-first alternative to the original viewer in the parent directory, inspired by the PB Ideas Explorer. The original files are unchanged.

## Open locally

From the parent project folder:

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Open http://127.0.0.1:8765/explorer/. No build step or API key is required. Street tiles and optional Google Fonts require internet access; data, boundaries, and JavaScript are bundled locally. A private Posit Connect Cloud deployment is tracked in `posit-connect-cloud/`.

## Explore

- **Points:** one circle per unique individually recorded tree, placed at its permit coordinates. Open a point or species card for that tree’s DBH, height, location, and supporting permit context. Overlapping trees cluster and fan out at maximum zoom; the fan is only a display aid. Cluster numbers count trees.
- **Heatmap:** relative concentration weighted by tree counts. Zoom-dependent; not an exact density estimate.
- **Areas:** official Cambridge neighborhoods (13), 2020 Census tracts (33), block groups (87), or blocks (1,044). Click an area to filter records; clear its chip to go back. Choose totals or per 100 acres.
- **Record coverage:** defaults to individual trees. Across all dates there are 990 individual trees across 782 associated permits. “Include grouped records” also includes 871 removals reported only as counts, plus unknown-count permit records; square markers and dashed cards distinguish these groups. Unknown counts do not contribute numeric weight. Groups are never expanded into invented trees.
- **Period:** opens with the last 30 calendar days, including today in Cambridge time. Select All dates, another rolling period, or custom dates; selecting a year clears the period restriction. Reset restores the last 30 days. Dates are permit issue dates; the source is a November 2, 2026 snapshot, not a live feed.
- **Permit filters:** Special circumstances, Reason for removal, and Replacement tree retain the source answers, with blanks separately labeled Not recorded. Replacement tree is the source Yes/No field, not a count or a switch to planted trees. A separate Reason description contains field searches the written explanation. Filters apply to all matching trees on a permit and are included in the CSV export.
- Search, neighborhood, year, category, species, minimum DBH, status, and issue-date filters. Click the year chart to select or clear a year. The chart counts trees, retains all years under the other filters, and shows a dash for years without individual tree data. Search matches individual tree fields rather than all siblings on a matching permit.
- CSV export contains exactly the matching tree entries, including explicit unknown counts. Whole-permit totals are secondary context inside tree details.

## Data interpretation

The source is `../input/Private_view_of_Tree_Removal_permits_20261102.csv`. It contains 4,907 joined rows representing 2,235 permits. Deduplicate removal and replacement children independently by `(id, rem_rownumber)` and `(id, repl_rownumber)`.

There are **990 individually recorded removed trees**, **1,861 recorded removals** (including grouped counts), and **1,194 permits with unknown removal counts**. A missing count is not one tree. The known count is the maximum of the itemized count and reported permit count, preserving zero. These are permit records, not verified completed removals. Issue dates run from 2019 to October 2026; 2026 is partial.

Spatial assignments use unaltered permit coordinates against full-resolution official polygons, not the source's neighborhood text or jittered positions. Three permits lack coordinates; they remain in the records and summaries and are excluded from map totals. All other permits match each geography. A point exactly on a shared boundary uses the first feature in the cached source order; no nearest-area imputation. Rendered geometry is lightly simplified; assignments use original geometry. Census density uses `ALAND20` land area; neighborhood density uses full polygon area in EPSG:26986. Neither is canopy loss or removals as a share of existing trees.

Applicant names, signatures, arborist credentials, and free-form staff notes are not shipped in the viewer dataset. The data files still contain permit addresses and descriptions; access to the hosted viewer uses its existing private sharing link.

## Rebuild and verify

```powershell
python -m pip install shapely pyproj
python explorer/scripts/build_data.py
node explorer/scripts/test_model.cjs
node --check explorer/app.js
```

GIS source files are cached under `data/*.source.geojson`, from the [City's official GIS repository](https://github.com/cambridgegis/cambridgegis_data). Exact URLs and source CSV SHA-256 are stored in `data/trees.json`. Summary reconciliation is saved in `data/validation.json`.

Vendor libraries: Leaflet 1.9.4 (BSD-2-Clause), Leaflet.heat 0.2.0 (BSD-2-Clause), and Leaflet.markercluster 1.5.3 (MIT). Map data © OpenStreetMap contributors. Preserve attribution and vendor notices when redistributing.

## Why CSV rows are not tree counts

The removal and replacement child tables are joined. Permit 1164508 at 165 Brattle St has 26 distinct removal-row IDs and 66 distinct replacement-row IDs. Its 1,716 raw rows are their Cartesian product: each removed tree repeats 66 times. The default explorer shows 26 trees for this permit. The legacy unprefixed species/diameter fields are empty in this export; individually recorded removed trees are in the `rem_*` columns.

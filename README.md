# Cambridge tree explorer

A static, tree-focused explorer of Cambridge tree-removal permit records.
The interface supports individual points, a heatmap, and area summaries for
neighborhoods, Census tracts, block groups, and blocks. Filters include species,
diameter, permit status, removal reasons, and permit issue dates.

## Current baseline

This private repository preserves the existing explorer source before the
next data-pipeline changes. The initial tag is `ui-baseline-2026-11-25`.
The interface was last published privately on November 3, 2026, using the
November 2, 2026 CSV snapshot. No GitHub Pages deployment is enabled here.

**Permit data is not committed.** The original CSV, processed tree data,
portable HTML, internal audit records, and dated rollback archive remain in
the local City OneDrive project folder. The complete archive is
`backups/tree-explorer-baseline-2026-11-25.zip`; its contents and the source
can be checked against `docs/baseline.json`. OneDrive synchronization is
managed separately from Git.

Public geographic boundaries and vendor libraries are included so the
original map implementation can be rebuilt. Vendor license notices are
retained under `explorer/vendor/`.

## Run locally

Use Python 3 and Node.js for the build and checks. A fresh clone intentionally
has no live permit data. Restore the following files from the private baseline
archive into the corresponding paths in your checkout:

- `explorer/data/trees.json`
- `explorer/data/validation.json` (optional reconciliation summary)
- `input/Private_view_of_Tree_Removal_permits_20261102.csv` (only for rebuilding)

From the repository root, run:

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/explorer/`. The convenience launcher is
`explorer/start.ps1`. Street tiles and optional fonts need an internet
connection. The default Last 30 days range uses the date when the page is
opened; select All dates to explore the entire frozen snapshot.

## Verify or rebuild the baseline

```powershell
node --check explorer/app.js
node --check explorer/model.js
node explorer/scripts/test_model.cjs
```

The model regression tests require the private November 2 processed snapshot
and deliberately assert its known totals. They are baseline checks, not
expected totals for a future refreshed dataset.

To rebuild from that original CSV:

```powershell
python -m pip install -r requirements.txt
python explorer/scripts/build_data.py
python explorer/scripts/build_portable.py
```

The portable builder creates `explorer/sharepoint/tree-explorer.html` with
data and code embedded. The historic folder name does not imply publication
to SharePoint. Generated output is ignored by Git; building publishes nothing.

## Data work still to do

The historical snapshot contains 990 itemized removal entries, but it is an
incomplete extract rather than a complete inventory of removed trees. The
upstream audit identified omitted Active-permit entries, entries dropped for
blank detail fields, and generated row numbers that change between refreshes.
The June 29, 2023 start of itemized data in this export is not a confirmed
start of source-system collection. These are permit entries, not verified
physical removals or plantings; map coordinates belong to permits.

The next feed should preserve source entry IDs, distinguish removals from
replacements, retain partial details, and preserve reported totals separately
from itemized counts. The existing public permit dataset can remain unchanged.
Do not silently refresh this baseline or resolve count disagreements by
overwriting source values.

## Future public site

The explorer already uses browser-side HTML, CSS, JavaScript, and relative
data paths. It is suitable for static hosting once the data and public-facing
wording are approved. See `docs/deployment.md` for the path to GitHub Pages
and a custom domain. Public visibility, publishing, and DNS changes are
separate future steps, not consequences of a push to this private repository.

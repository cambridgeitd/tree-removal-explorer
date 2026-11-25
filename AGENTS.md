# Working on this repository

Work directly on `main` unless asked otherwise. Do not introduce branches or
pull requests by default. A GitHub push does not authorize a site deployment.

Preserve the existing explorer UI while the data pipeline is corrected.
The `ui-baseline-2026-11-25` tag records the initial source-code baseline.

This repository contains code and public GIS boundaries, not permit data.
Do not commit raw CSVs, processed tree records, audit extracts, screenshots
containing records, portable HTML with embedded data, private share links,
publishing credentials, or local backup archives. The .gitignore allowlist
is deliberate; review any additions before broadening it.

The current data builder preserves a historical export format. Its generated
row numbers are not permanent tree IDs. Correcting the upstream feed and
adapting the viewer is separate work; see README.md for known limitations.

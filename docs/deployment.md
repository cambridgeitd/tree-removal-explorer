# Deployment plan

The explorer deploys to public GitHub Pages via `.github/workflows/deploy.yml`.
Permit data is never committed to Git; `explorer/data/trees.json` is generated
fresh on the GitHub Actions runner during each deployment.

## Automated GitHub Pages workflow

`.github/workflows/deploy.yml` runs on:

- `schedule` — weekly Monday mornings at 15:23 UTC (10:23 AM EST / 11:23 AM EDT),
  off the top-of-the-hour UTC peak, after the Monday 7:55 AM Milo-to-Socrata weekly ETL run.
- `workflow_dispatch` — manual refresh anytime from the GitHub Actions tab.
- `push` to `main` — deploys UI or builder updates automatically.

The build job:

1. Runs `python explorer/scripts/build_data.py --source socrata` using encrypted
   GitHub Actions repository secrets (`SOCRATA_USERNAME`, `SOCRATA_PASSWORD`,
   and optional `SOCRATA_APP_TOKEN`). Credentials are never written to browser
   assets or logs.
2. Runs `node --check explorer/app.js`, `node --check explorer/model.js`, and
   `node explorer/scripts/test_model.cjs` to validate the generated dataset and
   model invariants.
3. Stages only the runtime assets from `explorer/` into `_site/` (`index.html`,
   `app.js`, `model.js`, `style.css`, `vendor/`, `data/trees.json`,
   `data/geography.json`, and `.nojekyll`) and deploys with
   `actions/deploy-pages@v4`.

## Adding a custom domain

Relative asset and data paths allow the same static bundle to be served under
the GitHub Pages project URL or a custom domain root. When a custom domain is
approved:

1. Configure DNS (`CNAME` record pointing to `cambridgeitd.github.io`, or apex
   `A`/`AAAA` records per GitHub Pages documentation).
2. Set the custom domain in GitHub repository **Settings → Pages → Custom domain**
   (or via `gh api -X PUT repos/cambridgeitd/tree-removal-explorer/pages -f cname=<domain>`)
   and enable **Enforce HTTPS**.

## Returning to the preserved version

Check out tag `ui-baseline-2026-11-25` in a separate checkout and restore the
private snapshot files described in README.md. Alternatively, extract the
dated full backup ZIP into a separate folder; its portable HTML embeds the
historical data, code, and boundaries. Street tiles remain an external service.
Restoring code locally does not redeploy either hosting destination.

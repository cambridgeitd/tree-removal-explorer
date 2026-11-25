# Deployment plan

The repository is private and has no publishing workflow, Pages configuration,
or CNAME file. The existing private Posit publication is managed independently.
Its local deployment records and private data are excluded from Git.

## Preparing an approved static site

Once the corrected data feed and public fields are agreed:

1. Adapt the builder/viewer to the corrected tree-entry dataset while retaining
   the current UI. Retain permit summaries separately and refresh both from
   a compatible source snapshot.
2. Generate the browser data locally or in an authorized build environment.
   Supply credentials through that environment, never through browser code.
   Anything included in the static site will be downloadable by its viewers.
3. Stage the contents of `explorer/` needed at runtime into a clean output
   directory: `index.html`, `app.js`, `model.js`, `style.css`, `vendor/`, and
   the approved `data/trees.json` and `data/geography.json`. The single-file
   portable builder is an alternative for an approved snapshot.
4. Update snapshot text and source descriptions. Remove the legacy link to
   the original prototype in `../index.html`; that older viewer is not part
   of this repository. Verify counts, filters, map modes, and source links.
5. When publication is requested, configure GitHub Pages to deploy only that
   output directory. Choose the publication method supported by the account
   at that time. Do not publish the working directory or backup archive.
6. When a custom domain is chosen and authorized, configure the repository's
   Pages domain, the corresponding DNS records, and HTTPS. Test both the
   project-path URL and the custom-domain root.

Relative asset and data paths allow the same static bundle to be served under
a GitHub project path or a domain root. No custom-domain value has been chosen.

## Returning to the preserved version

Check out tag `ui-baseline-2026-11-25` in a separate checkout and restore the
private snapshot files described in README.md. Alternatively, extract the
dated full backup ZIP into a separate folder; its portable HTML embeds the
historical data, code, and boundaries. Street tiles remain an external service.
Restoring code locally does not redeploy either hosting destination.

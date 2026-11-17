# UI UX Pro Max isolated evaluation

Date: 2026-11-17. Executor: Dot native cloud tools. No Codex/Work delegated execution or paid service was used by this trial.

## Exact artifact and execution

The public npm artifact `ui-ux-pro-max-cli@2.15.0` was downloaded from the official registry and SHA-512 checked before installation:

```
sha512-D0J/C40xrzzi5si6ZLtRGbEE5v3QjL7d4wJNnasmP3yfDSrGiuqVCdwQiqCNnIkbqOuVoA/uonR2o1WKXh3urw==
```

Installation used `npm install -g --prefix <disposable-tool-directory> --ignore-scripts --no-audit --no-fund <verified-tarball>`. Both HOME and npm cache were disposable; only PATH and required transport proxy/trusted-CA environment were retained. An initial scrubbed-environment DNS failure and a missing-CA failure were corrected by restoring the environment's required transport settings, not by disabling certificate verification.

`uipro init --ai codex` then ran in a separate empty disposable directory with PATH/HOME only. It exited 0 and generated 172 files below that directory. Seven skill files were present: `ui-ux-pro-max`, `banner-design`, `brand`, `design-system`, `design`, `slides`, `ui-styling`. No generated skill files were copied into this repository, no real home configuration was changed, and their instructions were not automatically adopted. This proves the CLI can execute locally, not that this Dot automatically loads Codex skills or consumes Codex account quota.

Static review found the published 2.15.0 CLI lacks the `--dry-run` option visible on current GitHub main. Default initialization copies bundled templates; `--legacy` can contact GitHub releases. Neither legacy/global/force/all modes nor a GitHub token was used.

## Actual design generation

After examining the search entry point, imports and persistence branch, the installed local Python generator was run without network access or persistence flags:

```
python search.py "enterprise BI dashboard data dense accessible light dark" --design-system --stack react -f markdown
```

Only generic design keywords were supplied. It exited 0; stdout was retained privately as evaluation evidence, not copied as a third-party corpus or project rule.

Useful output: a data-dense dashboard style, compact chart/KPI/table grids, light/dark support, visible keyboard focus, contrast and reduced-motion review. Blue-primary and neutral-surface suggestions align with the user's direction.

Rejected output: a marketing-oriented Enterprise Gateway pattern with a hero, sales CTA and mega-menu; external Google font imports and code-style headings; an amber primary action where the user requested blue. The generated style is input to engineering judgment, not an accessibility certificate or authority to replace the existing stack, ECharts, Lucide or CSS.

Sources: [published metadata](https://registry.npmjs.org/ui-ux-pro-max-cli/2.15.0), [official repository](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), [license](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/LICENSE).

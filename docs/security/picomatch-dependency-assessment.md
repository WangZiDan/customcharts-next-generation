# picomatch dependency and exposure assessment

Reviewed 2026-11-18 against the unchanged lockfile from development commit `abcc796` (`dev` `b3b909f` uses the same lockfile). [GHSA-fc5q-39xc-vjpf / CVE-2026-112366](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) rates the issue high and lists no patched version at review time. The impact is Node.js event-loop availability when an affected matcher compiles/evaluates crafted glob patterns. This was a defensive dependency and data-flow review; the vulnerability was not reproduced or exercised.

## Complete lockfile entry points

There is one resolved `picomatch@4.0.7` entry, marked development-only. These are its direct parent edges, including the optional runtime use of the `fdir` peer:

| Direct parent | How development reaches it | Actual role |
| --- | --- | --- |
| `vite@8.3.8` | Web Vite plus React plugin and Storybook Vite peers | Node-side file matching for transforms, resolution and build tooling |
| `tinyglobby@0.2.17` | Vite; root `typescript-eslint` through `@typescript-eslint/typescript-estree` | Expands filesystem patterns; passes resolved matchers through its file crawl |
| `fdir@6.5.0` | `tinyglobby`; optional picomatch peer used by its glob builder | File crawl and optional compiled glob predicate; not a direct app import |
| `@rollup/pluginutils@5.5.1` | Storybook `@storybook/react-vite@10.6.7` | File include/exclude filters for Storybook transforms |

Storybook adds Vite via its React framework, Vite builder and React docgen plugin. The ESLint umbrella reaches `typescript-estree` directly and via its parser, plugin, utilities and type utilities. Removing Storybook alone would therefore not remove the vulnerable dependency.

## Exposure and disposition

- Project source has no direct picomatch, tinyglobby or `import.meta.glob` use. Vite uses checked-in React/config and Vite internals; Storybook story discovery and ESLint project/file patterns are repository/build inputs. Builds or developer/CI watchers exposed to untrusted repository, plugin, dependency metadata, or glob configuration are the plausible availability impact. A shared or network-exposed Vite development endpoint is not the supported runtime.
- `npm ls --package-lock-only --omit=dev picomatch --all` shows no production dependency path. Built frontend files are served by Fastify; it does not run Vite/Storybook as application middleware. Review did not identify a request path from dashboard filters, SQL queries, dataset names or uploads into these development matchers. This is an exposure assessment of the supported architecture, not a proof that every conceivable deployment is safe.
- Keep the existing high/critical audit unchanged, including development dependencies. Do not promote to `dev` or ship the formal source ZIP while this advisory fails the gate. Continue independent development. When upstream releases a reviewed, compatible fix, update the lockfile, recheck reachability, and rerun the full security, build, browser and visual gates on the exact commit before promotion.

The production-only enumeration above is evidence about reachability, not an audit substitute or a proposal to omit development dependencies from CI.

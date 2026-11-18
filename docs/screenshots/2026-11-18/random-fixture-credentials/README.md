# Fresh synthetic credentials · browser evidence

2026-11-18; native Chromium 156.0.8078.79 against real Fastify with isolated, generated platform and manufacturing SQLite databases. No design or screenshot baselines were changed. Product UI is unchanged: these captures demonstrate completed login using a per-run generated credential. No password or session is shown.

| Viewport | Browser runner | Actual state |
| --- | --- | --- |
| 1440 × 900 | Node Playwright | [Synthetic sales dashboard after viewer login, with actual 3,000-order query](manufacturing-viewer-1440.jpg) |
| 1366 × 900 | Node Playwright | [Same published dashboard at medium desktop width](manufacturing-viewer-1366.jpg) |
| 375 × 900 | Python Playwright | [Published dashboard with personal customer filter applied](manufacturing-filter-375.jpg) |

Node smoke PNGs were re-encoded as JPEG at original dimensions. The 375px image is the original Python JPEG. [Full verification and limitations](../../../fixture-credentials.md).

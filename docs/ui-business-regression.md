# Real business UI regression

Run after `npm ci` and `npm run build`:

```sh
npm run test:ui -- business.spec.mjs
```

This is a Node Playwright extension of the existing local smoke work, not a new business feature. All runs use independent synthetic SQLite stores and real Fastify/query responses. Each flow is exercised at 1440, 1366 and 375 pixels; the narrow viewport explicitly selects the existing phone-reading mode.

## Authorized customer navigation

A viewer selects customer 1 in the source slicer. The source displays 20 orders. The configured button opens the authorized destination with a server-validated navigation context. The test expects a successful real query returning 20, 20 unique rendered order IDs, customer_id=1 and order IDs within the fixture's fixed authorized cap. It checks the destination has no query string. It does not log/store the navigation context or perform replay/attack testing.

## Same-page business action

The authored default department=1 produces 670 orders. The existing mapping button applies customer_id=1 while retaining department and fixed cap, producing six real rows. The test checks unique IDs, both field constraints, one visible condition after repeated activation, unchanged URL, then restored 670 after reset. Published report definition must stay unchanged. This validates slicer/button context and linked count/table updates; arbitrary ECharts point-click linkage is not covered by this slice.

## Fixture lifecycle

The test seeder now permits `--report-parameter <empty-output-directory>` and `--page-filter <empty-output-directory>` without changing the old single-flag paths. The explicit directory must already exist, be a real directory rather than symlink, and be empty. Test fixture options allow only these two modes or the original default. Output is temporary and removed by its owner. No actual production data or connection settings are inherited.

Machine-readable results, screenshots and measured outcomes must be recorded after actual browser execution; configuration or test discovery alone is not a pass.

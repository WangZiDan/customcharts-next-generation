# UI5-02 · Personal component favorites and recents

The existing component library now provides All / Favorites / Recently inserted filters, composable with existing category and search. Each tile has a separate sibling native star button with explicit favorite/unfavorite accessible name and aria-pressed; no button is nested inside another. Click/Enter/tap and native desktop drag insertion remain unchanged.

Only a successful library `addVisual` / `addLibraryComponent` return records recency. Starting/canceling a drag, outside/invalid drop, search, favoriting and changing an existing chart's type do not insert or record a recent component. Recents are unique, newest first, capped at12. Undo doesn't erase the historical successful insert.

## Storage and identity

`cc:component-library:v1:<encoded authenticated user ID>` stores only `{favorites:[known component type],recent:[known component type]}`. No report IDs, names, configuration, filters, results or customer data. This is a convenience preference, not a permission boundary. It is neither synchronized to server nor shared with another browser. Account changes remount the library with its own state; local events and browser storage events refresh the current account only.

Malformed/oversized JSON, arrays/unknown values/prototype type names are safely normalized. Missing identity disables starring and writes nothing. Denied/quota storage never blocks insertion: a bounded account-scoped session fallback keeps interaction usable, but does not promise persistence after reload. No backend, ACL or dependency changes.

## Acceptance fixture and exact actions

`node --disable-warning=ExperimentalWarning scripts/seed-manufacturing-review.ts --library-prefs`, then `node --env-file=.tmp/library-prefs-review/.env server/src/index.ts`; synthetic port **8811**. Use the printed synthetic admin credentials and open the report editor.

- Favorite a component using `button[aria-label="收藏指标卡"]` (use the actual component label if different). No new canvas object. Favorites tab shows that component; search/category still constrain it. Reload retains favorite. Toggle star again removes it.
- Click/Enter to insert a card; Recently inserted includes it. Native drag another type to canvas records it first. Drag outside/cancel via Escape doesn't change recents or canvas.
- Refresh/reopen and confirm local persistence. Switch authenticated account: no prior account preference appears; returning restores its own state. If no second editor account is available, use direct independent scoped keys only as storage test, not claim account UI passed.
- At1440/1366 and375: sibling icon doesn't overlap tile text, focus/Enter and tap remain usable; desktop native drag still works. Verify saved bindings unaffected.
- Inspect localStorage payload: known visual type strings only. Inject malformed preference then reload: empty list, no crash. Simulate denied storage only with browser tooling; insertion still works, persistence limitation clearly distinguished.

Automated tests use storage doubles for denial/isolation and the real transformed React library handlers/store for existing insertion compatibility. [Real Chromium evidence](screenshots/2026-11-17/next/library-preferences/README.md) confirms desktop, touch and two fixture accounts in the same browser.

Fixture includes `manufacturing_editor_two` with a separately generated password in the fixture’s private `fixture-credentials.json` and an explicit `view/design/export` grant only for this synthetic report. Seeder verifies actual authenticated GET design returns200 and source count equals3000. Home `.home-user` account menu → `退出登录` supports real same-browser account switching. The first account's favorites must not appear for the second; each can edit the fixture independently.

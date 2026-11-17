# Stage 4 bounded increment: same-report navigation button

## Implemented

- New `actionButton` type, genuine component-library item (28 total), size 200 × 64, selected-object configuration for text, arrow/no icon, background, foreground, 12–40 px font, same-report destination and optional one typed context mapping. Normal canvas resizing/alignment/save/history apply. No new dependencies.
- Real native `<button>` in published or saved-design preview; pointer and native keyboard activation use the same handler. Editor click only selects the visual, including Ctrl/⌘; test in preview. This intentionally avoids the older editor's page-navigation callback, which does not carry reader context.
- Mapping source reads current report/page/visual/slicer/point-selection filters for its declared model field. It requires exactly one raw eq/in value of the declared type; it rejects absent, null, multi-value, conflicting, incompatible, unknown or duplicate targets, unsupported date grains and malformed action objects. It does not guess defaults or choose the first selected row.
- Published document scoping removes buttons with denied source/target fields, and removes action configuration for inaccessible target pages. The reader only receives scoped page IDs. Typed values stay in the existing in-memory page context, never URL parameters; every target query independently retains its server row/field/page restrictions. Buttons are UI navigation, not an alternate authorization endpoint.
- Persisted actions have runtime shape validation. Invalid mappings do not become empty/unfiltered navigation. Unconfigured buttons remain visible as disabled guidance. Repeated source-to-target navigation replaces the target context instead of accumulating hidden filters.

## Explicit remaining scope

Only same-report navigation and one editable typed mapping are implemented in this increment. Other action kinds (refresh, cross-report/internal application routing, external links, APIs, download, modal, generalized events), display-condition builder, component templates and multi-mapping UI are not implemented. No production or schema migration. Existing report JSON is additive-compatible. Rollback may remove the additive type UI; older viewers will not understand new buttons, so retain pre-upgrade backups if reverting.

## Automated coverage

- Pure typed/malformed input and denied-field checks.
- Actual Fastify handlers plus real synthetic manufacturing SQLite: save, reopen, publish, scoped published metadata, selected department 1 → 991 orders; conflicting server-only department 2 ACL → 0, rather than widening to 991; denied destination page returns 404; denied target field returns no data.
- Native React component tree checks button semantics and handler dispatch, editor non-navigation even with Ctrl, missing-context guidance/no navigation. This test is not a browser test.
- Full CI results are recorded in TEST_REPORT.md. External DB instance suites are not rerun for this UI action.

## Chromium acceptance (completed)

The fixture `.tmp/button-review` was generated in the isolated button checkout with `node scripts/seed-manufacturing-review.ts --buttons`. It refuses overwrite and independently verifies the selected department result. Its disposable credentials are the same synthetic manufacturing users from the seed; never commit the fixture.

1. Start `node --env-file=.tmp/button-review/.env server/src/index.ts`; expected loopback port **8804**. Use `/edit/r_manufacturing_review`, open the page **按钮交互合成验收**.
2. Search library **交互按钮**, insert, select target **销售经营总览**, edit label **返回销售总览测试**. Wait **已保存**, reopen and confirm; remove that extra test object afterward if keeping snapshots deterministic. Existing source button is `[data-visual="button_go"]`, source slicer is `button_department`. Designer button click must stay on the current editor page.
3. Publish through the normal Publish/update menu flow. As `manufacturing_viewer` open `/view/r_manufacturing_review?page=button_source`. Without a slicer selection, button **查看部门订单** has `aria-disabled=true`. Activation must not navigate.
4. Select exactly **1** in the slicer. Focus/Enter (and separately click) **查看部门订单**. Expect page **部门订单目标页**, navigation-context banner, `[data-visual="button_count"]` value **991**. Clear **清除跳转筛选** → **3,000**. **返回参数选择** returns to source with no context; missing value blocks. With two selected values the button blocks, not broadens.
5. **返回销售总览** is intentionally parameterless and must work with keyboard too.
6. Fresh `manufacturing_department` session can see source and sales only; the destination action is removed, appears **配置交互按钮**, disabled, and cannot navigate to the hidden target. The ordinary source-to-sales button still works; sales total **991**.
7. Inspect actual page at 1440×900, 1366×768 and 375×844. Current mobile canvas scales rather than reflowing. Save real snapshots plus selected/blocked/department states to `docs/screenshots/2026-11-17/next/buttons/`. Actual evidence is archived in [Chromium screenshots](screenshots/2026-11-17/next/buttons/README.md). Code candidate `4ae373d`; the parent confirmed editor/preview/publish, three sizes, typed filtering and denied navigation.

## Execution

Dot internal native subagent performed this increment on an isolated local detached worktree from the verified trend-card candidate. No new Codex/Work task, no extra Credits, no external service or production operation; actual quota use is not observable. Parent owns final browser checks, safe AI integration, remote CI and dev promotion.

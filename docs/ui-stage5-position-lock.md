# UI5-03 · Designer position/size lock

No existing visual lock was present; this increment adds optional `Visual.positionLocked?: boolean`. Older reports without it are unlocked. This is an accidental-layout-edit guard, **not authorization**. It changes neither published data/interaction nor access policy.

Select one or more visuals, then use the native **锁定位置** toolbar button. All-selected-locked switches its label to **解锁位置**. Mixed selection locks all; title explains scope. Locked visuals remain selectable and show a designer-only badge; resize handles are absent. Content, styles, fields, interactions, z-order, copying and deletion remain editable. Copies retain the flag, while source geometry is untouched.

- Native pointer move/resize refuses a locked participant.
- Shared `moveVisuals` atomically refuses a batch containing any locked member, covering arrow/Shift-arrow, multi-drag, align and distribution. Select only unlocked members or unlock first; no partial group distortion.
- Direct `updateVisual` protects x/y/w/h while still applying content/style edits.
- Flow auto-layout refuses locked participating nodes without growing the canvas or changing links.
- Lock/unlock is undoable/redoable and persists through save/reopen/publication. Normal unlock then movement works.

## Actual acceptance fixture

`node --disable-warning=ExperimentalWarning scripts/seed-manufacturing-review.ts --visual-lock`, then `node --env-file=.tmp/visual-lock-review/.env server/src/index.ts` on **8813**. Synthetic account credentials print at seed. Existing data/query fixtures unchanged.

In editor `r_manufacturing_review`, page button_target, select `[data-visual="button_count"]` card. Screenshot before, click **锁定位置**, screenshot designer badge/absent handles. Drag and arrow/Shift-arrow must not change stored xywh. Style/title editing must still work. Save/reload, unlock and move/resize normally, undo/redo both operations. Multi-select locked+unlocked and test drag/keyboard/align: neither position changes. Unlocked-only selection still moves. Published reader still yields991 under department1 navigation (3000 full) without badge or interaction changes. Check1440/1366 and375 reachable toolbar controls; don't infer touch drag from desktop tests.

Automated store tests cover default compatibility, lock history, atomic mixed operations, updateVisual geometry guard/content editing, reload and flow no-op. Existing real Fastify/SQLite integration adds save/reopen/publish lock roundtrip and unchanged991/ACL queries. [Real Chromium evidence](screenshots/2026-11-17/next/position-lock/README.md) verifies pointer, keyboard, mixed alignment, normal single click, history and publication.

## Native browser review correction

Parent's real pointer QA found a mixed locked selection could not collapse to one member with a normal click. The early return was replaced with the existing click-versus-drag gesture tracking: plain click (including <4px jitter) selects that one component; a genuine attempted drag retains the mixed selection while emitting no movement. Shift selection is unchanged. A regression runs the actual extracted canvas pointer handler, not a substitute store call.

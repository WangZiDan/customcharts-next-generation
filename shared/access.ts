import { isButtonAction } from './button-action.ts';
import type {
  FieldRef,
  FilterDef,
  ModelDoc,
  ReportDoc,
  Visual,
  WellItem,
} from "./types.ts";
import { parentChildRelationship } from "./visuals.ts";
export const BOARD_ACTIONS = [
  "view",
  "design",
  "publish",
  "maintain",
  "export",
] as const;
export type BoardAction = (typeof BOARD_ACTIONS)[number];
export const ACTION_LABELS: Record<BoardAction, string> = {
  view: "查看",
  design: "设计页面",
  publish: "发布",
  maintain: "维护业务记录",
  export: "导出",
};
export interface AccessGroup {
  id: string;
  name: string;
  userIds: string[];
  homeReportId: string | null;
}
export interface BoardGrant {
  id: string;
  subject: "group" | "user";
  subjectId: string;
  actions: BoardAction[];
  pageIds: string[] | null;
  visualIds: string[] | null;
  hiddenBlockIds: string[];
  deniedFields: FieldRef[];
  filters: FilterDef[];
}
export interface BoardPolicy {
  reportId: string;
  revision: number;
  enabled: boolean;
  grants: BoardGrant[];
}
export interface EffectiveAccess {
  actions: BoardAction[];
  pageIds: string[] | null;
  visualIds: string[] | null;
  hiddenBlockIds: string[];
  deniedFields: FieldRef[];
  filters: FilterDef[];
  managed: boolean;
}
const intersection = (a: string[] | null, b: string[] | null) =>
  a === null ? b : b === null ? a : a.filter((s) => b.includes(s));
export function effectiveAccess(
  userId: string,
  admin: boolean,
  groups: AccessGroup[],
  policy: BoardPolicy | null,
  legacyView: boolean,
  legacyExport: boolean,
): EffectiveAccess {
  const full: EffectiveAccess = {
    actions: admin
      ? [...BOARD_ACTIONS]
      : legacyView
        ? ["view", ...(legacyExport ? ["export" as const] : [])]
        : [],
    pageIds: null,
    visualIds: null,
    hiddenBlockIds: [],
    deniedFields: [],
    filters: [],
    managed: !!policy?.enabled,
  };
  if (admin || !policy?.enabled) return full;
  const mine = new Set(
    groups.filter((g) => g.userIds.includes(userId)).map((g) => g.id),
  );
  const grants = policy.grants.filter((g) =>
    g.subject === "user" ? g.subjectId === userId : mine.has(g.subjectId),
  );
  const out: EffectiveAccess = { ...full, actions: [] };
  for (const g of grants) {
    out.actions = [...new Set([...out.actions, ...g.actions])];
    out.pageIds = intersection(out.pageIds, g.pageIds);
    out.visualIds = intersection(out.visualIds, g.visualIds);
    out.hiddenBlockIds.push(...g.hiddenBlockIds);
    out.deniedFields.push(...g.deniedFields);
    out.filters.push(...g.filters);
  }
  return out;
}
export const sameField = (a: FieldRef, b: FieldRef) =>
  a.table === b.table && a.column === b.column;
export const deniedField = (access: EffectiveAccess, f: FieldRef) =>
  access.deniedFields.some((d) => sameField(d, f));
export function itemFields(item: WellItem, model: ModelDoc): FieldRef[] {
  if (item.kind === "column") return item.field ? [item.field] : [];
  const expr = model.measures.find((m) => m.id === item.measureId)?.expr;
  const walk = (e: typeof expr): FieldRef[] =>
    !e
      ? []
      : e.t === "agg"
        ? [e.field]
        : e.t === "op"
          ? [...walk(e.a), ...walk(e.b)]
          : [];
  return walk(expr);
}
export function scopedVisual(
  source: Visual,
  model: ModelDoc,
  access: EffectiveAccess,
): Visual | null {
  if (access.visualIds && !access.visualIds.includes(source.id)) return null;
  if (source.type === "parentChildTable") {
    const relation = parentChildRelationship(model, source);
    if (!relation || deniedField(access, relation.parent) || deniedField(access, relation.child))
      return null;
  }
  if (source.buttonAction !== undefined && (!isButtonAction(source.buttonAction) ||
    (['navigate','applyPageFilter'].includes(source.buttonAction.kind) && 'carry' in source.buttonAction && source.buttonAction.carry.some(m => deniedField(access, m.source) || deniedField(access, m.target))))) return null;
  const v = structuredClone(source);
  const badItems = new Set(
    Object.values(v.wells ?? {})
      .flat()
      .filter((i) => itemFields(i, model).some((f) => deniedField(access, f)))
      .map((i) => i.id),
  );
  if ((v.filters ?? []).some((f) => deniedField(access, f.field))) return null;
  if (badItems.size && v.type !== "colorCards" && v.type !== "table")
    return null;
  for (const key of Object.keys(v.wells))
    v.wells[key] = v.wells[key]!.filter((i) => !badItems.has(i.id));
  const allowedIds = new Set(
    Object.values(v.wells)
      .flat()
      .map((i) => i.id),
  );
  if (v.sort && !allowedIds.has(v.sort.itemId)) delete v.sort;
  if (v.topN && !allowedIds.has(v.topN.itemId)) delete v.topN;
  if (v.cardTemplate) {
    v.cardTemplate.blocks = v.cardTemplate.blocks.filter(
      (b) =>
        !access.hiddenBlockIds.includes(b.id) &&
        (b.action !== "maintain" || access.actions.includes("maintain")) &&
        (b.action !== "qtx" || access.actions.includes("export")) &&
        Object.values(b.bindings).every((id) => !id || allowedIds.has(id)) &&
        (!b.condition || allowedIds.has(b.condition.itemId)),
    );
    for (const b of v.cardTemplate.blocks) {
      if (b.link)
        b.link.carry = b.link.carry.filter(
          (c) => allowedIds.has(c.itemId) && !deniedField(access, c.target),
        );
    }
    if (!allowedIds.has(v.cardTemplate.keyItemId))
      v.cardTemplate.keyItemId = "";
    if (!allowedIds.has(v.cardTemplate.parentItemId))
      v.cardTemplate.parentItemId = "";
    const used = new Set([
      v.cardTemplate.keyItemId,
      v.cardTemplate.parentItemId,
      v.sort?.itemId ?? "",
      v.topN?.itemId ?? "",
      ...v.cardTemplate.blocks.flatMap((b) => [
        ...Object.values(b.bindings),
        b.condition?.itemId ?? "",
        ...(b.link?.carry.map((c) => c.itemId) ?? []),
      ]),
    ]);
    for (const key of Object.keys(v.wells))
      v.wells[key] = v.wells[key]!.filter((i) => used.has(i.id));
  }
  // Permission-hidden mappings are atomic: pruning one must not broaden a row jump.
  // Preserve malformed authored mappings for repair; the reader fails closed.
  // Intentionally empty carry lists remain ordinary page navigation.
  if (v.rowLink?.carry.some(
    (c) => badItems.has(c.itemId) || deniedField(access, c.target),
  )) delete v.rowLink;
  if (badItems.size && !Object.values(v.wells).some((a) => a.length))
    return null;
  return v;
}
export function scopedDoc(
  doc: ReportDoc,
  model: ModelDoc,
  access: EffectiveAccess,
): ReportDoc {
  const result = structuredClone(doc);
  result.pages = result.pages
    .filter(
      (p) =>
        (!access.pageIds || access.pageIds.includes(p.id)) &&
        !p.filters.some((f) => deniedField(access, f.field)),
    )
    .map((p) => {
      const visuals = p.visuals.flatMap((v) => {
        const safe = scopedVisual(v, model, access);
        return safe ? [safe] : [];
      });
      const ids = new Set(visuals.map((v) => v.id));
      return {
        ...p,
        visuals,
        links: p.links?.filter((l) => ids.has(l.from.id) && ids.has(l.to.id)),
      };
    });
  result.filters = result.filters.filter((f) => !deniedField(access, f.field));
  const pages = new Set(result.pages.map((p) => p.id));
  for (const p of result.pages)
    for (const v of p.visuals) {
      const button = v.buttonAction;
      if (button?.kind === 'exportExcel' && !p.visuals.some(target => target.id === button.targetVisualId && target.type === 'table')) delete v.buttonAction;
      if (v.buttonAction?.kind === 'navigate' && !pages.has(v.buttonAction.pageId)) delete v.buttonAction;
      if (v.rowLink && !pages.has(v.rowLink.pageId)) delete v.rowLink;
      if (v.format?.flow?.link && !pages.has(v.format.flow.link))
        delete v.format.flow.link;
      if (v.cardTemplate)
        v.cardTemplate.blocks = v.cardTemplate.blocks.filter(
          (b) =>
            (b.action && b.action !== "page") ||
            !b.link?.pageId ||
            pages.has(b.link.pageId),
        );
    }
  return result;
}
export function scopedModel(
  model: ModelDoc,
  access: EffectiveAccess,
): ModelDoc {
  const safe = structuredClone(model);
  safe.tables = safe.tables.map((t) => ({
    ...t,
    columns: t.columns.filter(
      (c) => !deniedField(access, { table: t.id, column: c.name }),
    ),
  }));
  safe.relationships = safe.relationships.filter(
    (r) =>
      !deniedField(access, { table: r.fromTable, column: r.fromColumn }) &&
      !deniedField(access, { table: r.toTable, column: r.toColumn }),
  );
  safe.measures = safe.measures.filter(
    (m) =>
      !itemFields({ id: m.id, kind: "measure", measureId: m.id }, model).some(
        (f) => deniedField(access, f),
      ),
  );
  return safe;
}
/** 受限设计者只改自己可见的部分，隐藏组件及字段由服务端保留。 */
export function mergeScopedDoc(
  before: ReportDoc,
  input: ReportDoc,
  model: ModelDoc,
  access: EffectiveAccess,
): ReportDoc {
  const visible = scopedDoc(before, model, access),
    safe = scopedDoc(input, model, access),
    result = structuredClone(before);
  const visiblePages = new Set(visible.pages.map((p) => p.id));
  for (const page of input.pages)
    if (
      before.pages.some((p) => p.id === page.id) &&
      !visiblePages.has(page.id)
    )
      throw new Error("不能修改无权限页面");
  result.pages = before.pages.flatMap((original) => {
    if (!visiblePages.has(original.id)) return [original];
    const next = safe.pages.find((p) => p.id === original.id);
    if (!next) return [];
    const visibleIds = new Set(
      visible.pages.find((p) => p.id === original.id)!.visuals.map((v) => v.id),
    );
    for (const v of next.visuals)
      if (original.visuals.some((n) => n.id === v.id) && !visibleIds.has(v.id))
        throw new Error("不能修改无权限组件");
    const visuals = next.visuals.map((v) => {
      const old = original.visuals.find((n) => n.id === v.id);
      if (!old) return v;
      const oldSafe = visible.pages
        .find((p) => p.id === original.id)!
        .visuals.find((n) => n.id === v.id)!;
      const protectedIds = new Set(
        Object.values(old.wells)
          .flat()
          .filter(
            (i) =>
              !Object.values(oldSafe.wells)
                .flat()
                .some((n) => n.id === i.id),
          )
          .map((i) => i.id),
      );
      for (const [key, items] of Object.entries(old.wells))
        v.wells[key] = [
          ...(v.wells[key] ?? []),
          ...items.filter((i) => protectedIds.has(i.id)),
        ];
      if (old.cardTemplate && v.cardTemplate) {
        const safeBlockIds = new Set(
          oldSafe.cardTemplate?.blocks.map((b) => b.id),
        );
        v.cardTemplate.blocks.push(
          ...old.cardTemplate.blocks.filter((b) => !safeBlockIds.has(b.id)),
        );
      }
      return v;
    });
    visuals.push(...original.visuals.filter((v) => !visibleIds.has(v.id)));
    return [
      {
        ...next,
        visuals,
        filters: [
          ...next.filters,
          ...original.filters.filter((f) => deniedField(access, f.field)),
        ],
      },
    ];
  });
  result.pages.push(
    ...safe.pages.filter((p) => !before.pages.some((n) => n.id === p.id)),
  );
  result.theme = safe.theme;
  result.filters = [
    ...safe.filters,
    ...before.filters.filter((f) => deniedField(access, f.field)),
  ];
  return result;
}

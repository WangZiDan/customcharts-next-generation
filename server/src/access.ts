import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { config } from "./config.ts";
import {
  BOARD_ACTIONS,
  effectiveAccess,
  type AccessGroup,
  type BoardPolicy,
} from "../../shared/access.ts";
import { publishedDatasource, type StoredReport, type StoredUser } from "./store.ts";

const id = (s: unknown) => {
  if (typeof s !== "string" || !/^[-\w]+$/.test(s) || s.length > 100)
    throw new Error("权限标识格式不对");
  return s;
};
const ids = (v: unknown) => {
  if (!Array.isArray(v) || v.length > 5000) throw new Error("权限列表格式不对");
  return [...new Set(v.map(id))];
};
export function readPolicy(input: any): BoardPolicy {
  if (
    !input ||
    typeof input.enabled !== "boolean" ||
    !Number.isInteger(input.revision) ||
    input.revision < 0 ||
    !Array.isArray(input.grants) ||
    input.grants.length > 1000
  )
    throw new Error("看板权限格式不对");
  return {
    reportId: id(input.reportId),
    revision: input.revision,
    enabled: input.enabled,
    grants: input.grants.map((g: any) => {
      if (
        !g ||
        !["group", "user"].includes(g.subject) ||
        !Array.isArray(g.actions) ||
        g.actions.some((a: any) => !BOARD_ACTIONS.includes(a)) ||
        !Array.isArray(g.deniedFields) ||
        !Array.isArray(g.filters)
      )
        throw new Error("授权规则格式不对");
      const field = (f: any) => {
        if (
          !f ||
          typeof f.column !== "string" ||
          !f.column ||
          f.column.length > 200
        )
          throw new Error("权限字段格式不对");
        return { table: id(f.table), column: f.column };
      };
      const filters = g.filters.map((f: any, i: number) => {
        if (
          !f ||
          ![
            "eq",
            "ne",
            "in",
            "notIn",
            "gt",
            "gte",
            "lt",
            "lte",
            "contains",
            "startsWith",
            "isNull",
            "notNull",
            "between",
          ].includes(f.op) ||
          !Array.isArray(f.values) ||
          f.values.length > 10000 ||
          f.values.some(
            (v: any) =>
              v !== null && !["string", "number", "boolean"].includes(typeof v),
          )
        )
          throw new Error("数据范围格式不对");
        return {
          id: `_acl_${id(g.id)}_${i}`,
          field: field(f.field),
          op: f.op,
          values: f.values,
        };
      });
      return {
        id: id(g.id),
        subject: g.subject,
        subjectId: id(g.subjectId),
        actions: [...new Set(g.actions)] as any,
        pageIds: g.pageIds === null ? null : ids(g.pageIds),
        visualIds: g.visualIds === null ? null : ids(g.visualIds),
        hiddenBlockIds: ids(g.hiddenBlockIds ?? []),
        deniedFields: g.deniedFields.map(field),
        filters,
      };
    }),
  };
}
export class AccessStore {
  private db: DatabaseSync;
  constructor(file = join(config.dataDir, "access.db")) {
    this.db = new DatabaseSync(file);
    this.db.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS access_groups(id TEXT PRIMARY KEY,doc TEXT NOT NULL); CREATE TABLE IF NOT EXISTS board_policies(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,doc TEXT NOT NULL); CREATE TABLE IF NOT EXISTS account_homes(user_id TEXT PRIMARY KEY,report_id TEXT);",
    );
  }
  groups(): AccessGroup[] {
    return (
      this.db.prepare("SELECT doc FROM access_groups ORDER BY rowid").all() as {
        doc: string;
      }[]
    ).map((r) => JSON.parse(r.doc));
  }
  saveGroup(input: any): AccessGroup {
    if (
      !input ||
      typeof input.name !== "string" ||
      !input.name.trim() ||
      input.name.length > 100
    )
      throw new Error("请输入权限组名称");
    const group = {
      id: id(input.id),
      name: input.name.trim(),
      userIds: ids(input.userIds),
      homeReportId: input.homeReportId ? id(input.homeReportId) : null,
    };
    this.db
      .prepare(
        "INSERT INTO access_groups VALUES(?,?) ON CONFLICT(id) DO UPDATE SET doc=excluded.doc",
      )
      .run(group.id, JSON.stringify(group));
    return group;
  }
  deleteGroup(groupId: string) {
    this.db.prepare("DELETE FROM access_groups WHERE id=?").run(groupId);
  }
  policy(reportId: string): BoardPolicy | null {
    const r = this.db
      .prepare("SELECT doc FROM board_policies WHERE id=?")
      .get(reportId) as { doc: string } | undefined;
    return r ? JSON.parse(r.doc) : null;
  }
  hasManagedPolicies() {
    return (
      this.db.prepare("SELECT doc FROM board_policies").all() as {
        doc: string;
      }[]
    ).some((r) => JSON.parse(r.doc).enabled);
  }
  savePolicy(input: unknown) {
    const p = readPolicy(input);
    const old = this.policy(p.reportId);
    if ((old?.revision ?? 0) !== p.revision)
      throw new Error("权限已更新，请刷新后重试");
    p.revision++;
    this.db
      .prepare(
        "INSERT INTO board_policies VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,doc=excluded.doc",
      )
      .run(p.reportId, p.revision, JSON.stringify(p));
    return p;
  }
  saveAccountPolicies(
    policies: BoardPolicy[],
    home?: { userId: string; reportId: string | null },
  ) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const policy of policies) this.savePolicy(policy);
      if (home) this.setHome(home.userId, home.reportId);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  effective(user: StoredUser, r: StoredReport, mode: "draft" | "published" = "draft") {
    const published = mode === "published" ? r.published : null;
    const datasourceId = published ? publishedDatasource(r) : r.datasourceId;
    const model = published?.model ?? r.model;
    const a = effectiveAccess(
      user.id,
      user.role === "editor",
      this.groups(),
      this.policy(r.id),
      !!r.published &&
        (r.visibility === "all" || r.viewerIds.includes(user.id)),
      r.allowExport,
    );
    // Grants are still report-wide. Keep the conservative alias checks across
    // revisions of the same source, but never infer aliases across sources.
    const aliasModels = r.published && publishedDatasource(r) === r.datasourceId
      ? [r.model, r.published.model]
      : [model];
    for (const aliasModel of aliasModels) {
      for (const d of [...a.deniedFields]) {
        const table = aliasModel.tables.find((t) => t.id === d.table);
        if (table)
          for (const alias of aliasModel.tables.filter(
            (t) => t.schema === table.schema && t.name === table.name,
          )) {
            if (
              !a.deniedFields.some(
                (f) => f.table === alias.id && f.column === d.column,
              )
            )
              a.deniedFields.push({ table: alias.id, column: d.column });
          }
      }
    }
    if (datasourceId === "builtin_textile") {
      for (const d of [...a.deniedFields]) {
        const derived = ["lab_l", "lab_a", "lab_b", "lch_c", "lch_h"].includes(
          d.column,
        )
          ? [
              "delta_e00",
              "quality",
              "color",
              ...(["lab_a", "lab_b"].includes(d.column)
                ? ["lch_c", "lch_h"]
                : []),
            ]
          : [];
        for (const column of derived)
          if (
            !a.deniedFields.some(
              (f) => f.table === d.table && f.column === column,
            )
          )
            a.deniedFields.push({ table: d.table, column });
      }
      const keys = [
        [
          "orders.id",
          "lines.order_id",
          "samples.order_id",
          "measurements.order_id",
        ],
        [
          "lines.id",
          "batches.line_id",
          "samples.line_id",
          "measurements.line_id",
        ],
        ["batches.id", "samples.flow_id", "measurements.flow_id"],
        ["samples.id", "measurements.sample_id"],
      ];
      for (const d of [...a.deniedFields]) {
        const refs = ["id", "parent_id"].includes(d.column)
          ? []
          : model.tables
              .filter((t) => t.columns.some((c) => c.name === d.column))
              .map((t) => ({ table: t.id, column: d.column }));
        for (const cluster of keys)
          if (cluster.includes(`${d.table}.${d.column}`))
            refs.push(
              ...cluster.map((key) => {
                const [table, column] = key.split(".");
                return { table: table!, column: column! };
              }),
            );
        for (const f of refs)
          if (
            !a.deniedFields.some(
              (n) => n.table === f.table && n.column === f.column,
            )
          )
            a.deniedFields.push(f);
      }
    }
    return a;
  }
  canDesign(user: StoredUser, reports: StoredReport[]) {
    return (
      user.role === "editor" ||
      reports.some((r) => this.effective(user, r).actions.includes("design"))
    );
  }
  home(user: StoredUser) {
    const row = this.db
      .prepare("SELECT report_id FROM account_homes WHERE user_id=?")
      .get(user.id) as { report_id: string | null } | undefined;
    return (
      row?.report_id ??
      this.groups().find((g) => g.userIds.includes(user.id) && g.homeReportId)
        ?.homeReportId ??
      null
    );
  }
  setHome(userId: string, reportId: string | null) {
    this.db
      .prepare(
        "INSERT INTO account_homes VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET report_id=excluded.report_id",
      )
      .run(id(userId), reportId ? id(reportId) : null);
  }
  close() {
    this.db.close();
  }
}

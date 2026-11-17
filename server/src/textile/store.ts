import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import type { ColorMeasurement, TextileFlow } from "../../../shared/textile.ts";
import { config } from "../config.ts";
import { preserveHistory, readFlow, TextileError } from "./model.ts";
import { OrderRepository } from "./orders.ts";

/** 独立业务存储；测量和逐波长点落表，发布使用不可变快照。 */
export class TextileStore {
  private db: DatabaseSync;
  readonly orders: OrderRepository;
  constructor(file = join(config.dataDir, "textile.db")) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS textile_flows(id TEXT PRIMARY KEY, revision INTEGER NOT NULL, doc_json TEXT NOT NULL, published_json TEXT, published_at TEXT, published_revision INTEGER);
      CREATE TABLE IF NOT EXISTS textile_measurements(id TEXT PRIMARY KEY, flow_id TEXT NOT NULL REFERENCES textile_flows(id) ON DELETE CASCADE, sample_id TEXT,
        name TEXT NOT NULL, measured_at TEXT, lab_l REAL, lab_a REAL, lab_b REAL, lch_c REAL, lch_h REAL,
        device_brand TEXT, device_model TEXT, device_serial TEXT, conditions_json TEXT NOT NULL, source_json TEXT, record_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS textile_spectrum_points(measurement_id TEXT NOT NULL REFERENCES textile_measurements(id) ON DELETE CASCADE, wavelength_nm REAL NOT NULL, reflectance_percent REAL NOT NULL, PRIMARY KEY(measurement_id,wavelength_nm));
      CREATE TABLE IF NOT EXISTS textile_raw_spectrum_values(measurement_id TEXT NOT NULL REFERENCES textile_measurements(id) ON DELETE CASCADE, point_index INTEGER NOT NULL, reflectance_value REAL NOT NULL, wavelength_nm REAL, unit TEXT, PRIMARY KEY(measurement_id,point_index));
      CREATE TABLE IF NOT EXISTS textile_recipe_versions(id TEXT PRIMARY KEY, flow_id TEXT NOT NULL REFERENCES textile_flows(id) ON DELETE CASCADE, sample_id TEXT NOT NULL, created_at TEXT NOT NULL, record_json TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS textile_measurements_flow ON textile_measurements(flow_id);
      CREATE TABLE IF NOT EXISTS textile_publications(flow_id TEXT NOT NULL REFERENCES textile_flows(id), revision INTEGER NOT NULL, published_at TEXT NOT NULL, doc_json TEXT NOT NULL, PRIMARY KEY(flow_id,revision));
      INSERT OR IGNORE INTO textile_publications SELECT id,published_revision,published_at,published_json FROM textile_flows WHERE published_json IS NOT NULL;`);
    this.orders = new OrderRepository(this.db);
    this.orders.migrateLegacy(this.all());
  }
  all(): TextileFlow[] {
    return (
      this.db
        .prepare("SELECT id FROM textile_flows ORDER BY rowid DESC")
        .all() as { id: string }[]
    ).map((r) => this.get(r.id)!);
  }
  get(id: string, published = false, revision?: number): TextileFlow | null {
    if (revision !== undefined) {
      const version = this.db
        .prepare(
          "SELECT doc_json FROM textile_publications WHERE flow_id=? AND revision=?",
        )
        .get(id, revision) as { doc_json: string } | undefined;
      return version ? JSON.parse(version.doc_json) : null;
    }
    const row = this.db
      .prepare("SELECT * FROM textile_flows WHERE id=?")
      .get(id) as
      | {
          doc_json: string;
          published_json: string | null;
          published_at: string | null;
          published_revision: number | null;
        }
      | undefined;
    if (!row || (published && !row.published_json)) return null;
    return {
      ...JSON.parse(published ? row.published_json! : row.doc_json),
      publishedAt: row.published_at,
      publishedRevision: row.published_revision,
    };
  }
  save(input: TextileFlow): TextileFlow {
    const f = readFlow(input);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const old = this.get(f.id);
      if (old ? old.revision !== f.revision : f.revision !== 0)
        throw new TextileError("流程已被更新，请重新打开后再修改", 409);
      if (old) preserveHistory(readFlow(old), f);
      const next: TextileFlow = {
        ...f,
        revision: f.revision + 1,
        updatedAt: new Date().toISOString(),
        publishedAt: old?.publishedAt ?? null,
        publishedRevision: old?.publishedRevision ?? null,
      };
      this.db
        .prepare(
          `INSERT INTO textile_flows(id,revision,doc_json) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,doc_json=excluded.doc_json`,
        )
        .run(f.id, next.revision, JSON.stringify(next));
      const putMeasurement = (m: ColorMeasurement, sampleId: string | null) => {
        const exists = this.db
          .prepare("SELECT flow_id FROM textile_measurements WHERE id=?")
          .get(m.id) as { flow_id: string } | undefined;
        if (exists && exists.flow_id !== f.id)
          throw new TextileError("测量标识已被其他流程使用");
        if (exists) return;
        this.db
          .prepare(
            "INSERT INTO textile_measurements VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          )
          .run(
            m.id,
            f.id,
            sampleId,
            m.name,
            m.measuredAt,
            m.lab.l,
            m.lab.a,
            m.lab.b,
            m.lab.c,
            m.lab.h,
            m.device.brand,
            m.device.model,
            m.device.serial,
            JSON.stringify(m.conditions),
            m.source ? JSON.stringify(m.source) : null,
            JSON.stringify(m),
          );
        const insert = this.db.prepare(
          "INSERT INTO textile_spectrum_points VALUES(?,?,?)",
        );
        for (const p of m.spectrum)
          insert.run(m.id, p.wavelength, p.reflectance);
        if (m.rawSpectralData) {
          const raw = m.rawSpectralData;
          const putRaw = this.db.prepare(
            "INSERT INTO textile_raw_spectrum_values VALUES(?,?,?,?,?)",
          );
          raw.reflectance.forEach((v, i) =>
            putRaw.run(
              m.id,
              i,
              v,
              raw.wavelengthStart !== null && raw.wavelengthInterval !== null
                ? raw.wavelengthStart + i * raw.wavelengthInterval
                : null,
              raw.unit,
            ),
          );
        }
      };
      for (const m of next.standards) putMeasurement(m, null);
      for (const sample of next.samples) {
        for (const m of sample.measurements) putMeasurement(m, sample.id);
        for (const r of sample.recipes) {
          const exists = this.db
            .prepare("SELECT flow_id FROM textile_recipe_versions WHERE id=?")
            .get(r.id) as { flow_id: string } | undefined;
          if (exists && exists.flow_id !== f.id)
            throw new TextileError("配方标识已被其他流程使用");
          if (!exists)
            this.db
              .prepare("INSERT INTO textile_recipe_versions VALUES(?,?,?,?,?)")
              .run(r.id, f.id, sample.id, r.createdAt, JSON.stringify(r));
        }
      }
      this.db.exec("COMMIT");
      return next;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  publish(
    id: string,
    revision: number,
    allowExport: boolean,
    visibility: "all" | "users",
    viewerIds: string[],
  ): TextileFlow {
    let flow = this.get(id);
    if (!flow) throw new TextileError("流程不存在", 404);
    if (flow.revision !== revision)
      throw new TextileError("流程已更新，请保存最新版本后发布", 409);
    // 只调整发布权限也形成新确认版本，不覆写已有历史。
    if (flow.publishedRevision === revision) flow = this.save(flow);
    const at = new Date().toISOString();
    const published = {
      ...flow,
      allowExport,
      visibility,
      viewerIds,
      publishedAt: at,
      publishedRevision: flow.revision,
    };
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          "UPDATE textile_flows SET published_json=?,published_at=?,published_revision=? WHERE id=?",
        )
        .run(JSON.stringify(published), at, flow.revision, id);
      this.db
        .prepare("INSERT INTO textile_publications VALUES(?,?,?,?)")
        .run(id, flow.revision, at, JSON.stringify(published));
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return this.get(id)!;
  }
  publications(id: string): { revision: number; publishedAt: string }[] {
    return this.db
      .prepare(
        "SELECT revision,published_at AS publishedAt FROM textile_publications WHERE flow_id=? ORDER BY revision DESC",
      )
      .all(id) as unknown as { revision: number; publishedAt: string }[];
  }
  close() {
    this.db.close();
  }
}
let instance: TextileStore | null = null;
export function getTextileStore() {
  return (instance ??= new TextileStore());
}
export function closeTextileStore() {
  instance?.close();
  instance = null;
}

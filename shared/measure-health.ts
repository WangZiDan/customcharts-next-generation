import type { FieldRef, MeasureDef, MeasureExpr, ModelDoc, Visual } from './types.ts';

/** Every aggregated field a computed measure reads, depth-first, without duplicates. */
export function measureLeafFields(expr: MeasureExpr | undefined): FieldRef[] {
  const out: FieldRef[] = [];
  const seen = new Set<string>();
  const pending: (MeasureExpr | undefined)[] = [expr];
  while (pending.length) {
    const e = pending.pop();
    if (!e || typeof e !== 'object') continue;
    if (e.t === 'agg' && e.field) {
      const key = `${e.field.table}\u0000${e.field.column}`;
      if (!seen.has(key)) { seen.add(key); out.push(e.field); }
    } else if (e.t === 'op') pending.push(e.b, e.a);
  }
  return out;
}

const fieldExists = (model: ModelDoc, f: FieldRef) =>
  !!model.tables.find(t => t.id === f.table)?.columns.some(c => c.name === f.column);

/** Fields inside a still-existing measure that are no longer in the model. */
export function missingMeasureFields(model: ModelDoc, measure: MeasureDef): FieldRef[] {
  return measureLeafFields(measure.expr).filter(f => !fieldExists(model, f));
}

export interface BrokenMeasure { measure: MeasureDef; fields: FieldRef[] }

/** Measures bound to this visual that still exist but reference fields missing from the model. */
export function brokenMeasuresOf(model: ModelDoc, visual: Visual): BrokenMeasure[] {
  const out: BrokenMeasure[] = [];
  const seen = new Set<string>();
  for (const items of Object.values(visual.wells ?? {}))
    for (const item of items ?? []) {
      if (item.kind !== 'measure' || !item.measureId || seen.has(item.measureId)) continue;
      seen.add(item.measureId);
      const measure = model.measures.find(m => m.id === item.measureId);
      const fields = measure ? missingMeasureFields(model, measure) : [];
      if (measure && fields.length) out.push({ measure, fields });
    }
  return out;
}

/** Measures that removing this table would delete: homed on it, or reading any of its fields. */
export function measuresUsingTable(model: ModelDoc, tableId: string): MeasureDef[] {
  return model.measures.filter(m => m.table === tableId || measureLeafFields(m.expr).some(f => f.table === tableId));
}

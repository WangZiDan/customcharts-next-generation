import { useEffect, useState } from "react";
import { Plus, Trash2, Upload } from "lucide-react";
import {
  emptyMeasurement,
  lch,
  parseSpectralTable,
  TEXTILE_STAGES,
  textileId,
  validateSpectrum,
  type ColorMeasurement,
  type RecipeVersion,
  type TextileFlow,
  type TextileSample,
} from "../../../shared/textile.ts";
import { api } from "../api.ts";
import {
  Button,
  Field,
  IconButton,
  Modal,
  Select,
  TextInput,
  toast,
} from "../ui.tsx";
import { textileApi, type SourceColor } from "./api.ts";

const numeric = (value: string) => (value.trim() === "" ? null : Number(value));
const NullNumber = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange(v: number | null): void;
}) => (
  <Field label={label}>
    <TextInput
      aria-label={label}
      type="number"
      step="any"
      value={value ?? ""}
      placeholder="未提供"
      onChange={(e) => onChange(numeric(e.target.value))}
    />
  </Field>
);

export function MeasurementDialog({
  title,
  initial,
  rawReflectance,
  wavelengthStart,
  onClose,
  onSave,
}: {
  title: string;
  initial?: ColorMeasurement;
  rawReflectance?: number[] | null;
  wavelengthStart?: number | null;
  onClose(): void;
  onSave(m: ColorMeasurement): void;
}) {
  const [m, setM] = useState<ColorMeasurement>(() =>
    initial
      ? {
          ...structuredClone(initial),
          id: textileId("measure"),
          recordedAt: new Date().toISOString(),
        }
      : emptyMeasurement(),
  );
  const [spectralText, setSpectralText] = useState(() =>
    m.spectrum.map((p) => `${p.wavelength},${p.reflectance}`).join("\n"),
  );
  const [unit, setUnit] = useState<"percent" | "fraction" | "unknown">(
    rawReflectance?.length || initial?.source ? "unknown" : "percent",
  );
  const [start, setStart] = useState<number | null>(wavelengthStart ?? null);
  const [step, setStep] = useState<number | null>(null);
  const [error, setError] = useState("");
  const derived = lch(m.lab);
  const save = () => {
    try {
      if (spectralText.trim() && unit === "unknown")
        throw new Error("请明确表格中的反射率单位");
      let spectrum = spectralText.trim()
        ? parseSpectralTable(
            spectralText,
            unit === "fraction" ? "fraction" : "percent",
          )
        : [];
      const rawSpectralData = rawReflectance?.length
        ? {
            reflectance: rawReflectance,
            wavelengthStart: start,
            wavelengthInterval: step,
            unit: unit === "unknown" ? null : unit,
          }
        : null;
      if (!spectrum.length && rawReflectance?.length) {
        if (start !== null && step !== null && step > 0 && unit !== "unknown")
          spectrum = validateSpectrum(
            rawReflectance.map((r, i) => ({
              wavelength: start + i * step,
              reflectance: r * (unit === "fraction" ? 100 : 1),
            })),
          );
      }
      if (Object.values(m.lab).some((v) => v !== null && !Number.isFinite(v)))
        throw new Error("LabCh 请输入有效数字或留空");
      if (m.displayColor && !/^#[a-f0-9]{6}$/i.test(m.displayColor))
        throw new Error("屏幕颜色请填写 #RRGGBB 或留空");
      onSave({
        ...m,
        name: m.name.trim() || "测量记录",
        lab: derived,
        spectrum,
        rawSpectralData,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "测量格式不对");
    }
  };
  return (
    <Modal
      title={title}
      width={920}
      onClose={onClose}
      footer={
        <>
          <span className="muted grow">
            新增独立记录，已有测量保留。未知信息可留空。
          </span>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" onClick={save}>
            保存测量
          </Button>
        </>
      }
    >
      {error && <div className="banner error">{error}</div>}
      <div className="textile-form-grid">
        <Field label="测量名称">
          <TextInput
            aria-label="测量名称"
            value={m.name}
            onChange={(e) => setM({ ...m, name: e.target.value })}
          />
        </Field>
        <Field label="测量时间">
          <TextInput
            aria-label="测量时间"
            type="datetime-local"
            value={
              m.measuredAt
                ? new Date(
                    new Date(m.measuredAt).getTime() -
                      new Date(m.measuredAt).getTimezoneOffset() * 60000,
                  )
                    .toISOString()
                    .slice(0, 16)
                : ""
            }
            onChange={(e) =>
              setM({
                ...m,
                measuredAt: e.target.value
                  ? new Date(e.target.value).toISOString()
                  : null,
              })
            }
          />
        </Field>
      </div>
      <div className="textile-lab-inputs">
        {(["l", "a", "b", "c", "h"] as const).map((k) => (
          <NullNumber
            key={k}
            label={{ l: "L*", a: "a*", b: "b*", c: "C*", h: "h°" }[k]}
            value={m.lab[k]}
            onChange={(v) => setM({ ...m, lab: { ...m.lab, [k]: v } })}
          />
        ))}
      </div>
      <p className="muted">
        C*、h° 留空时由 a*、b* 计算；不从 Lab 反造反射率。
      </p>
      <Field label="屏幕显示颜色" hint="仅作屏幕近似；没有提供 RGB 时可留空。">
        <div className="row">
          <input
            type="color"
            aria-label="选择显示颜色"
            value={m.displayColor || "#808080"}
            onChange={(e) => setM({ ...m, displayColor: e.target.value })}
          />
          <TextInput
            aria-label="屏幕显示颜色"
            value={m.displayColor ?? ""}
            placeholder="#RRGGBB（可留空）"
            onChange={(e) =>
              setM({ ...m, displayColor: e.target.value || null })
            }
          />
        </div>
      </Field>
      <h3>反射率光谱</h3>
      <div className="row">
        <Select
          value={unit}
          onChange={setUnit}
          options={[
            { value: "unknown", label: "反射率单位：未提供" },
            { value: "percent", label: "反射率单位：百分比 %" },
            { value: "fraction", label: "反射率单位：比例 0–1" },
          ]}
        />
        <label className="btn btn-default btn-sm">
          <Upload size={14} />
          导入 CSV / TSV
          <input
            hidden
            type="file"
            accept=".csv,.tsv,.txt"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                if (file.size > 1_000_000)
                  return setError("光谱文件不能超过1MB");
                setSpectralText(await file.text());
              }
            }}
          />
        </label>
      </div>
      {rawReflectance?.length ? (
        <div className="banner">
          原库包含 {rawReflectance.length}{" "}
          个反射率值。未知的波长或单位可先留空；原值完整保留，补齐前不能生成光谱
          QTX。
          <NullNumber label="波长起点 nm" value={start} onChange={setStart} />
          <NullNumber label="波长间隔 nm" value={step} onChange={setStep} />
        </div>
      ) : null}
      <textarea
        className="input spectral-input"
        aria-label="波长反射率表格"
        rows={6}
        value={spectralText}
        placeholder={"每行：波长(nm),反射率\n400,12.5\n410,13.8"}
        onChange={(e) => setSpectralText(e.target.value)}
      />
      <h3>设备与条件</h3>
      <div className="textile-form-grid">
        {(["brand", "model", "serial"] as const).map((k) => (
          <Field
            key={k}
            label={
              { brand: "仪器品牌", model: "仪器型号", serial: "仪器编号" }[k]
            }
          >
            <TextInput
              aria-label={
                { brand: "仪器品牌", model: "仪器型号", serial: "仪器编号" }[k]
              }
              value={m.device[k] ?? ""}
              placeholder="未提供"
              onChange={(e) =>
                setM({
                  ...m,
                  device: { ...m.device, [k]: e.target.value || null },
                })
              }
            />
          </Field>
        ))}
        {(
          [
            "illuminant",
            "observer",
            "geometry",
            "specular",
            "uv",
            "aperture",
            "backing",
          ] as const
        ).map((k) => (
          <Field
            key={k}
            label={
              {
                illuminant: "计算光源",
                observer: "标准观察者",
                geometry: "测量几何",
                specular: "SCI / SCE",
                uv: "UV 条件",
                aperture: "测量孔径",
                backing: "衬底／折叠",
              }[k]
            }
          >
            <TextInput
              aria-label={
                {
                  illuminant: "计算光源",
                  observer: "标准观察者",
                  geometry: "测量几何",
                  specular: "SCI / SCE",
                  uv: "UV 条件",
                  aperture: "测量孔径",
                  backing: "衬底／折叠",
                }[k]
              }
              value={m.conditions[k] ?? ""}
              placeholder={
                {
                  illuminant: "如 D65",
                  observer: "如 10°",
                  geometry: "如 d/8",
                  specular: "如 SCI",
                  uv: "未提供",
                  aperture: "如 MAV",
                  backing: "未提供",
                }[k]
              }
              onChange={(e) =>
                setM({
                  ...m,
                  conditions: { ...m.conditions, [k]: e.target.value || null },
                })
              }
            />
          </Field>
        ))}
      </div>
      <Field label="条件原文／备注">
        <textarea
          className="input"
          aria-label="测色条件备注"
          rows={2}
          value={m.conditions.notes ?? ""}
          onChange={(e) =>
            setM({
              ...m,
              conditions: { ...m.conditions, notes: e.target.value || null },
            })
          }
        />
      </Field>
      {m.source && (
        <p className="muted">
          来源：{m.source.table} · {m.source.key}（只读快照）
        </p>
      )}
    </Modal>
  );
}

export function SampleDialog({
  flow,
  parent,
  onSave,
  onClose,
}: {
  flow: TextileFlow;
  parent?: TextileSample;
  onSave(s: TextileSample): void;
  onClose(): void;
}) {
  const index = parent
    ? Math.min(
        TEXTILE_STAGES.indexOf(parent.stage) + 1,
        TEXTILE_STAGES.length - 1,
      )
    : 0;
  const [stage, setStage] = useState(TEXTILE_STAGES[index]!);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState(parent?.id ?? "");
  return (
    <Modal
      title={parent ? "添加下游样本／分支" : "新增样本"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button
            variant="primary"
            onClick={() => {
              onSave({
                id: textileId("sample"),
                name: name.trim() || stage,
                stage,
                parentId: parentId || null,
                adopted: true,
                measurements: [],
                activeMeasurementId: null,
                recipes: [],
                activeRecipeId: null,
                note: "",
              });
              onClose();
            }}
          >
            添加样本
          </Button>
        </>
      }
    >
      <Field label="样本名称">
        <TextInput
          aria-label="样本名称"
          value={name}
          placeholder="如：复样 B / 头缸方案 02"
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label="所属阶段">
        <Select
          value={stage}
          onChange={setStage}
          options={TEXTILE_STAGES.map((s) => ({ value: s, label: s }))}
        />
      </Field>
      <Field label="来源样本">
        <Select
          value={parentId}
          onChange={setParentId}
          options={[
            { value: "", label: "无来源（起点）" },
            ...flow.samples
              .filter(
                (s) =>
                  TEXTILE_STAGES.indexOf(s.stage) <=
                  TEXTILE_STAGES.indexOf(stage),
              )
              .map((s) => ({ value: s.id, label: `${s.stage} · ${s.name}` })),
          ]}
        />
      </Field>
    </Modal>
  );
}

export function RecipeDialog({
  initial,
  onSave,
  onClose,
}: {
  initial: RecipeVersion | null;
  onSave(r: RecipeVersion): void;
  onClose(): void;
}) {
  const [r, setR] = useState<RecipeVersion>(() => ({
    id: textileId("recipe"),
    name: "新配方版本",
    createdAt: new Date().toISOString(),
    items: initial ? structuredClone(initial.items) : [],
    note: "",
  }));
  return (
    <Modal
      title="新增配方版本"
      width={740}
      onClose={onClose}
      footer={
        <>
          <span className="muted grow">保存为新版本，原配方保留。</span>
          <Button onClick={onClose}>取消</Button>
          <Button
            variant="primary"
            onClick={() => {
              if (
                r.items.some(
                  (i) =>
                    !i.name.trim() ||
                    !Number.isFinite(i.amount ?? 0) ||
                    (i.amount ?? 0) < 0,
                )
              )
                return toast("请填写原料名称及有效用量", "error");
              onSave(r);
              onClose();
            }}
          >
            保存配方
          </Button>
        </>
      }
    >
      <Field label="版本名称">
        <TextInput
          aria-label="配方版本名称"
          value={r.name}
          onChange={(e) => setR({ ...r, name: e.target.value })}
        />
      </Field>
      <div className="recipe-edit">
        <div>原料名称</div>
        <div>用量</div>
        <div>单位</div>
        <div />
        {r.items.map((item, i) => {
          const patch = (p: Partial<typeof item>) =>
            setR({
              ...r,
              items: r.items.map((x, j) => (j === i ? { ...x, ...p } : x)),
            });
          return (
            <div className="recipe-edit-row" key={item.id}>
              <TextInput
                aria-label={`原料${i + 1}`}
                value={item.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
              <TextInput
                aria-label={`用量${i + 1}`}
                type="number"
                step="any"
                value={item.amount ?? ""}
                onChange={(e) => patch({ amount: numeric(e.target.value) })}
              />
              <TextInput
                aria-label={`单位${i + 1}`}
                value={item.unit}
                placeholder="如 % owf / g/L / kg"
                onChange={(e) => patch({ unit: e.target.value })}
              />
              <IconButton
                label="移除原料"
                onClick={() =>
                  setR({ ...r, items: r.items.filter((x) => x.id !== item.id) })
                }
              >
                <Trash2 size={14} />
              </IconButton>
            </div>
          );
        })}
      </div>
      <Button
        size="sm"
        icon={<Plus size={14} />}
        onClick={() =>
          setR({
            ...r,
            items: [
              ...r.items,
              { id: textileId("item"), name: "", amount: null, unit: "" },
            ],
          })
        }
      >
        添加原料
      </Button>
      <Field label="配方说明">
        <textarea
          className="input"
          aria-label="配方说明"
          rows={3}
          value={r.note}
          onChange={(e) => setR({ ...r, note: e.target.value })}
        />
      </Field>
    </Modal>
  );
}

export function SourcePicker({
  onPick,
  onClose,
}: {
  onPick(c: SourceColor): void;
  onClose(): void;
}) {
  const [sources, setSources] = useState<{ id: string; name: string }[]>([]);
  const [source, setSource] = useState("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<SourceColor[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api.dataSources().then(
      (s) => {
        setSources(s);
        setSource(s[0]?.id ?? "");
      },
      (e) => setError(e.message),
    );
  }, []);
  const search = async () => {
    if (!source) return;
    setBusy(true);
    setError("");
    try {
      setItems(await textileApi.sourceColors(source, q));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="从业务库读取色样" width={760} onClose={onClose}>
      <div className="row">
        <Select
          value={source}
          onChange={setSource}
          options={sources.map((s) => ({ value: s.id, label: s.name }))}
        />
        <TextInput
          aria-label="搜索色样"
          value={q}
          placeholder="色号或色名"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void search();
          }}
        />
        <Button loading={busy} disabled={!source} onClick={() => void search()}>
          搜索
        </Button>
      </div>
      <p className="muted">
        读取现有色样；导入后保存独立测量快照。所属阶段和来源关系由你选择。
      </p>
      {error && <div className="banner error">{error}</div>}
      <div className="source-color-list">
        {items.map((c) => (
          <button
            type="button"
            key={c.key}
            onClick={() => {
              onPick(c);
              onClose();
            }}
          >
            <i style={{ background: c.measurement.displayColor ?? "#ddd" }} />
            <span>
              <b>{c.name}</b>
              <small>
                {c.colorNumber || "未提供色号"} ·{" "}
                {c.measurement.spectrum.length || c.rawReflectance?.length || 0}{" "}
                个光谱点
              </small>
            </span>
            <span>选择</span>
          </button>
        ))}
      </div>
      {!items.length && !busy && !error && (
        <div className="pane-empty">选择数据源后搜索色号或色名。</div>
      )}
    </Modal>
  );
}

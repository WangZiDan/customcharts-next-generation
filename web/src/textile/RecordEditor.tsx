import { useEffect, useState } from "react";
import { TEXTILE_STAGES, parseSpectralTable } from "../../../shared/textile.ts";
import { call } from "../api.ts";
import {
  Button,
  Checkbox,
  Field,
  Modal,
  Select,
  Spinner,
  TextInput,
  toast,
} from "../ui.tsx";
const LABELS: Record<string, string> = {
  lab_l: "L*",
  lab_a: "a*",
  lab_b: "b*",
  lch_c: "C*",
  lch_h: "h°",
  color: "屏幕显示颜色 #RRGGBB",
  device_brand: "设备品牌",
  device_model: "设备型号",
  device_serial: "设备编号",
  illuminant: "光源",
  observer: "观察者",
  geometry: "测量几何",
  specular: "SCI／SCE",
  uv: "UV 条件",
  aperture: "孔径",
  backing: "衬底",
  condition_notes: "测量条件备注",
  measured_at: "测量时间（ISO 格式）",
};
const NUMERIC = ["lab_l", "lab_a", "lab_b", "lch_c", "lch_h"];
interface RecordInfo {
  sampleId: string;
  revision: number;
  confirmedRevision: number;
  hasDraft: boolean;
  fields: Record<string, any>;
  allowedFields: string[];
}
export function RecordEditor({
  reportId,
  sampleId,
  onClose,
  onSaved,
}: {
  reportId: string;
  sampleId: string;
  onClose(): void;
  onSaved(): void;
}) {
  const [info, setInfo] = useState<RecordInfo | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [name, setName] = useState(""),
    [stage, setStage] = useState(""),
    [adopted, setAdopted] = useState(false),
    [addMeasurement, setAddMeasurement] = useState(false),
    [values, setValues] = useState<Record<string, string>>({}),
    [spectrum, setSpectrum] = useState(""),
    [addRecipe, setAddRecipe] = useState(false),
    [recipeName, setRecipeName] = useState(""),
    [recipeItems, setRecipeItems] = useState<
      { name: string; amount: number | null; unit: string }[]
    >([]);
  useEffect(() => {
    call<RecordInfo>(
      "GET",
      `/api/reports/${reportId}/records/${sampleId}`,
    ).then(
      (r) => {
        setInfo(r);
        setName(r.fields.name ?? "");
        setStage(r.fields.stage ?? "");
        setAdopted(!!r.fields.adopted);
        setRecipeItems(
          (r.fields.recipe ?? []).map((i: any) => ({
            name: i.name ?? "",
            amount: i.amount ?? null,
            unit: i.unit ?? "",
          })),
        );
      },
      (e) => setError(e.message),
    );
  }, [reportId, sampleId]);
  const allowed = (k: string) => !!info?.allowedFields.includes(k);
  const save = async () => {
    setBusy(true);
    try {
      const body: any = { revision: info!.revision };
      if (allowed("name")) body.name = name;
      if (allowed("stage")) body.stage = stage;
      if (allowed("adopted")) body.adopted = adopted;
      if (addMeasurement) {
        body.measurement = Object.fromEntries(
          Object.entries(values).map(([k, v]) => [
            k,
            v === "" ? null : NUMERIC.includes(k) ? Number(v) : v,
          ]),
        );
        if (allowed("spectrum"))
          body.measurement.spectrum = spectrum.trim()
            ? parseSpectralTable(spectrum, "percent")
            : [];
      }
      if (addRecipe) {
        body.recipe = { name: recipeName || "配方新版本", items: recipeItems };
      }
      await call("POST", `/api/reports/${reportId}/records/${sampleId}`, body);
      toast("已确认保存，历史版本保留", "success");
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="维护样本记录"
      width={820}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>关闭</Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!info || info.hasDraft}
            onClick={() => void save()}
          >
            确认保存
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className="order-error">
          {error}
        </p>
      )}
      {!info ? (
        <Spinner />
      ) : (
        <>
          {info.hasDraft && (
            <p className="order-error">
              该批次有未确认的修改，请先处理原有草稿。
            </p>
          )}
          <p className="muted">
            维护已授权的字段；新增测量和配方另存为新版本，确认后更新看板。
          </p>
          <div className="order-form-grid">
            {allowed("name") && (
              <Field label="样本名称">
                <TextInput
                  aria-label="维护样本名称"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
            )}
            {allowed("stage") && (
              <Field label="阶段">
                <Select
                  value={stage}
                  onChange={setStage}
                  options={TEXTILE_STAGES.map((s) => ({ value: s, label: s }))}
                />
              </Field>
            )}
          </div>
          {allowed("adopted") && (
            <Checkbox checked={adopted} onChange={setAdopted}>
              采用此方案
            </Checkbox>
          )}
          <div className="access-section">
            <Checkbox checked={addMeasurement} onChange={setAddMeasurement}>
              新增测量版本
            </Checkbox>
            {addMeasurement && (
              <>
                <p className="muted">
                  未知项留空。反射率按百分比填写，不自动补波长。
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    setValues(
                      Object.fromEntries(
                        Object.keys(LABELS)
                          .filter(allowed)
                          .map((k) => [
                            k,
                            info.fields[k] == null
                              ? ""
                              : String(info.fields[k]),
                          ]),
                      ),
                    );
                    if (allowed("spectrum"))
                      setSpectrum(
                        (info.fields.spectrum ?? [])
                          .map((p: any) => `${p.wavelength},${p.reflectance}`)
                          .join("\n"),
                      );
                  }}
                >
                  复制当前测量后修改
                </Button>
                <div className="order-form-grid">
                  {Object.entries(LABELS)
                    .filter(([k]) => allowed(k))
                    .map(([key, label]) => (
                      <Field key={key} label={label}>
                        <TextInput
                          aria-label={`新测量${label}`}
                          type={NUMERIC.includes(key) ? "number" : "text"}
                          step="any"
                          value={values[key] ?? ""}
                          onChange={(e) =>
                            setValues((v) => ({ ...v, [key]: e.target.value }))
                          }
                        />
                      </Field>
                    ))}
                </div>
                {allowed("spectrum") && (
                  <Field label="波长 nm，反射率 %R（每行两个数）">
                    <textarea
                      className="input"
                      aria-label="新测量光谱"
                      rows={8}
                      value={spectrum}
                      onChange={(e) => setSpectrum(e.target.value)}
                    />
                  </Field>
                )}
              </>
            )}
          </div>
          {allowed("recipe") && allowed("recipe_name") && (
            <div className="access-section">
              <Checkbox checked={addRecipe} onChange={setAddRecipe}>
                新增配方版本
              </Checkbox>
              {addRecipe && (
                <>
                  <Field label="配方版本名称">
                    <TextInput
                      aria-label="新配方名称"
                      value={recipeName}
                      onChange={(e) => setRecipeName(e.target.value)}
                    />
                  </Field>
                  <Field label="配方明细">
                    <p className="muted">
                      以下为当前明细，可修改后另存为新版本。
                    </p>
                    <table className="order-table">
                      <thead>
                        <tr>
                          <th>原料</th>
                          <th>用量</th>
                          <th>单位</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {recipeItems.map((item, i) => (
                          <tr key={i}>
                            <td>
                              <TextInput
                                aria-label={`原料${i + 1}`}
                                value={item.name}
                                onChange={(e) =>
                                  setRecipeItems((old) =>
                                    old.map((n, j) =>
                                      j === i
                                        ? { ...n, name: e.target.value }
                                        : n,
                                    ),
                                  )
                                }
                              />
                            </td>
                            <td>
                              <TextInput
                                aria-label={`用量${i + 1}`}
                                type="number"
                                min="0"
                                step="any"
                                value={item.amount ?? ""}
                                onChange={(e) =>
                                  setRecipeItems((old) =>
                                    old.map((n, j) =>
                                      j === i
                                        ? {
                                            ...n,
                                            amount:
                                              e.target.value === ""
                                                ? null
                                                : Number(e.target.value),
                                          }
                                        : n,
                                    ),
                                  )
                                }
                              />
                            </td>
                            <td>
                              <TextInput
                                aria-label={`单位${i + 1}`}
                                value={item.unit}
                                onChange={(e) =>
                                  setRecipeItems((old) =>
                                    old.map((n, j) =>
                                      j === i
                                        ? { ...n, unit: e.target.value }
                                        : n,
                                    ),
                                  )
                                }
                              />
                            </td>
                            <td>
                              <Button
                                size="sm"
                                onClick={() =>
                                  setRecipeItems((old) =>
                                    old.filter((_, j) => j !== i),
                                  )
                                }
                              >
                                移除
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <Button
                      size="sm"
                      onClick={() =>
                        setRecipeItems((old) => [
                          ...old,
                          { name: "", amount: null, unit: "" },
                        ])
                      }
                    >
                      添加原料
                    </Button>
                  </Field>
                </>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

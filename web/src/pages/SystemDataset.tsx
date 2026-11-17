import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type {
  ModelTable,
  ReportSummary,
  SystemDataset,
} from "../../../shared/types.ts";
import { api } from "../api.ts";
import { Button, Checkbox, Field, Modal, Spinner, TextInput, confirmDialog } from "../ui.tsx";

import { datasetTabTarget } from "./dataset-tabs.ts";

export function SystemDatasetDialog({
  id,
  onClose,
  onSaved,
}: {
  id: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const navigate = useNavigate();
  const tabsId = useId();
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const [baseline, setBaseline] = useState("");
  const [query, setQuery] = useState("");
  const [visibility, setVisibility] = useState("all");
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState<SystemDataset | null>(null);
  const [tableId, setTableId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reports, setReports] = useState<ReportSummary[] | null>(null);
  const [reportsError, setReportsError] = useState("");
  useEffect(() => {
    let cancelled = false;
    setError(""); setReportsError("");
    api.systemDataset(id).then(
      (data) => {
        if (cancelled) return;
        setDraft(data);
        setBaseline(JSON.stringify(data));
        setTableId(data.model.tables[0]?.id ?? "");
      },
      (e) => !cancelled && setError(e.message),
    );
    api.reports().then(
      (data) =>
        !cancelled && setReports(data.filter((r) => r.datasourceId === id)),
      (e) => !cancelled && setReportsError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [id, retry]);
  const table = draft?.model.tables.find((t) => t.id === tableId);
  const patchTable = (change: (table: ModelTable) => void) =>
    setDraft((current) => {
      if (!current) return current;
      const next = structuredClone(current);
      const found = next.model.tables.find((t) => t.id === tableId);
      if (found) change(found);
      return next;
    });
  const canLeave = async () => !draft || JSON.stringify(draft) === baseline || await confirmDialog({ title: "放弃未保存的配置？", body: "当前字段与默认模型修改尚未保存。", okText: "放弃修改" });
  const close = async () => { if (!saving && await canLeave()) onClose(); };
  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError("");
    try {
      await api.saveSystemDataset(id, {
        name: draft.name,
        model: draft.model,
        revision: draft.revision,
      });
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      title="系统数据集 · 配置与字段"
      width={1060}
      onClose={() => void close()}
      footer={
        <>
          <span className="grow" />
          <span className="muted">{draft && JSON.stringify(draft) !== baseline ? "有未保存的修改" : "配置已同步"}</span>
          <Button disabled={saving} onClick={() => void close()}>取消</Button>
          <Button
            variant="primary"
            loading={saving}
            disabled={!draft?.name.trim()}
            onClick={save}
          >
            保存配置
          </Button>
        </>
      }
    >
      {error && (
        <div className="banner error" role="alert">
          {error}
          {!draft && <Button size="sm" onClick={() => setRetry(r => r + 1)}>重新加载</Button>}
        </div>
      )}
      {!draft ? (
        !error && <Spinner />
      ) : (
        <>
          <div className="next-dataset-overview"><div><strong>{draft.model.tables.length}</strong><small>默认模型中的表</small></div><div><strong>{draft.model.tables.reduce((n, t) => n + t.columns.length, 0)}</strong><small>可配置字段</small></div></div>
          <Field label="数据集名称">
            <TextInput
              aria-label="数据集名称"
              value={draft.name}
              maxLength={120}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <p className="muted">
            管理员可以配置数据集和默认模型。以下表、字段设置用于新建看板；已有看板可在各自的「模型」视图中修改。隐藏只影响字段列表，访问限制请在看板权限中设置。
          </p>
          <details>
            <summary>已有看板的模型与字段</summary>
            {reportsError && <p role="alert">{reportsError}</p>}
            {!reports && !reportsError && <Spinner />}
            {reports?.length === 0 && (
              <p className="muted">还没有使用此数据集的看板。</p>
            )}
            <div className="system-dataset-reports">
              {reports?.map((report) => (
                <Link key={report.id} to={`/edit/${report.id}?view=model`} onClick={e => { e.preventDefault(); void canLeave().then(leave => { if (leave) navigate(`/edit/${report.id}?view=model`); }); }}>
                  {report.name} · 管理模型
                </Link>
              ))}
            </div>
            <p className="muted">
              进入已有看板会离开当前配置，请先保存需要保留的修改。
            </p>
          </details>
          <div
            className="system-dataset-tabs"
            role="tablist"
            aria-label="数据集中的表"
            aria-orientation="horizontal"
          >
            {draft.model.tables.map((t, index) => (
              <button
                type="button"
                role="tab"
                key={t.id}
                ref={node => { tabButtons.current[index] = node; }}
                id={`${tabsId}-tab-${index}`}
                aria-controls={`${tabsId}-panel`}
                tabIndex={t.id === tableId ? 0 : -1}
                aria-selected={t.id === tableId}
                onKeyDown={event => {
                  const next = datasetTabTarget(event.key, index, draft.model.tables.length);
                  if (next === null) return;
                  event.preventDefault();
                  setTableId(draft.model.tables[next]!.id);
                  tabButtons.current[next]?.focus();
                }}
                onClick={() => setTableId(t.id)}
              >
                {t.label || t.name}
              </button>
            ))}
          </div>
          {table && (
            <section role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-tab-${draft.model.tables.findIndex(t=>t.id===tableId)}`}>
              <div className="dictionary-head">
                <Field label="表的显示名">
                  <TextInput
                    aria-label="表的显示名"
                    value={table.label ?? ""}
                    maxLength={120}
                    placeholder={table.name}
                    onChange={(e) =>
                      patchTable((t) => {
                        t.label = e.target.value || undefined;
                      })
                    }
                  />
                </Field>
                <Field label="表的说明">
                  <textarea
                    className="input"
                    aria-label="表的说明"
                    rows={2}
                    maxLength={2000}
                    value={table.description ?? ""}
                    onChange={(e) =>
                      patchTable((t) => {
                        t.description = e.target.value || undefined;
                      })
                    }
                  />
                </Field>
              </div>
              <p className="muted">
                {table.schema}.{table.name} · {table.columns.length} 个字段
              </p>
              <div className="next-dataset-toolbar"><TextInput aria-label="搜索数据集字段" placeholder="按字段名称、显示名或说明搜索" value={query} onChange={e => setQuery(e.target.value)} /><select className="input" aria-label="字段可见性" value={visibility} onChange={e => setVisibility(e.target.value)}><option value="all">全部字段</option><option value="visible">默认可见</option><option value="hidden">默认隐藏</option><option value="unlabeled">未设置显示名</option></select><span>{table.columns.filter(c => c.hidden).length} 个隐藏</span></div>
              <div className="dictionary-grid system-dataset-fields">
                <table>
                  <thead>
                    <tr>
                      <th>字段原名／类型</th>
                      <th>显示名</th>
                      <th>说明</th>
                      <th>默认隐藏</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.columns.filter(c => `${c.name} ${c.label ?? ""} ${c.description ?? ""}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()) && (visibility === "all" || visibility === "hidden" && c.hidden || visibility === "visible" && !c.hidden || visibility === "unlabeled" && !c.label?.trim())).map((column) => (
                      <tr key={column.name}>
                        <td>
                          <b>{column.name}</b>
                          <small className="raw-name">{column.dbType}</small>
                        </td>
                        <td>
                          <TextInput
                            aria-label={`${column.name}显示名`}
                            maxLength={120}
                            value={column.label ?? ""}
                            placeholder={column.name}
                            onChange={(e) =>
                              patchTable((t) => {
                                t.columns.find(
                                  (c) => c.name === column.name,
                                )!.label = e.target.value || undefined;
                              })
                            }
                          />
                        </td>
                        <td>
                          <textarea
                            className="input"
                            aria-label={`${column.name}说明`}
                            rows={2}
                            maxLength={2000}
                            value={column.description ?? ""}
                            onChange={(e) =>
                              patchTable((t) => {
                                t.columns.find(
                                  (c) => c.name === column.name,
                                )!.description = e.target.value || undefined;
                              })
                            }
                          />
                        </td>
                        <td>
                          <Checkbox
                            checked={!!column.hidden}
                            onChange={(hidden) =>
                              patchTable((t) => {
                                t.columns.find(
                                  (c) => c.name === column.name,
                                )!.hidden = hidden || undefined;
                              })
                            }
                          >
                            <span className="sr-only">隐藏 {column.name}</span>
                          </Checkbox>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </Modal>
  );
}

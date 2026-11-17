import { useEffect, useState } from "react";
import { Plus, Trash2, Users } from "lucide-react";
import {
  ACTION_LABELS,
  type AccessGroup,
  type BoardGrant,
  type BoardPolicy,
} from "../../../shared/access.ts";
import type {
  Cell,
  ModelDoc,
  ReportDoc,
  ReportSummary,
  User,
} from "../../../shared/types.ts";
import { api, call } from "../api.ts";
import {
  Button,
  Checkbox,
  Empty,
  Field,
  IconButton,
  Modal,
  Select,
  Spinner,
  TextInput,
  confirmDialog,
  toast,
} from "../ui.tsx";
import "../styles/access.css";
import { DISPLAY_ACTIONS } from "../../../shared/account-access.ts";
const id = () => `acl_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
export const accessApi = {
  account: (userId: string) =>
    call<import("../../../shared/account-access.ts").AccountAccess>(
      "GET",
      `/api/access/accounts/${userId}`,
    ),
  saveAccount: (
    userId: string,
    input: import("../../../shared/account-access.ts").AccountAccessInput,
  ) =>
    call<import("../../../shared/account-access.ts").AccountAccess>(
      "PUT",
      `/api/access/accounts/${userId}`,
      input,
    ),
  groups: () => call<AccessGroup[]>("GET", "/api/access/groups"),
  saveGroup: (g: AccessGroup) =>
    call<AccessGroup>("PUT", `/api/access/groups/${g.id}`, g),
  deleteGroup: (id: string) => call("DELETE", `/api/access/groups/${id}`),
  policy: (id: string, explicit = false) =>
    call<BoardPolicy>(
      "GET",
      `/api/reports/${id}/access${explicit ? "?explicit=true" : ""}`,
    ),
  savePolicy: (p: BoardPolicy) =>
    call<BoardPolicy>("PUT", `/api/reports/${p.reportId}/access`, p),
  home: (userId: string, reportId: string | null) =>
    call("PUT", `/api/access/home/${userId}`, { reportId }),
  homes: () => call<Record<string, string | null>>("GET", "/api/access/homes"),
};
export function AccessGroups() {
  const [groups, setGroups] = useState<AccessGroup[] | null>(null),
    [users, setUsers] = useState<User[]>([]),
    [reports, setReports] = useState<ReportSummary[]>([]),
    [editing, setEditing] = useState<AccessGroup | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const load = async () => {
    try {
      const [g, u, r] = await Promise.all([
        accessApi.groups(),
        api.users(),
        api.reports(),
      ]);
      setGroups(g);
      setUsers(u);
      setReports(r);
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>权限组</h1>
          <p>按工作分组分配看板、操作和数据范围。</p>
        </div>
        <Button
          variant="primary"
          icon={<Plus size={14} />}
          onClick={() =>
            setEditing({ id: id(), name: "", userIds: [], homeReportId: null })
          }
        >
          新建权限组
        </Button>
      </div>
      {error && (
        <p role="alert">
          {error}
          <Button onClick={() => void load()}>重试</Button>
        </p>
      )}
      {!groups ? (
        <Spinner />
      ) : !groups.length ? (
        <Empty icon={<Users size={24} />} title="还没有权限组">
          创建权限组，添加成员后，在看板的“权限分配”中授权。
        </Empty>
      ) : (
        <div className="access-group-grid">
          {groups.map((g) => (
            <div className="access-group-card" key={g.id}>
              <h3>{g.name}</h3>
              <p>
                {g.userIds.length} 位成员 · 默认看板：
                {reports.find((r) => r.id === g.homeReportId)?.name ?? "未设置"}
              </p>
              <div className="row">
                <Button
                  size="sm"
                  onClick={() => setEditing(structuredClone(g))}
                >
                  编辑
                </Button>
                <Button
                  size="sm"
                  onClick={async () => {
                    if (
                      !(await confirmDialog({
                        title: "删除权限组？",
                        body: "通过此组获得的权限会立即失效。",
                        okText: "删除",
                        danger: true,
                      }))
                    )
                      return;
                    try {
                      await accessApi.deleteGroup(g.id);
                      void load();
                    } catch (e: any) {
                      toast(e.message, "error");
                    }
                  }}
                >
                  删除
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <Modal
          title="编辑权限组"
          width={620}
          onClose={() => setEditing(null)}
          footer={
            <>
              <Button onClick={() => setEditing(null)}>取消</Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!editing.name.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await accessApi.saveGroup(editing);
                    setEditing(null);
                    void load();
                  } catch (e: any) {
                    toast(e.message, "error");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                保存权限组
              </Button>
            </>
          }
        >
          <Field label="权限组名称">
            <TextInput
              aria-label="权限组名称"
              value={editing.name}
              onChange={(e) =>
                setEditing((g) => ({ ...g!, name: e.target.value }))
              }
            />
          </Field>
          <Field label="默认看板">
            <Select
              value={editing.homeReportId ?? ""}
              onChange={(homeReportId) =>
                setEditing((g) => ({
                  ...g!,
                  homeReportId: homeReportId || null,
                }))
              }
              options={[
                { value: "", label: "看板列表" },
                ...reports
                  .filter((r) => r.publishedAt)
                  .map((r) => ({ value: r.id, label: r.name })),
              ]}
            />
          </Field>
          <Field label="成员">
            <div className="access-check-list">
              {users
                .filter((u) => !u.disabled)
                .map((u) => (
                  <Checkbox
                    key={u.id}
                    checked={editing.userIds.includes(u.id)}
                    onChange={(yes) =>
                      setEditing((g) => ({
                        ...g!,
                        userIds: yes
                          ? [...g!.userIds, u.id]
                          : g!.userIds.filter((id) => id !== u.id),
                      }))
                    }
                  >
                    {u.displayName}
                    {u.role === "editor" ? "（管理员，拥有全部权限）" : ""}
                  </Checkbox>
                ))}
            </div>
          </Field>
        </Modal>
      )}
    </>
  );
}
export function BoardScopeDialog({
  reportId,
  model,
  doc,
  onClose,
  initialUserId,
}: {
  reportId: string;
  model: ModelDoc;
  doc: ReportDoc;
  onClose(): void;
  initialUserId?: string;
}) {
  const [policy, setPolicy] = useState<BoardPolicy | null>(null),
    [groups, setGroups] = useState<AccessGroup[]>([]),
    [users, setUsers] = useState<User[]>([]),
    [selected, setSelected] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    Promise.all([
      accessApi.policy(reportId, true),
      accessApi.groups(),
      api.users(),
    ]).then(
      ([p, g, u]) => {
        setPolicy(p);
        setGroups(g);
        setUsers(u);
        const selectedGrant = initialUserId
          ? (p.grants.find(
              (grant) =>
                grant.subject === "user" && grant.subjectId === initialUserId,
            ) ??
            p.grants.find(
              (grant) =>
                grant.subject === "group" &&
                g.some(
                  (group) =>
                    group.id === grant.subjectId &&
                    group.userIds.includes(initialUserId),
                ),
            ))
          : p.grants[0];
        setSelected(selectedGrant?.id ?? "");
      },
      (e) => setError(e.message),
    );
  }, [reportId, initialUserId]);
  const grant = policy?.grants.find((g) => g.id === selected);
  const patch = (p: Partial<BoardGrant>) =>
    setPolicy((s) => ({
      ...s!,
      grants: s!.grants.map((g) => (g.id === selected ? { ...g, ...p } : g)),
    }));
  const fields = model.tables.flatMap((t) =>
    t.columns.map((c) => ({
      value: JSON.stringify({ table: t.id, column: c.name }),
      label: `${t.label || t.name} / ${c.label || c.name}`,
      dataType: c.dataType,
    })),
  );
  const visuals = doc.pages.flatMap((p) =>
    p.visuals.map((v) => ({
      value: v.id,
      label: `${p.name} / ${v.format?.title?.text || v.id}`,
    })),
  );
  const blocks = doc.pages.flatMap((p) =>
    p.visuals.flatMap((v) =>
      (v.cardTemplate?.blocks ?? []).map((b) => ({
        value: b.id,
        label: `${p.name} / ${b.title || b.kind}`,
      })),
    ),
  );
  return (
    <Modal
      title="高级范围与批量授权"
      width={1100}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>关闭</Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!policy}
            onClick={async () => {
              setBusy(true);
              try {
                setPolicy(await accessApi.savePolicy(policy!));
                toast("权限已保存并立即生效", "success");
              } catch (e: any) {
                toast(e.message, "error");
              } finally {
                setBusy(false);
              }
            }}
          >
            保存权限
          </Button>
        </>
      }
    >
      {error ? (
        <p role="alert">{error}</p>
      ) : !policy ? (
        <Spinner />
      ) : (
        <>
          <p className="access-note">
            管理员拥有全部权限。这里设置页面、组件、字段和数据范围，以及可选的批量授权。多项授权的操作权限合并，页面／组件白名单取交集，字段禁止与数据范围共同生效。
          </p>
          <div className="access-policy-grid">
            <aside>
              <b>授权规则</b>
              {policy.grants.map((g) => (
                <button
                  key={g.id}
                  className={`access-rule ${g.id === selected ? "selected" : ""}`}
                  onClick={() => setSelected(g.id)}
                >
                  {g.subject === "group" ? "组" : "账号"} ·{" "}
                  {g.subject === "group"
                    ? (groups.find((n) => n.id === g.subjectId)?.name ??
                      "请选择")
                    : (users.find((u) => u.id === g.subjectId)?.displayName ??
                      "请选择")}
                </button>
              ))}
              <Button
                size="sm"
                icon={<Plus size={13} />}
                onClick={() => {
                  const g: BoardGrant = {
                    id: id(),
                    subject: "user",
                    subjectId:
                      initialUserId ??
                      users.find((u) => u.role !== "editor" && !u.disabled)
                        ?.id ??
                      "",
                    actions: ["view"],
                    pageIds: null,
                    visualIds: null,
                    hiddenBlockIds: [],
                    deniedFields: [],
                    filters: [],
                  };
                  setPolicy((p) => ({
                    ...p!,
                    enabled: true,
                    grants: [...p!.grants, g],
                  }));
                  setSelected(g.id);
                }}
              >
                添加授权
              </Button>
            </aside>
            <div>
              {!grant ? (
                <p className="muted">添加一条授权，选择权限组或账号。</p>
              ) : (
                <>
                  <div className="section-title">
                    <b>授权对象与操作</b>
                    <Button
                      size="sm"
                      onClick={() => {
                        setPolicy((p) => ({
                          ...p!,
                          grants: p!.grants.filter((g) => g.id !== selected),
                        }));
                        setSelected("");
                      }}
                    >
                      删除此授权
                    </Button>
                  </div>
                  <div className="access-two">
                    <Field label="对象类型">
                      <Select
                        value={grant.subject}
                        onChange={(subject) =>
                          patch({
                            subject,
                            subjectId:
                              subject === "group"
                                ? (groups[0]?.id ?? "")
                                : (users[0]?.id ?? ""),
                          })
                        }
                        options={[
                          { value: "group", label: "权限组" },
                          { value: "user", label: "指定账号" },
                        ]}
                      />
                    </Field>
                    <Field label="对象">
                      <Select
                        value={grant.subjectId}
                        onChange={(subjectId) => patch({ subjectId })}
                        options={[
                          { value: "", label: "请选择" },
                          ...(grant.subject === "group"
                            ? groups.map((g) => ({
                                value: g.id,
                                label: g.name,
                              }))
                            : users
                                .filter((u) => !u.disabled)
                                .map((u) => ({
                                  value: u.id,
                                  label: u.displayName,
                                }))),
                        ]}
                      />
                    </Field>
                  </div>
                  {grant.subject === "group" && !groups.length && (
                    <p className="access-note">
                      请先到工作区“权限组”创建分组，或直接指定账号。
                    </p>
                  )}
                  <div className="access-actions">
                    {DISPLAY_ACTIONS.map((action) => (
                      <Checkbox
                        key={action}
                        checked={grant.actions.includes(action)}
                        onChange={(yes) =>
                          patch({
                            actions: yes
                              ? [...grant.actions, action]
                              : grant.actions.filter((a) => a !== action),
                          })
                        }
                      >
                        {ACTION_LABELS[action]}
                      </Checkbox>
                    ))}
                  </div>
                  <details className="access-details">
                    <summary>页面与组件范围</summary>
                    <Checkbox
                      checked={grant.pageIds === null}
                      onChange={(all) => patch({ pageIds: all ? null : [] })}
                    >
                      全部页面
                    </Checkbox>
                    {grant.pageIds !== null && (
                      <div className="access-check-list">
                        {doc.pages.map((p) => (
                          <Checkbox
                            key={p.id}
                            checked={grant.pageIds!.includes(p.id)}
                            onChange={(yes) =>
                              patch({
                                pageIds: yes
                                  ? [...grant.pageIds!, p.id]
                                  : grant.pageIds!.filter((id) => id !== p.id),
                              })
                            }
                          >
                            {p.name}
                          </Checkbox>
                        ))}
                      </div>
                    )}
                    <Checkbox
                      checked={grant.visualIds === null}
                      onChange={(all) => patch({ visualIds: all ? null : [] })}
                    >
                      全部组件
                    </Checkbox>
                    {grant.visualIds !== null && (
                      <div className="access-check-list">
                        {visuals.map((v) => (
                          <Checkbox
                            key={v.value}
                            checked={grant.visualIds!.includes(v.value)}
                            onChange={(yes) =>
                              patch({
                                visualIds: yes
                                  ? [...grant.visualIds!, v.value]
                                  : grant.visualIds!.filter(
                                      (id) => id !== v.value,
                                    ),
                              })
                            }
                          >
                            {v.label}
                          </Checkbox>
                        ))}
                      </div>
                    )}
                    {blocks.length > 0 && (
                      <>
                        <p>隐藏指定卡片内容块</p>
                        <div className="access-check-list">
                          {blocks.map((b) => (
                            <Checkbox
                              key={b.value}
                              checked={grant.hiddenBlockIds.includes(b.value)}
                              onChange={(yes) =>
                                patch({
                                  hiddenBlockIds: yes
                                    ? [...grant.hiddenBlockIds, b.value]
                                    : grant.hiddenBlockIds.filter(
                                        (id) => id !== b.value,
                                      ),
                                })
                              }
                            >
                              {b.label}
                            </Checkbox>
                          ))}
                        </div>
                      </>
                    )}
                  </details>
                  <details className="access-details">
                    <summary>禁止查看的字段</summary>
                    <p className="muted">
                      字段会从返回模型、卡片内容和取数中移除；关联计算中引用该字段的组件也会受限。
                    </p>
                    {grant.deniedFields.map((f, i) => (
                      <div className="access-filter" key={i}>
                        <Select
                          value={JSON.stringify(f)}
                          onChange={(s) =>
                            patch({
                              deniedFields: grant.deniedFields.map((n, j) =>
                                j === i ? JSON.parse(s) : n,
                              ),
                            })
                          }
                          options={fields}
                        />
                        <IconButton
                          label="移除受限字段"
                          onClick={() =>
                            patch({
                              deniedFields: grant.deniedFields.filter(
                                (_, j) => j !== i,
                              ),
                            })
                          }
                        >
                          <Trash2 size={12} />
                        </IconButton>
                      </div>
                    ))}
                    <Button
                      size="sm"
                      disabled={!fields.length}
                      onClick={() =>
                        patch({
                          deniedFields: [
                            ...grant.deniedFields,
                            JSON.parse(fields[0]!.value),
                          ],
                        })
                      }
                    >
                      添加禁止字段
                    </Button>
                  </details>
                  <details className="access-details">
                    <summary>数据范围（服务端强制过滤）</summary>
                    <p className="muted">
                      每条条件都必须满足。值可用换行分隔；空授权集合不会放开数据。跨表没有关联时拒绝查询。
                    </p>
                    {grant.filters.map((f, i) => (
                      <div className="access-filter-line" key={f.id}>
                        <Select
                          value={JSON.stringify(f.field)}
                          onChange={(s) =>
                            patch({
                              filters: grant.filters.map((n, j) =>
                                j === i
                                  ? { ...n, field: JSON.parse(s), values: [] }
                                  : n,
                              ),
                            })
                          }
                          options={fields}
                        />
                        <Select
                          value={f.op}
                          onChange={(op) =>
                            patch({
                              filters: grant.filters.map((n, j) =>
                                j === i ? { ...n, op: op as any } : n,
                              ),
                            })
                          }
                          options={[
                            ["in", "属于"],
                            ["eq", "等于"],
                            ["ne", "不等于"],
                            ["gt", "大于"],
                            ["lt", "小于"],
                            ["contains", "包含"],
                            ["isNull", "为空"],
                            ["notNull", "不为空"],
                          ].map(([value, label]) => ({
                            value: value!,
                            label: label!,
                          }))}
                        />
                        {!["isNull", "notNull"].includes(f.op) && (
                          <textarea
                            className="input"
                            aria-label="权限范围值"
                            rows={2}
                            value={f.values
                              .map((v) => (v === null ? "" : String(v)))
                              .join("\n")}
                            onChange={(e) => {
                              const type = fields.find(
                                (n) => n.value === JSON.stringify(f.field),
                              )?.dataType;
                              const values: Cell[] = e.target.value
                                .split("\n")
                                .filter((s) => s !== "")
                                .map((s) =>
                                  type === "number" &&
                                  Number.isFinite(Number(s))
                                    ? Number(s)
                                    : type === "boolean" &&
                                        ["true", "false"].includes(s)
                                      ? s === "true"
                                      : s,
                                );
                              patch({
                                filters: grant.filters.map((n, j) =>
                                  j === i ? { ...n, values } : n,
                                ),
                              });
                            }}
                          />
                        )}
                        <IconButton
                          label="移除数据范围"
                          onClick={() =>
                            patch({
                              filters: grant.filters.filter((_, j) => j !== i),
                            })
                          }
                        >
                          <Trash2 size={12} />
                        </IconButton>
                      </div>
                    ))}
                    <Button
                      size="sm"
                      disabled={!fields.length}
                      onClick={() =>
                        patch({
                          filters: [
                            ...grant.filters,
                            {
                              id: id(),
                              field: JSON.parse(fields[0]!.value),
                              op: "in",
                              values: [],
                            },
                          ],
                        })
                      }
                    >
                      添加范围条件
                    </Button>
                  </details>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

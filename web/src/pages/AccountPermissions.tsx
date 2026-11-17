import { useEffect, useState } from "react";
import { ACTION_LABELS } from "../../../shared/access.ts";
import {
  DISPLAY_ACTIONS,
  type AccountAccess,
  type DisplayAction,
} from "../../../shared/account-access.ts";
import type { ReportFull, User } from "../../../shared/types.ts";
import { api } from "../api.ts";
import {
  Button,
  Checkbox,
  Field,
  Modal,
  Select,
  Spinner,
  toast,
} from "../ui.tsx";
import { accessApi, BoardScopeDialog } from "./Access.tsx";

export function AccountPermissionsDialog({
  initialUserId,
  reportId,
  onClose,
}: {
  initialUserId?: string;
  reportId?: string;
  onClose(): void;
}) {
  const [users, setUsers] = useState<User[]>([]);
  const [userId, setUserId] = useState(initialUserId ?? "");
  const [data, setData] = useState<AccountAccess | null>(null);
  const [changes, setChanges] = useState<Map<string, DisplayAction[]>>(
    new Map(),
  );
  const [home, setHome] = useState<string | null>(null);
  const [all, setAll] = useState(!reportId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [advanced, setAdvanced] = useState<ReportFull | null>(null);
  const dirty = changes.size > 0 || (!!data && home !== data.homeReportId);
  useEffect(() => {
    let cancelled = false;
    api.users().then(
      (list) => {
        if (cancelled) return;
        setUsers(list);
        setUserId(
          (current) =>
            current ||
            list.find((user) => user.role !== "editor" && !user.disabled)?.id ||
            list[0]?.id ||
            "",
        );
      },
      (e) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const apply = (next: AccountAccess) => {
    setData(next);
    setChanges(new Map());
    setHome(next.homeReportId);
    setError("");
  };
  const reload = async () => {
    try {
      apply(await accessApi.account(userId));
    } catch (e: any) {
      setError(e.message);
    }
  };
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setData(null);
    setError("");
    accessApi.account(userId).then(
      (next) => !cancelled && apply(next),
      (e) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);
  const actions = (row: AccountAccess["boards"][number]) =>
    changes.get(row.reportId) ?? row.direct;
  const effective = (row: AccountAccess["boards"][number]) =>
    data?.user.role === "editor"
      ? [...DISPLAY_ACTIONS]
      : [...new Set([...actions(row), ...row.inherited])];
  const toggle = (
    row: AccountAccess["boards"][number],
    action: DisplayAction,
    checked: boolean,
  ) => {
    let next = checked
      ? [...new Set([...actions(row), action, "view" as const])]
      : actions(row).filter((value) => value !== action);
    if (!checked && action === "view") next = [];
    if (
      !checked &&
      action === "view" &&
      home === row.reportId &&
      !row.inherited.includes("view")
    )
      setHome(null);
    setChanges((current) => {
      const result = new Map(current);
      if (
        DISPLAY_ACTIONS.every(
          (value) => next.includes(value) === row.direct.includes(value),
        )
      )
        result.delete(row.reportId);
      else result.set(row.reportId, next);
      return result;
    });
  };
  const save = async () => {
    if (!data) return;
    setBusy(true);
    setError("");
    try {
      const next = await accessApi.saveAccount(userId, {
        changes: data.boards
          .filter((row) => changes.has(row.reportId))
          .map((row) => ({
            reportId: row.reportId,
            revision: row.revision,
            actions: changes.get(row.reportId)!,
          })),
        ...(home !== data.homeReportId ? { homeReportId: home } : {}),
      });
      apply(next);
      window.dispatchEvent(new Event("cc:publications"));
      toast("账号权限已保存并立即生效", "success");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {!advanced && (
        <Modal
          title="账号权限清单"
          width={1000}
          onClose={onClose}
          footer={
            <>
              <span className="muted grow">
                {changes.size
                  ? `${changes.size} 份看板有待保存的修改`
                  : "同一账号可以同时勾选多项操作"}
              </span>
              <Button onClick={onClose}>关闭</Button>
              <Button
                variant="primary"
                disabled={!data || !dirty}
                loading={busy}
                onClick={save}
              >
                保存账号权限
              </Button>
            </>
          }
        >
          {error && (
            <div className="banner error" role="alert">
              {error}
              <Button size="sm" onClick={reload}>
                重新读取
              </Button>
            </div>
          )}
          <Field
            label="选择账号"
            hint={
              dirty
                ? "请先保存当前修改，再切换账号。"
                : "管理员拥有全部权限；普通账号按以下清单使用看板。"
            }
          >
            <Select
              value={userId}
              disabled={dirty || busy}
              onChange={setUserId}
              options={users.map((user) => ({
                value: user.id,
                label: `${user.displayName}${user.role === "editor" ? "（管理员）" : ""}${user.disabled ? "（已停用）" : ""}`,
              }))}
            />
          </Field>
          {data && reportId && (
            <Checkbox checked={all} onChange={setAll}>
              显示该账号的全部看板
            </Checkbox>
          )}
          {!data ? (
            !error && <Spinner />
          ) : (
            <>
              {data.user.role === "editor" && (
                <p className="access-note">
                  此账号是管理员，始终拥有所有看板及系统设置的管理权，无需逐项授权。
                </p>
              )}
              <div className="account-permissions-table">
                <table>
                  <thead>
                    <tr>
                      <th>看板</th>
                      {DISPLAY_ACTIONS.map((action) => (
                        <th key={action}>{ACTION_LABELS[action]}</th>
                      ))}
                      <th>范围设置</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.boards
                      .filter((row) => all || row.reportId === reportId)
                      .map((row) => (
                        <tr key={row.reportId}>
                          <td>
                            <strong>{row.name}</strong>
                            <small>
                              {row.publishedAt
                                ? "已发布"
                                : "未发布，授权在发布后可用于查看"}
                            </small>
                            {row.groupNames.length > 0 && (
                              <small>
                                批量设置：{row.groupNames.join("、")}
                              </small>
                            )}
                          </td>
                          {DISPLAY_ACTIONS.map((action) => (
                            <td key={action}>
                              <Checkbox
                                checked={effective(row).includes(action)}
                                disabled={
                                  data.user.role === "editor" ||
                                  row.inherited.includes(action)
                                }
                                onChange={(checked) =>
                                  toggle(row, action, checked)
                                }
                              >
                                <span className="sr-only">
                                  {row.name} {ACTION_LABELS[action]}
                                </span>
                              </Checkbox>
                              {row.inherited.includes(action) &&
                                data.user.role !== "editor" && (
                                  <small>来自批量设置</small>
                                )}
                            </td>
                          ))}
                          <td>
                            <Button
                              size="sm"
                              disabled={dirty}
                              onClick={async () => {
                                try {
                                  setAdvanced(await api.report(row.reportId));
                                } catch (e: any) {
                                  setError(e.message);
                                }
                              }}
                            >
                              {row.limited ? "已限制范围" : "高级设置"}
                            </Button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {data.boards.length === 0 && (
                <p className="muted">
                  还没有看板，创建后即可在这里给账号授权。
                </p>
              )}
              <p className="muted">
                可同时勾选多项操作。高级设置用于限制页面、字段和数据范围；来自批量设置的权限会注明来源。
              </p>
              <Field label="该账号登录后默认打开">
                <Select
                  value={home ?? ""}
                  onChange={(value) => setHome(value || null)}
                  options={[
                    { value: "", label: "看板列表／跟随批量设置" },
                    ...data.boards
                      .filter(
                        (row) =>
                          row.publishedAt && effective(row).includes("view"),
                      )
                      .map((row) => ({ value: row.reportId, label: row.name })),
                  ]}
                />
              </Field>
            </>
          )}
        </Modal>
      )}
      {advanced && (
        <BoardScopeDialog
          initialUserId={userId}
          reportId={advanced.id}
          model={advanced.model}
          doc={advanced.doc}
          onClose={() => {
            setAdvanced(null);
            void reload();
          }}
        />
      )}
    </>
  );
}

import { useEffect, useState } from "react";
import { KeyRound, Pencil, Trash2, UserPlus, ShieldCheck } from "lucide-react";
import type { Role, User } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { useListLoad } from "../list-load.ts";
import { useAuth } from "../auth.tsx";
import { AccountPermissionsDialog } from "./AccountPermissions.tsx";
import { AccessGroups } from "./Access.tsx";
import {
  Button,
  Field,
  IconButton,
  Modal,
  Segmented,
  Spinner,
  TextInput,
  Toggle,
  confirmDialog,
  toast,
} from "../ui.tsx";

export const ROLE_LABEL: Record<Role, string> = {
  editor: "管理员",
  viewer: "普通账号",
};
const ROLE_OPTIONS = [
  { value: "viewer" as Role, label: "普通账号" },
  { value: "editor" as Role, label: "管理员" },
];

export function UserDialog({
  user,
  mode,
  onClose,
  onSaved,
}: {
  user: User | null;
  mode: "edit" | "password";
  onClose: () => void;
  onSaved: () => void;
}) {
  const [username, setUsername] = useState(user?.username ?? "");
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [role, setRole] = useState<Role>(user?.role ?? "viewer");
  const [disabled, setDisabled] = useState(user?.disabled ?? false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const creating = !user;
  const needPassword = creating || mode === "password";

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      if (creating)
        await api.createUser({ username, displayName, role, password });
      else if (mode === "password") await api.updateUser(user.id, { password });
      else await api.updateUser(user.id, { displayName, role, disabled });
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={
        creating
          ? "添加账号"
          : mode === "password"
            ? `重置「${user.displayName}」的密码`
            : "编辑账号"
      }
      onClose={onClose}
      width={440}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button
            variant="primary"
            onClick={save}
            loading={busy}
            disabled={
              (creating && !username.trim()) ||
              (needPassword && password.length < 8)
            }
          >
            保存
          </Button>
        </>
      }
    >
      {mode === "edit" && (
        <>
          <Field label="用户名">
            <TextInput
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={!creating}
              autoFocus={creating}
              autoComplete="off"
            />
          </Field>
          <Field label="显示名">
            <TextInput
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </Field>
          <Field
            label="账号类型"
            hint={
              role === "editor"
                ? "管理员拥有全部看板、数据源、模型和账号的管理权。"
                : "查看、设计、发布和导出可以同时勾选；保存账号后在「看板权限」中设置。"
            }
          >
            <Segmented value={role} onChange={setRole} options={ROLE_OPTIONS} />
          </Field>
          {!creating && (
            <Field label="停用这个账号" inline>
              <Toggle checked={disabled} onChange={setDisabled} />
            </Field>
          )}
        </>
      )}
      {needPassword && (
        <Field
          label={creating ? "初始密码" : "新密码"}
          hint="至少 8 位。请当面或通过安全的方式告诉对方。"
        >
          <TextInput
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            autoFocus={!creating}
          />
        </Field>
      )}
      {error && <div className="banner error">{error}</div>}
    </Modal>
  );
}

export function UsersPanel() {
  const { user: me } = useAuth();
  const { data: list, loading, error: loadError, load: loadList } = useListLoad<User>();
  const [permissionsUser, setPermissionsUser] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{
    user: User | null;
    mode: "edit" | "password";
  } | null>(null);
  const load = () => loadList(api.users);
  useEffect(() => void load(), []);

  const remove = async (u: User) => {
    if (
      !(await confirmDialog({
        title: `删除账号「${u.displayName}」？`,
        body: "删除后这个人将无法再登录。",
        okText: "删除",
        danger: true,
      }))
    )
      return;
    try {
      await api.deleteUser(u.id);
      void load();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>账号</h1>
          <p>
            选择账号后，在「看板权限」中逐份勾选查看、设计、发布和导出。一个账号可以同时拥有多项权限。
          </p>
        </div>
        <Button
          variant="primary"
          icon={<UserPlus size={15} />}
          onClick={() => setDialog({ user: null, mode: "edit" })}
        >
          添加账号
        </Button>
      </div>
      {loadError && (
        <div className="banner error" role="alert">
          <span className="grow">账号列表加载失败：{loadError}{list ? "。仍显示上次加载的列表，内容可能已更新。" : ""}</span>
          <Button size="sm" loading={loading} onClick={() => void load()}>重试</Button>
        </div>
      )}
      {!list ? (loading ? (
        <div className="page-loading">
          <Spinner size={20} />
        </div>
      ) : null) : (
        <div className="list-table">
          <div className="list-row list-header">
            <span style={{ flex: 2 }}>用户名</span>
            <span style={{ flex: 2 }}>显示名</span>
            <span style={{ width: 100 }}>账号类型</span>
            <span style={{ width: 80 }}>状态</span>
            <span style={{ width: 220 }} />
          </div>
          {list.map((u) => (
            <div className="list-row" key={u.id}>
              <span style={{ flex: 2 }} className="list-strong ellipsis">
                {u.username}
                {u.id === me?.id && (
                  <span className="tag blue" style={{ marginLeft: 8 }}>
                    我
                  </span>
                )}
              </span>
              <span style={{ flex: 2 }} className="ellipsis">
                {u.displayName}
              </span>
              <span style={{ width: 100 }}>
                <span className={`tag ${u.role === "editor" ? "blue" : ""}`}>
                  {ROLE_LABEL[u.role]}
                </span>
              </span>
              <span style={{ width: 80 }}>
                {u.disabled ? (
                  <span className="tag amber">已停用</span>
                ) : (
                  <span className="tag green">正常</span>
                )}
              </span>
              <span style={{ width: 220 }} className="list-actions">
                <Button
                  size="sm"
                  icon={<ShieldCheck size={13} />}
                  onClick={() => setPermissionsUser(u.id)}
                >
                  看板权限
                </Button>
                <IconButton
                  label="编辑"
                  size="sm"
                  onClick={() => setDialog({ user: u, mode: "edit" })}
                >
                  <Pencil size={14} />
                </IconButton>
                <IconButton
                  label="重置密码"
                  size="sm"
                  onClick={() => setDialog({ user: u, mode: "password" })}
                >
                  <KeyRound size={14} />
                </IconButton>
                <IconButton
                  label="删除"
                  size="sm"
                  disabled={u.id === me?.id}
                  onClick={() => remove(u)}
                >
                  <Trash2 size={14} />
                </IconButton>
              </span>
            </div>
          ))}
        </div>
      )}
      {dialog && (
        <UserDialog
          user={dialog.user}
          mode={dialog.mode}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            void load();
          }}
        />
      )}
      {permissionsUser && (
        <AccountPermissionsDialog
          initialUserId={permissionsUser}
          onClose={() => setPermissionsUser(null)}
        />
      )}
      <details className="access-section">
        <summary>可选：批量设置多个账号</summary>
        <AccessGroups />
      </details>
    </>
  );
}

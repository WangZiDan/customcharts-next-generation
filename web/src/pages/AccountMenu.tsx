import { useState } from "react";
import { KeyRound, LogOut } from "lucide-react";
import { useAuth } from "../auth.tsx";
import { api } from "../api.ts";
import {
  Button,
  Dropdown,
  Field,
  MenuItem,
  Modal,
  TextInput,
  toast,
} from "../ui.tsx";
import { ROLE_LABEL } from "./Users.tsx";

export function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await api.changePassword({ oldPassword, newPassword });
      toast("密码已修改", "success");
      setOpen(false);
      setOldPassword("");
      setNewPassword("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Dropdown
        width={200}
        trigger={({ onClick }) => (
          <button type="button" className="home-user" onClick={onClick} title={`${user?.displayName ?? "账号"} · 账号菜单`} aria-label={`${user?.displayName ?? "账号"}的账号菜单`}>
            <span className="avatar">
              {(user?.displayName ?? "?").slice(0, 1).toUpperCase()}
            </span>
            <span className="grow">
              <span className="home-user-name ellipsis">
                {user?.displayName}
              </span>
              <span className="home-user-role">
                {user ? ROLE_LABEL[user.role] : ""}
              </span>
            </span>
          </button>
        )}
      >
        {(close) => (
          <div className="menu">
            <MenuItem
              icon={<KeyRound size={14} />}
              onClick={() => {
                close();
                setOpen(true);
              }}
            >
              修改密码
            </MenuItem>
            <MenuItem icon={<LogOut size={14} />} onClick={() => void logout()}>
              退出登录
            </MenuItem>
          </div>
        )}
      </Dropdown>
      {open && (
        <Modal
          title="修改密码"
          width={400}
          onClose={() => setOpen(false)}
          footer={
            <>
              <Button onClick={() => setOpen(false)}>取消</Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!oldPassword || newPassword.length < 8}
                onClick={save}
              >
                保存
              </Button>
            </>
          }
        >
          <Field label="原密码">
            <TextInput
              type="password"
              value={oldPassword}
              onChange={(event) => setOldPassword(event.target.value)}
              autoComplete="current-password"
              autoFocus
            />
          </Field>
          <Field label="新密码" hint="至少8位">
            <TextInput
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
            />
          </Field>
          {error && <div className="banner error">{error}</div>}
        </Modal>
      )}
    </>
  );
}

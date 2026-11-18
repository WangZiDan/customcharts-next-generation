import { createContext, useCallback, useContext, useEffect, useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import type { AuthState, User } from '../../shared/types.ts';
import { api } from './api.ts';
import { PortalPreferencesProvider } from './workspace/PortalPreferences.tsx';
import { Button, Field, Spinner, TextInput } from './ui.tsx';

interface AuthCtx {
  user: User | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({ user: null, refresh: async () => {}, logout: async () => {} });
export const useAuth = () => useContext(Ctx);

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#1f1e1c" />
      <rect x="7" y="16" width="4.5" height="9" rx="1.5" fill="#2a78d6" />
      <rect x="13.75" y="10" width="4.5" height="15" rx="1.5" fill="#1baf7a" />
      <rect x="20.5" y="6" width="4.5" height="19" rx="1.5" fill="#eb6834" />
    </svg>
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setState(await api.authState());
      setError('');
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const on = () => void refresh();
    window.addEventListener('cc:unauthorized', on);
    return () => window.removeEventListener('cc:unauthorized', on);
  }, [refresh]);

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    await refresh();
  }, [refresh]);

  if (!state) {
    return (
      <div className="boot">
        {error ? (
          <>
            <CircleAlert size={20} />
            <span>{error}</span>
            <Button onClick={() => void refresh()}>重试</Button>
          </>
        ) : (
          <Spinner size={22} />
        )}
      </div>
    );
  }
  if (!state.user) return <LoginPage setup={state.needsSetup} onDone={refresh} />;
  return (
    <Ctx.Provider value={{ user: state.user, refresh, logout }}>
      <PortalPreferencesProvider key={state.user.id} userId={state.user.id}>{children}</PortalPreferencesProvider>
    </Ctx.Provider>
  );
}

function LoginPage({ setup, onDone }: { setup: boolean; onDone: () => Promise<void> }) {
  const fieldId = useId();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (setup && password !== confirm) return setError('两次输入的密码不一样');
    setBusy(true);
    setError('');
    try {
      if (setup) await api.setup({ username, displayName, password });
      else await api.login({ username, password });
      await onDone();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="login-art" aria-hidden>
        <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
          <g opacity="0.9">
            {[38, 64, 52, 88, 74, 112, 96, 138, 120, 164].map((h, i) => (
              <rect key={i} x={36 + i * 34} y={250 - h} width="18" height={h} rx="4" fill={['#2a78d6', '#1baf7a', '#eb6834'][i % 3]} opacity={0.28 + i * 0.05} />
            ))}
            <path d="M30 190 C 90 150, 130 170, 180 120 S 290 70, 380 40" fill="none" stroke="#fcfcfb" strokeWidth="2.5" strokeLinecap="round" opacity="0.75" />
          </g>
        </svg>
        <div className="login-art-text">
          <div className="login-art-title">连库、连线、拖字段，直接出图</div>
          <div className="login-art-sub">看着表结构建模型，不写 SQL；一页画布上的图互相联动。</div>
        </div>
      </div>
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand">
          <Logo size={34} />
          <span>CustomCharts</span>
        </div>
        <h1>{setup ? '创建第一个账号' : '登录'}</h1>
        <p className="muted">{setup ? '这是第一次使用。先创建一个管理员账号，之后可以在「账号」里添加其他人。' : '登录后按账号权限查看、设计或发布看板。'}</p>
        <Field label={<label htmlFor={`${fieldId}-username`}>用户名</label>}>
          <TextInput value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" aria-label="用户名" name="username" id={`${fieldId}-username`} />
        </Field>
        {setup && (
          <Field label={<label htmlFor={`${fieldId}-displayName`}>显示名（可不填）</label>}>
            <TextInput value={displayName} onChange={(e) => setDisplayName(e.target.value)} aria-label="显示名（可不填）" name="displayName" id={`${fieldId}-displayName`} />
          </Field>
        )}
        <Field label={<label htmlFor={`${fieldId}-password`}>密码</label>} hint={setup ? '至少 8 位' : undefined}>
          <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={setup ? 'new-password' : 'current-password'} aria-label="密码" name="password" id={`${fieldId}-password`} />
        </Field>
        {setup && (
          <Field label={<label htmlFor={`${fieldId}-confirm`}>再输入一次密码</label>}>
            <TextInput type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" aria-label="再输入一次密码" name="confirm" id={`${fieldId}-confirm`} />
          </Field>
        )}
        {error && (
          <div className="banner error" role="alert">
            <CircleAlert size={14} />
            <span>{error}</span>
          </div>
        )}
        <Button variant="primary" type="submit" loading={busy} className="login-submit" disabled={!username || !password}>
          {setup ? '创建并进入' : '登录'}
        </Button>
      </form>
    </div>
  );
}

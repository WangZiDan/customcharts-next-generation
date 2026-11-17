// 通用小组件：按钮、弹窗、下拉菜单、开关、颜色选择、提示条。
import { Component, useCallback, useEffect, useLayoutEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, LoaderCircle, X } from 'lucide-react';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

// ------------------------------------------------------------ 按钮
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  icon?: ReactNode;
  loading?: boolean;
}

export function Button({ variant = 'default', size = 'md', icon, loading, children, className, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" className={cx('btn', `btn-${variant}`, `btn-${size}`, className)} disabled={disabled || loading} {...rest}>
      {loading ? <LoaderCircle size={14} className="spin" /> : icon}
      {children && <span>{children}</span>}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  active?: boolean;
  size?: 'sm' | 'md';
}

export function IconButton({ label, active, size = 'md', className, children, ...rest }: IconButtonProps) {
  return (
    <button type="button" className={cx('icon-btn', `icon-btn-${size}`, active && 'active', className)} title={label} aria-label={label} {...rest}>
      {children}
    </button>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <LoaderCircle size={size} className="spin" />;
}

// ------------------------------------------------------------ 弹窗
interface ModalProps {
  title: ReactNode;
  onClose: () => void;
  width?: number | string;
  footer?: ReactNode;
  children: ReactNode;
  bodyClass?: string;
}

// Keep modal ownership stable across rerenders (onClose commonly is an inline callback).
const modalStack: HTMLDivElement[] = [];
const modalFocusable = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(
  'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]',
)).filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert], [hidden]') && el.getClientRects().length > 0);

export function Modal({ title, onClose, width = 520, footer, children, bodyClass }: ModalProps) {
  const dialog = useRef<HTMLDivElement>(null);
  // Capture before child autoFocus runs during the commit.
  const opener = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const close = useRef(onClose);
  const titleId = useId();
  useLayoutEffect(() => { close.current = onClose; });
  useLayoutEffect(() => {
    const root = dialog.current!;
    const previous = opener.current;
    const parent = modalStack.at(-1);
    if (parent) parent.inert = true;
    modalStack.push(root);
    const top = () => modalStack.at(-1) === root;
    const focusFirst = () => (modalFocusable(root)[0] ?? root).focus();
    // Preserve a child's explicit autoFocus; otherwise establish a keyboard starting point.
    if (!root.contains(document.activeElement)) focusFirst();
    const onKey = (e: KeyboardEvent) => {
      if (!top() || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        // A dropdown is a deeper layer. Its own listener closes it first.
        if (root.querySelector('.popover')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        close.current();
      } else if (e.key === 'Tab') {
        const controls = modalFocusable(root);
        const first = controls[0], last = controls.at(-1);
        if (!first || !last) { e.preventDefault(); root.focus(); return; }
        if (e.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement as HTMLElement))) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !controls.includes(document.activeElement as HTMLElement))) {
          e.preventDefault(); first.focus();
        }
      }
    };
    const onFocus = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      // A newly mounting modal can autofocus before its layout effect registers it.
      const entering = target.closest?.('.modal') as HTMLDivElement | null;
      if (entering && !modalStack.includes(entering)) return;
      if (top() && !root.contains(target)) focusFirst();
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
      const wasTop = top();
      const index = modalStack.indexOf(root);
      if (index >= 0) modalStack.splice(index, 1);
      root.inert = false;
      if (!wasTop) return;
      const remaining = modalStack.at(-1);
      if (remaining) remaining.inert = false;
      if (previous?.isConnected && !previous.closest('[inert]') && (!remaining || remaining.contains(previous))) {
        previous.focus();
      } else if (remaining) (modalFocusable(remaining)[0] ?? remaining).focus();
    };
  }, []);
  const requestClose = () => { if (modalStack.at(-1) === dialog.current) close.current(); };
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div ref={dialog} className="modal" style={{ width }} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} data-overlay-root="">
        <div className="modal-head">
          <div id={titleId} className="modal-title">{title}</div>
          <IconButton label="关闭" onClick={requestClose}>
            <X size={16} />
          </IconButton>
        </div>
        <div className={cx('modal-body', bodyClass)}>{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.fullscreenElement ?? document.body,
  );
}

// ------------------------------------------------------------ 下拉 / 弹出层
interface DropdownProps {
  trigger: (props: { onClick: (e: React.MouseEvent) => void; open: boolean }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  width?: number;
  className?: string;
}

export function Dropdown({ trigger, children, align = 'left', width, className }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  const close = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open || !anchor.current || !panel.current) return;
    const a = anchor.current.getBoundingClientRect();
    const p = panel.current.getBoundingClientRect();
    let left = align === 'right' ? a.right - p.width : a.left;
    left = Math.max(8, Math.min(left, window.innerWidth - p.width - 8));
    let top = a.bottom + 4;
    if (top + p.height > window.innerHeight - 8) top = Math.max(8, a.top - p.height - 4);
    setPos({ left, top, visibility: 'visible' });
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return;
      // 颜色选择器等嵌套弹层不算外部
      if ((t as HTMLElement).closest?.('.popover')) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <span ref={anchor} className="dropdown-anchor">
        {trigger({
          open,
          onClick: (e) => {
            e.stopPropagation();
            setPos({ visibility: 'hidden' });
            setOpen((v) => !v);
          },
        })}
      </span>
      {open &&
        createPortal(
          <div ref={panel} className={cx('popover', className)} style={{ ...pos, width }} onMouseDown={(e) => e.stopPropagation()}>
            {children(close)}
          </div>,
          anchor.current?.closest('[data-overlay-root]') ?? document.fullscreenElement ?? document.body,
        )}
    </>
  );
}

interface MenuItemProps {
  onClick?: () => void;
  icon?: ReactNode;
  children: ReactNode;
  danger?: boolean;
  checked?: boolean;
  disabled?: boolean;
  hint?: string;
}

export function MenuItem({ onClick, icon, children, danger, checked, disabled, hint }: MenuItemProps) {
  return (
    <button type="button" className={cx('menu-item', danger && 'danger')} onClick={onClick} disabled={disabled}>
      <span className="menu-icon">{checked ? <Check size={14} /> : icon}</span>
      <span className="menu-label">{children}</span>
      {hint && <span className="menu-hint">{hint}</span>}
    </button>
  );
}

export const MenuDivider = () => <div className="menu-divider" />;
export const MenuTitle = ({ children }: { children: ReactNode }) => <div className="menu-title">{children}</div>;

// ------------------------------------------------------------ 表单控件
export function Field({ label, children, hint, inline }: { label: ReactNode; children: ReactNode; hint?: ReactNode; inline?: boolean }) {
  return (
    <div className={cx('field', inline && 'field-inline')}>
      <span className="field-label">{label}</span>
      <span className="field-control">{children}</span>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

export function TextInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx('input', className)} {...rest} />;
}

/** 输入时先存在本地，失焦或回车才提交，避免每敲一个字就触发一次查询 */
export function CommitInput({
  value,
  onCommit,
  className,
  type = 'text',
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => draft !== value && onCommit(draft);
  return (
    <input
      className={cx('input', className)}
      type={type}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setDraft(value);
      }}
      {...rest}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  placeholder,
  suffix,
  label,
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  suffix?: string;
  label?: string;
}) {
  return (
    <span className="num-input">
      <CommitInput
        type="number"
        aria-label={label}
        value={value === null || value === undefined ? '' : String(value)}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        onCommit={(s) => {
          if (s.trim() === '') return onChange(null);
          let n = Number(s);
          if (!Number.isFinite(n)) return;
          if (min !== undefined) n = Math.max(min, n);
          if (max !== undefined) n = Math.min(max, n);
          onChange(n);
        }}
      />
      {suffix && <span className="num-suffix">{suffix}</span>}
    </span>
  );
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  className,
  disabled,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: string }[];
  className?: string;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <span className={cx('select', className)}>
      <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} />
    </span>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={cx('toggle', checked && 'on')}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
    >
      <span className="toggle-knob" />
    </button>
  );
}

export function Checkbox({ checked, onChange, children, indeterminate, disabled }: { checked: boolean; onChange: (v: boolean) => void; children?: ReactNode; indeterminate?: boolean; disabled?: boolean }) {
  return (
    <label className="checkbox">
      <input type="checkbox" disabled={disabled} checked={checked} onChange={(e) => onChange(e.target.checked)} ref={(el) => void (el && (el.indeterminate = !!indeterminate))} />
      <span className="checkbox-box">{(checked || indeterminate) && (indeterminate ? <span className="checkbox-dash" /> : <Check size={11} strokeWidth={3} />)}</span>
      {children !== undefined && <span className="checkbox-label">{children}</span>}
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: readonly { value: T; label: ReactNode; title?: string }[] }) {
  return (
    <span className="segmented">
      {options.map((o) => (
        <button key={o.value} type="button" title={o.title} className={cx(value === o.value && 'active')} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </span>
  );
}

const SWATCHES = [
  '#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948',
  '#0b0b0b', '#52514e', '#898781', '#c3c2b7', '#e1e0d9', '#f0efec', '#fcfcfb', '#ffffff',
  '#104281', '#256abf', '#86b6ef', '#cde2fb', '#0d5c41', '#9fdcc4', '#fbe3b3', '#f6c8bd',
];

export function ColorInput({ value, onChange, allowNone, label = '颜色' }: { value: string | undefined; onChange: (v: string | undefined) => void; allowNone?: boolean; label?: string }) {
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
  return (
    <Dropdown
      align="right"
      width={212}
      trigger={({ onClick }) => (
        <button type="button" className="color-btn" onClick={onClick} aria-label={`${label}：${value ?? '自动'}`} title={value ?? '自动'}>
          <span className={cx('color-chip', !value && 'none')} style={value ? { background: value } : undefined} />
          <ChevronDown size={12} />
        </button>
      )}
    >
      {(close) => (
        <div className="color-pop">
          <div className="color-grid">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                className={cx('color-cell', value?.toLowerCase() === c && 'active')}
                style={{ background: c }}
                title={c}
                onClick={() => {
                  onChange(c);
                  close();
                }}
              />
            ))}
          </div>
          <div className="color-custom">
            <input type="color" aria-label={`${label}选择器`} value={hex} onChange={(e) => onChange(e.target.value)} />
            <CommitInput aria-label={`${label}十六进制值`} value={value ?? ''} placeholder="#rrggbb" onCommit={(v) => /^#[0-9a-f]{6}$/i.test(v.trim()) && onChange(v.trim().toLowerCase())} />
          </div>
          {allowNone && (
            <button
              type="button"
              className="color-auto"
              onClick={() => {
                onChange(undefined);
                close();
              }}
            >
              恢复自动
            </button>
          )}
        </div>
      )}
    </Dropdown>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <div className="empty-title">{title}</div>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}

// ------------------------------------------------------------ 出错兜底
/** 某一块渲染出错时只影响这一块，不让整个页面白屏 */
export class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  componentDidCatch(e: unknown) {
    console.error('[customcharts] 渲染出错', e);
  }
  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <div className="error-box">
        <b>{this.props.label ?? '这一块'}显示出错了</b>
        <span>{this.state.error}</span>
        <button type="button" onClick={() => this.setState({ error: null })}>
          重试
        </button>
      </div>
    );
  }
}

// ------------------------------------------------------------ 提示条
interface Toast {
  id: number;
  kind: 'info' | 'error' | 'success';
  text: string;
}
let toasts: Toast[] = [];
let toastSeq = 0;
const toastListeners = new Set<() => void>();
const emitToasts = () => toastListeners.forEach((l) => l());

export function toast(text: string, kind: Toast['kind'] = 'info') {
  const id = ++toastSeq;
  toasts = [...toasts, { id, kind, text }];
  emitToasts();
  setTimeout(
    () => {
      toasts = toasts.filter((t) => t.id !== id);
      emitToasts();
    },
    kind === 'error' ? 6000 : 3000,
  );
}

export function Toaster() {
  const list = useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toasts,
  );
  return createPortal(
    <div className="toaster">
      {list.map((t) => (
        <div key={t.id} className={cx('toast', `toast-${t.kind}`)}>
          {t.text}
        </div>
      ))}
    </div>,
    document.body,
  );
}

// ------------------------------------------------------------ 确认框
interface ConfirmState {
  title: string;
  body?: ReactNode;
  okText?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}
let confirmState: ConfirmState | null = null;
const confirmListeners = new Set<() => void>();

export function confirmDialog(opts: Omit<ConfirmState, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    confirmState = { ...opts, resolve };
    confirmListeners.forEach((l) => l());
  });
}

export function ConfirmHost() {
  const state = useSyncExternalStore(
    (l) => {
      confirmListeners.add(l);
      return () => confirmListeners.delete(l);
    },
    () => confirmState,
  );
  if (!state) return null;
  const done = (ok: boolean) => {
    state.resolve(ok);
    confirmState = null;
    confirmListeners.forEach((l) => l());
  };
  return (
    <Modal
      title={state.title}
      width={420}
      onClose={() => done(false)}
      footer={
        <>
          <Button onClick={() => done(false)}>取消</Button>
          <Button variant={state.danger ? 'danger' : 'primary'} onClick={() => done(true)} autoFocus>
            {state.okText ?? '确定'}
          </Button>
        </>
      }
    >
      {state.body && <div className="confirm-body">{state.body}</div>}
    </Modal>
  );
}

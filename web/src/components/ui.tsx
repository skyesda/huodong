// 通用 UI 组件：页头 / 徽章 / 弹窗 / 状态徽章 / 素材图 / 空状态
import { useEffect, type ReactNode } from 'react';
import { Icon, type IconName } from './Icons';
import { STATUS_LABEL, STATUS_TONE } from '../lib/constants';
import type { ProjectStatus } from '../types';
import { useAsset } from '../hooks/useAsset';

export type BadgeTone = 'neutral' | 'info' | 'warn' | 'success' | 'danger' | 'accent' | 'ink';

export function Badge({
  tone = 'neutral',
  children,
  dot,
  className = '',
  title,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <span className={`badge t-${tone} ${className}`} title={title}>
      {dot && <span className="dot" />}
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: ProjectStatus }) {
  const tone = (STATUS_TONE[status] ?? 'neutral') as BadgeTone;
  return (
    <Badge tone={tone} dot>
      {STATUS_LABEL[status] ?? status}
    </Badge>
  );
}

export function PageHeader({
  eyebrow,
  title,
  sub,
  actions,
  badge,
}: {
  eyebrow?: string;
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div className="grow">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="page-title">
          {title}
          {badge}
        </h1>
        {sub && <div className="page-sub">{sub}</div>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Modal({
  open,
  title,
  icon,
  onClose,
  children,
  footer,
  size = 'normal',
}: {
  open: boolean;
  title: ReactNode;
  icon?: IconName;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'normal' | 'wide' | 'xwide';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const sizeCls = size === 'wide' ? ' wide' : size === 'xwide' ? ' xwide' : '';
  return (
    <div
      className="modal-mask"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal${sizeCls}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <div className="modal-title">
            {icon && (
              <span className="ico">
                <Icon name={icon} size={19} />
              </span>
            )}
            {title}
          </div>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} title="关闭">
            <Icon name="x" size={17} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({
  icon = 'folder',
  title,
  desc,
  action,
}: {
  icon?: IconName;
  title: string;
  desc?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="e-ico">
        <Icon name={icon} size={26} />
      </div>
      <div className="e-title">{title}</div>
      {desc && <div className="e-desc">{desc}</div>}
      {action && <div className="e-action">{action}</div>}
    </div>
  );
}

export function AssetImage({
  assetId,
  alt,
  className = 'asset-img',
  onClick,
  fit = 'cover',
}: {
  assetId: string | null | undefined;
  alt: string;
  className?: string;
  onClick?: () => void;
  fit?: 'cover' | 'contain';
}) {
  const { url, loading } = useAsset(assetId);
  if (loading) {
    return (
      <div className="asset-loading" style={{ cursor: onClick ? 'pointer' : undefined }} onClick={onClick}>
        <span className="row gap-sm muted small">
          <Icon name="refresh" size={14} className="spin" /> 素材载入中…
        </span>
      </div>
    );
  }
  if (!url) {
    return (
      <div className="asset-loading" style={{ cursor: onClick ? 'pointer' : undefined }} onClick={onClick}>
        <span className="row gap-sm faint small">
          <Icon name="image" size={14} /> 素材不可用（可能已清理）
        </span>
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      className={className}
      style={{ objectFit: fit, cursor: onClick ? 'zoom-in' : undefined }}
      onClick={onClick}
      draggable={false}
    />
  );
}

export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <div className="error-text">
      <Icon name="alert" size={13} />
      {children}
    </div>
  );
}

export function Switch({
  on,
  onChange,
  disabled,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`switch ${on ? 'on' : ''}`}
      onClick={() => !disabled && onChange(!on)}
      disabled={disabled}
      role="switch"
      aria-checked={on}
    />
  );
}

/** 轻量页内选项卡 */
export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: Array<{ key: T; label: ReactNode; count?: number | string; icon?: IconName; disabled?: boolean }>;
}) {
  return (
    <div className="tabs" role="tablist">
      {items.map((it) => (
        <button
          key={it.key}
          role="tab"
          aria-selected={value === it.key}
          className={`tab ${value === it.key ? 'active' : ''}`}
          onClick={() => !it.disabled && onChange(it.key)}
          disabled={it.disabled}
          style={it.disabled ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
        >
          {it.icon && <Icon name={it.icon} size={15} />}
          {it.label}
          {it.count !== undefined && <span className="tab-count">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

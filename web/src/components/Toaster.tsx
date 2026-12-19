// 全局 Toast 容器（读取 store 运行期 toasts）
import { useAppStore } from '../store/useAppStore';
import { Icon, type IconName } from './Icons';

const KIND_ICON: Record<string, IconName> = {
  success: 'check',
  error: 'alert',
  warn: 'alert',
  info: 'info',
};

export function Toaster() {
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <div className="toast-host" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <span className="t-ico">
            <Icon name={KIND_ICON[t.kind] ?? 'info'} size={16} />
          </span>
          <span className="grow">{t.message}</span>
          <button className="t-close" onClick={() => dismiss(t.id)} title="关闭">
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

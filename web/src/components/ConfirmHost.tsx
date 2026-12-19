// 全局确认弹窗容器（配合 store.askConfirm 使用）
import { useAppStore } from '../store/useAppStore';
import { Modal } from './ui';
import { Icon } from './Icons';

export function ConfirmHost() {
  const req = useAppStore((s) => s.confirmReq);
  const resolve = useAppStore((s) => s.resolveConfirm);
  if (!req) return null;
  const danger = req.tone === 'danger';
  return (
    <Modal
      open
      title={req.title}
      icon={danger ? 'alert' : 'info'}
      onClose={() => resolve(false)}
      footer={
        <>
          <button className="btn btn-outline" onClick={() => resolve(false)}>
            {req.cancelText ?? '取消'}
          </button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => resolve(true)} autoFocus>
            {req.confirmText ?? '确认'}
          </button>
        </>
      }
    >
      <div className="row top" style={{ gap: 12 }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            flex: '0 0 36px',
            display: 'grid',
            placeItems: 'center',
            background: danger ? 'var(--danger-soft)' : 'var(--primary-soft)',
            color: danger ? 'var(--danger)' : 'var(--primary)',
          }}
        >
          <Icon name={danger ? 'alert' : 'info'} size={19} />
        </div>
        <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, color: 'var(--ink-2)', fontSize: 13.5 }}>
          {req.message}
        </div>
      </div>
    </Modal>
  );
}

import { useEffect, useState } from 'react';
import type { Project, RenderItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { Icon } from '../../components/Icons';
import { Modal, AssetImage } from '../../components/ui';
import { proposalViews } from '../../scene/proposal';
import type { ExportRenderItem } from '../../lib/export/model';
import { downloadDataUrl } from '../../lib/watermark';

type Picture = { label: string; url: string } | { label: string; assetId: string };

export function RenderTab({ project, onEdit }: { project: Project; onEdit: () => void }) {
  const generateRender = useAppStore((s) => s.generateRender);
  const toast = useAppStore((s) => s.addToast);
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState<Picture | null>(null);
  const [images, setImages] = useState<ExportRenderItem[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setImages([]);
    setMessage('');
    setPreview(null);
    const timer = window.setTimeout(async () => {
      try {
        const result = await proposalViews(project);
        if (!active) return;
        setImages(result);
        if (!result.length)
          setMessage(project.points.length ? '开启浏览器硬件加速后，可查看当前布置的 3D 效果。' : '请先添加布置点位。');
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : '无法加载效果图，请重试。');
      } finally {
        if (active) setLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [project, retry]);
  async function refresh(r: RenderItem) {
    if (busy) return;
    setBusy(r.region);
    try {
      if (await generateRender(project.id, r.region)) toast('已更新风格参考图', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : '更新失败', 'error');
    } finally {
      setBusy('');
    }
  }
  return (
    <section>
      <div className="rn-head">
        <div>
          <h2 className="serif" style={{ fontSize: 20, marginBottom: 6 }}>
            布置效果示意
          </h2>
          <p className="small muted">
            根据当前点位、尺寸和灯光生成，与方案书同步。
            {project.venue.photoFit?.share
              ? '已包含授权的现场照片。'
              : project.venue.photoFit
                ? '未授权的现场照片仅在 3D 布置中预览。'
                : ''}
          </p>
        </div>
        <button className="btn btn-outline btn-sm" onClick={onEdit}>
          <Icon name="cube" size={15} />
          调整 3D 布置
        </button>
      </div>
      {loading && (
        <div role="status" className="card card-body row gap-sm">
          <Icon name="refresh" className="spin" size={16} />
          正在生成当前布置的效果图…
        </div>
      )}
      {message && (
        <div role="status" className="notice info">
          {message}
          <button className="btn btn-ghost btn-sm" onClick={() => setRetry((i) => i + 1)}>
            重试
          </button>
        </div>
      )}
      <div className="rn-grid">
        {images.map((r) => (
          <article key={r.id} className="rn-card">
            <button
              className="rn-frame"
              style={{ border: 0, padding: 0 }}
              onClick={() => setPreview({ label: r.regionLabel, url: r.pngDataUrl })}
              aria-label={'放大' + r.regionLabel}
            >
              <img src={r.pngDataUrl} alt={r.regionLabel} style={{ objectFit: 'contain' }} />
            </button>
            <div className="rn-body rn-title-row">
              <b className="rn-title">{r.regionLabel}</b>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => downloadDataUrl(r.pngDataUrl, project.code + '_' + r.regionLabel + '.png')}
              >
                <Icon name="save" size={13} />
                下载图片
              </button>
            </div>
          </article>
        ))}
      </div>
      {!!project.renders.length && (
        <details key={message || 'references'} open={!!message} style={{ marginTop: 22 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>风格参考图（{project.renders.length}）</summary>
          <p className="small muted" style={{ marginBlock: 12 }}>
            用于选择配色与造型，不反映实际点位。可在导出时选择附上这些图片。
          </p>
          <div className="rn-grid">
            {project.renders.map((r) => (
              <article key={r.id} className="rn-card">
                <div className="rn-frame">
                  <AssetImage
                    assetId={r.assetId}
                    alt={r.regionLabel + '风格示意'}
                    onClick={() => setPreview({ label: r.regionLabel + ' · 风格示意', assetId: r.assetId })}
                  />
                </div>
                <div className="rn-body rn-title-row">
                  <b>{r.regionLabel}</b>
                  <button className="btn btn-outline btn-sm" onClick={() => void refresh(r)} disabled={!!busy}>
                    <Icon name="refresh" size={13} className={busy === r.region ? 'spin' : ''} />
                    更新参考图
                  </button>
                </div>
              </article>
            ))}
          </div>
        </details>
      )}
      <Modal open={!!preview} title={preview?.label ?? ''} icon="image" onClose={() => setPreview(null)} size="xwide">
        {preview &&
          ('url' in preview ? (
            <img
              className="rn-preview"
              src={preview.url}
              alt={preview.label}
              style={{ objectFit: 'contain', width: '100%' }}
            />
          ) : (
            <AssetImage assetId={preview.assetId} alt={preview.label} className="rn-preview" fit="contain" />
          ))}
      </Modal>
    </section>
  );
}

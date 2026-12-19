// 向导第 1 步：上传平面图 / 现场照片，并登记素材来源
import { useRef, useState } from 'react';
import type { AssetMeta } from '../../types';
import { SOURCE_TYPES, SOURCE_TYPE_LABEL, fmtDateTime } from '../../lib/constants';
import { getTemplate } from '../../lib/layoutTemplates';
import { useAsset } from '../../hooks/useAsset';
import { Icon } from '../../components/Icons';
import { useAppStore } from '../../store/useAppStore';
import { createAssetFromFile, createAutoPlan } from './helpers';

const ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml';

export function Step1Source({
  planMeta,
  setPlanMeta,
  planAuto,
  setPlanAuto,
  photos,
  setPhotos,
  templateKey,
}: {
  planMeta: AssetMeta | null;
  setPlanMeta: (m: AssetMeta | null) => void;
  planAuto: boolean;
  setPlanAuto: (b: boolean) => void;
  photos: AssetMeta[];
  setPhotos: (updater: (prev: AssetMeta[]) => AssetMeta[]) => void;
  templateKey: string;
}) {
  const addToast = useAppStore((s) => s.addToast);
  const [busy, setBusy] = useState<'' | 'plan' | 'auto' | 'photo'>('');
  const planInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const { url: planUrl } = useAsset(planMeta?.id ?? null);
  const tpl = getTemplate(templateKey);

  const onPickPlan = async (file: File | undefined) => {
    if (!file) return;
    setBusy('plan');
    try {
      const meta = await createAssetFromFile(file, 'plan');
      setPlanAuto(false);
      setPlanMeta(meta);
      addToast('平面图已载入，并保存到本机素材库', 'success');
    } catch (e) {
      addToast(e instanceof Error ? e.message : '平面图读取失败', 'error');
    } finally {
      setBusy('');
      if (planInputRef.current) planInputRef.current.value = '';
    }
  };

  const onUseAutoPlan = async () => {
    setBusy('auto');
    try {
      const meta = await createAutoPlan(getTemplate(templateKey));
      setPlanAuto(true);
      setPlanMeta(meta);
      addToast('已按当前模板生成示例底图（1600px 蓝图）', 'success');
    } catch (e) {
      addToast(e instanceof Error ? e.message : '示例底图生成失败', 'error');
    } finally {
      setBusy('');
    }
  };

  const onPickPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy('photo');
    const added: AssetMeta[] = [];
    try {
      for (const file of Array.from(files)) {
        try {
          added.push(await createAssetFromFile(file, 'photo'));
        } catch (e) {
          addToast(`${file.name}：${e instanceof Error ? e.message : '读取失败'}`, 'error');
        }
      }
      if (added.length) {
        setPhotos((prev) => [...prev, ...added]);
        addToast(`已添加 ${added.length} 张现场照片`, 'success');
      }
    } finally {
      setBusy('');
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const patchPlanMeta = (patch: Partial<AssetMeta>) => {
    if (!planMeta) return;
    setPlanMeta({ ...planMeta, ...patch });
  };
  const patchPhotoMeta = (id: string, patch: Partial<AssetMeta>) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  return (
    <>
      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">
              场馆平面图 <span className="req">*</span>
            </div>
            <div className="card-sub">用于确定场地尺寸和布置位置。请裁去图框和四周留白。</div>
          </div>
          {planMeta ? <span className="badge t-success">已载入</span> : <span className="badge t-warn">待上传</span>}
        </div>
        <div className="card-body">
          <input
            ref={planInputRef}
            type="file"
            accept={ACCEPT}
            hidden
            onChange={(e) => void onPickPlan(e.target.files?.[0])}
          />
          {!planMeta ? (
            <div
              className={`wz-drop${busy === 'plan' || busy === 'auto' ? ' busy' : ''}`}
              onClick={() => {
                if (!busy) planInputRef.current?.click();
              }}
            >
              <div className="wz-drop-ico">
                <Icon name="upload" size={22} />
              </div>
              <div className="wz-drop-title">
                {busy === 'plan' || busy === 'auto' ? '正在读取图片…' : '点击选择场馆平面图'}
              </div>
              <div className="wz-drop-desc">支持 PNG、JPG、WebP 或 SVG，请使用俯视平面图。</div>
              <div className="wz-drop-actions">
                <button
                  className="btn btn-outline btn-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onUseAutoPlan();
                  }}
                  disabled={!!busy}
                >
                  <Icon name="compass" size={14} /> 使用自绘示例底图（{tpl.refW}×{tpl.refH} m）
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="wz-plan-preview">
                {planUrl ? (
                  <img src={planUrl} alt="平面图预览" />
                ) : (
                  <div className="asset-loading" style={{ height: 220 }}>
                    正在载入平面图…
                  </div>
                )}
              </div>
              <div className="wz-plan-bar">
                <div className="wz-plan-info">
                  {planMeta.name} · {planMeta.width}×{planMeta.height}px · {(planMeta.size / 1024).toFixed(0)} KB
                  {planAuto ? ' · 自绘示例底图' : ''}
                </div>
                <div className="row gap-sm">
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => planInputRef.current?.click()}
                    disabled={!!busy}
                  >
                    <Icon name="refresh" size={13} /> 更换平面图
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void onUseAutoPlan()} disabled={!!busy}>
                    <Icon name="wand" size={13} /> 改用示例底图
                  </button>
                  <button
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => {
                      setPlanMeta(null);
                      setPlanAuto(false);
                    }}
                  >
                    <Icon name="x" size={13} /> 移除
                  </button>
                </div>
              </div>
              <div className="grid-2" style={{ marginTop: 14 }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label className="label">图片来源</label>
                  <select
                    className="select"
                    value={planMeta.sourceType}
                    onChange={(e) => patchPlanMeta({ sourceType: e.target.value as AssetMeta['sourceType'] })}
                  >
                    {SOURCE_TYPES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label className="label">来源备注</label>
                  <input
                    className="input"
                    placeholder="如：现场实测自绘 / 物业提供 PDF 转图"
                    value={planMeta.sourceNote}
                    onChange={(e) => patchPlanMeta({ sourceNote: e.target.value })}
                  />
                </div>
              </div>
              <div className="hint" style={{ marginTop: 10 }}>
                当前来源：{SOURCE_TYPE_LABEL[planMeta.sourceType]} · 登记于 {fmtDateTime(planMeta.createdAt)}。
                {planAuto ? '切换第 3 步的布局模板时会自动重绘示例底图。' : ''}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">现场照片（可选）</div>
            <div className="card-sub">
              建议上传能看清地面四处参照点的空场照片。生成后在「3D 布置 → 场地还原」对齐平面图，预览实景合成。
            </div>
          </div>
          <span className="badge t-neutral">{photos.length} 张</span>
        </div>
        <div className="card-body">
          <input
            ref={photoInputRef}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            onChange={(e) => void onPickPhotos(e.target.files)}
          />
          <button
            className="btn btn-outline btn-sm"
            onClick={() => photoInputRef.current?.click()}
            disabled={busy === 'photo'}
          >
            <Icon name="camera" size={14} /> {busy === 'photo' ? '正在读取照片…' : '添加现场照片'}
          </button>
          {photos.length > 0 ? (
            <div className="wz-photo-grid" style={{ marginTop: 14 }}>
              {photos.map((ph) => (
                <PhotoCard
                  key={ph.id}
                  meta={ph}
                  onChange={(patch) => patchPhotoMeta(ph.id, patch)}
                  onRemove={() => setPhotos((prev) => prev.filter((x) => x.id !== ph.id))}
                />
              ))}
            </div>
          ) : (
            <div className="hint" style={{ marginTop: 12 }}>
              尚未添加照片。可跳过此步，后续仍可在工作台查看平面图。
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function PhotoCard({
  meta,
  onChange,
  onRemove,
}: {
  meta: AssetMeta;
  onChange: (patch: Partial<AssetMeta>) => void;
  onRemove: () => void;
}) {
  const { url } = useAsset(meta.id);
  return (
    <div className="photo-card">
      <div className="photo-thumb">
        {url ? <img src={url} alt={meta.name} /> : <div className="asset-loading">载入中…</div>}
      </div>
      <div className="photo-body">
        <div className="photo-name" title={meta.name}>
          {meta.name}
        </div>
        <select
          className="select"
          value={meta.sourceType}
          onChange={(e) => onChange({ sourceType: e.target.value as AssetMeta['sourceType'] })}
        >
          {SOURCE_TYPES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <input
          className="input"
          placeholder="来源备注（可选）"
          value={meta.sourceNote}
          onChange={(e) => onChange({ sourceNote: e.target.value })}
        />
        <button className="btn btn-danger-ghost btn-xs" onClick={onRemove}>
          <Icon name="trash" size={12} /> 移除照片
        </button>
      </div>
    </div>
  );
}

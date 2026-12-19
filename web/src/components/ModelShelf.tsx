import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PointItem, PriceItem, Project } from '../types';
import { inspectFile, type Asset } from '../scene/imported';
import { listRows, storeRecord } from '../lib/businessDb';
import { formatMoney } from '../lib/money';
import { newPoint } from '../scene/layout';
import { validateLayout } from '../lib/geometry';
import { uid } from '../lib/constants';
import { Modal } from './ui';
import { Icon } from './Icons';
import { useAppStore } from '../store/useAppStore';

export function ModelShelf({
  project,
  items,
  query,
  insert,
}: {
  project: Project;
  items: PriceItem[];
  query: string;
  insert: (p: PointItem) => void;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Asset>(),
    [models, setModels] = useState<Asset[]>([]);
  const [agree, setAgree] = useState(false),
    [error, setError] = useState('');
  const toast = useAppStore((s) => s.addToast);
  const rates = items.filter((i) => !/^M-(LIGHT|TRUSS|STAGE|PODIUM)-/.test(i.sku));
  useEffect(() => {
    listRows<Asset>('assets')
      .then(setModels)
      .catch(() => setError('无法读取模型库'));
  }, []);
  const read = async (file: File) => {
    setDraft(undefined);
    setBusy(true);
    setError('');
    setAgree(false);
    try {
      const info = await inspectFile(file);
      setDraft({ ...info, id: uid('model'), name: file.name.replace(/\.glb$/i, '').slice(0, 28), sku: '' });
    } catch (e) {
      setError(e instanceof Error ? e.message : '未能读取模型，请检查格式。');
    } finally {
      setBusy(false);
    }
  };
  const place = async (asset: Asset, save = false) => {
    setBusy(true);
    setError('');
    try {
      const rate = rates.find((i) => i.sku === asset.sku);
      if (!rate) throw Error('请先匹配当前价目表中的有效物料。');
      if (project.points.reduce((n, p) => n + (p.modelTriangles || 0) * p.qty, asset.triangles) > 500000)
        throw Error('导入模型总面数超出 50 万，请精简后再添加。');
      const point = newPoint(rate, project, 1, undefined, {
        modelId: asset.id,
        modelTriangles: asset.triangles,
        icon: 'other',
        spec: { ...asset.spec },
        name: asset.name.trim(),
        zone: '展示区',
        source: '自有模型',
      });
      if (
        validateLayout([...project.points, point], project.venue).some(
          (v) => v.level === 'ERROR' && (v.pointId === point.id || v.otherPointId === point.id)
        )
      )
        throw Error('场地没有匹配的空位，请核对尺寸或调整布局。');
      if (save) await storeRecord('assets', asset.id, asset);
      setOpen(false);
      insert(point);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '未能放入场地';
      if (save) setError(msg);
      else toast(msg, 'warn');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="model-shelf">
      <button
        className="btn btn-outline"
        onClick={() => {
          setOpen(true);
          setDraft(undefined);
          setError('');
        }}
      >
        <Icon name="upload" size={15} />
        导入自有模型
      </button>
      {models
        .filter((a) => a.name.includes(query.trim()))
        .map((a) => (
          <button className="own-model" key={a.id} disabled={busy} onClick={() => place(a)}>
            <img src={a.thumbnail} alt="" />
            <span>
              {a.name}
              <small>
                {a.spec.w} × {a.spec.d} × {a.spec.h} m
              </small>
            </span>
            <Icon name="plus" size={15} />
          </button>
        ))}
      {open &&
        createPortal(
          <Modal
            open
            title="导入自有模型"
            icon="cube"
            onClose={() => {
              if (!busy) setOpen(false);
            }}
            footer={
              <>
                <button className="btn btn-outline" disabled={busy} onClick={() => setOpen(false)}>
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  disabled={
                    busy ||
                    !draft ||
                    !draft.sku ||
                    !agree ||
                    !draft.name.trim() ||
                    Object.values(draft.spec).some((n) => !n || n < 0.05 || n > 50)
                  }
                  onClick={() => draft && place(draft, true)}
                >
                  保存并放入场地
                </button>
              </>
            }
          >
            <div className="model-import">
              <label className="model-pick">
                选择 GLB 模型
                <input
                  aria-label="选择 GLB 模型"
                  type="file"
                  disabled={busy}
                  accept=".glb"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void read(f);
                  }}
                />
              </label>
              <p>静态网格，最多 8 MB、6 万三角面。贴图请嵌入 PNG 或 JPEG。灯光设备请从内置组件库添加。</p>
              {busy && <p>正在处理模型…</p>}
              {error && (
                <p className="t-danger" role="alert">
                  {error}
                </p>
              )}
              {draft && (
                <>
                  <div className="model-meta">
                    <img src={draft.thumbnail} alt="模型预览" />
                    <div>
                      <label>
                        展示名称
                        <input
                          className="input"
                          maxLength={28}
                          value={draft.name}
                          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        />
                      </label>
                      <p>{draft.triangles.toLocaleString()} 个三角面</p>
                    </div>
                  </div>
                  <div className="model-dims">
                    {(['w', 'd', 'h'] as const).map((k, i) => (
                      <label key={k}>
                        {['宽', '深', '高'][i]}（米）
                        <input
                          className="input"
                          type="number"
                          min=".05"
                          max="50"
                          step=".001"
                          value={draft.spec[k] || ''}
                          onChange={(e) => setDraft({ ...draft, spec: { ...draft.spec, [k]: Number(e.target.value) } })}
                        />
                      </label>
                    ))}
                  </div>
                  <label>
                    计价物料
                    <select
                      aria-label="计价物料"
                      className="select"
                      value={draft.sku}
                      onChange={(e) => setDraft({ ...draft, sku: e.target.value })}
                    >
                      <option value="">选择与实物材质及计量单位相符的价格</option>
                      {rates.map((r) => (
                        <option key={r.sku} value={r.sku}>
                          {r.name} · {formatMoney(r.unitPriceExclTax)} / {r.unit}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>按上方尺寸缩放，清单沿用所选物料的材质与单价。模型会保存在此浏览器，可跨项目复用。</p>
                  <label>
                    <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />{' '}
                    我有权使用此模型，并允许将完整 GLB 文件嵌入客户的离线预览。
                  </label>
                </>
              )}
            </div>
          </Modal>,
          document.body
        )}
    </div>
  );
}

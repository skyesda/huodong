// 向导第 3 步：选择布局模板、标定比例尺、划定约束与效果图区域、维护人工/运输费用
import { useState, type MouseEvent } from 'react';
import type { AssetMeta, FeeRow, RenderRegion, Unit } from '../../types';
import { LAYOUT_TEMPLATES, getTemplate } from '../../lib/layoutTemplates';
import { RENDER_REGIONS, UNITS, uid, fmtDateTime, eventTypeLabel } from '../../lib/constants';
import type { Brief } from '../../types';
import { centsToStr, formatMoney, mulQtyPrice } from '../../lib/money';
import { useAsset } from '../../hooks/useAsset';
import { Icon } from '../../components/Icons';
import { useAppStore } from '../../store/useAppStore';

export interface CalibState {
  p1: [number, number] | null;
  p2: [number, number] | null;
  lengthM: string;
}

export function Step3Calibrate({
  templateKey,
  onSelectTemplate,
  planMeta,
  planAuto,
  recommendedKey,
  calib,
  setCalib,
  renderRegions,
  setRenderRegions,
  feeRows,
  setFeeRows,
  brief,
}: {
  templateKey: string;
  onSelectTemplate: (key: string) => void;
  planMeta: AssetMeta | null;
  planAuto: boolean;
  recommendedKey: string;
  calib: CalibState;
  setCalib: (next: CalibState) => void;
  renderRegions: RenderRegion[];
  setRenderRegions: (next: RenderRegion[]) => void;
  feeRows: FeeRow[];
  setFeeRows: (updater: (prev: FeeRow[]) => FeeRow[]) => void;
  brief: Brief;
}) {
  const addToast = useAppStore((s) => s.addToast);
  const { url: planUrl } = useAsset(planMeta?.id ?? null);
  const [tplBusy, setTplBusy] = useState(false);
  const tpl = getTemplate(templateKey);

  const lenNum = Number(calib.lengthM);
  const validLen = Number.isFinite(lenNum) && lenNum > 0 && lenNum <= 800;
  const distPx = calib.p1 && calib.p2 ? Math.hypot(calib.p2[0] - calib.p1[0], calib.p2[1] - calib.p1[1]) : 0;
  const ppm = distPx > 0 && validLen ? distPx / lenNum : 0;

  const clickCalib = (e: MouseEvent<HTMLDivElement>) => {
    if (!planMeta) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(planMeta.width, ((e.clientX - rect.left) / rect.width) * planMeta.width));
    const y = Math.max(0, Math.min(planMeta.height, ((e.clientY - rect.top) / rect.height) * planMeta.height));
    const pt: [number, number] = [Math.round(x), Math.round(y)];
    if (!calib.p1 || (calib.p1 && calib.p2)) {
      setCalib({ ...calib, p1: pt, p2: null });
    } else {
      setCalib({ ...calib, p2: pt });
    }
  };

  const useFullWidth = () => {
    if (!planMeta) return;
    setCalib({ p1: [0, 0], p2: [planMeta.width, 0], lengthM: String(tpl.refW) });
  };
  const useFullHeight = () => {
    if (!planMeta) return;
    setCalib({ p1: [0, 0], p2: [0, planMeta.height], lengthM: String(tpl.refH) });
  };

  const toggleRegion = (r: RenderRegion) => {
    if (renderRegions.includes(r)) {
      if (renderRegions.length <= 1) {
        addToast('至少保留 1 个效果图区域', 'warn');
        return;
      }
      setRenderRegions(renderRegions.filter((x) => x !== r));
    } else {
      setRenderRegions([...renderRegions, r]);
    }
  };

  const patchFee = (id: string, patch: Partial<FeeRow>) => {
    setFeeRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };
  const addFee = (category: 'labor' | 'transport') => {
    setFeeRows((prev) => [
      ...prev,
      {
        id: uid('fee'),
        category,
        name: category === 'labor' ? '新增人工项' : '新增运输项',
        spec: '',
        unit: '项',
        qty: '1',
        unitPrice: '0.00',
        remark: '',
      },
    ]);
  };

  const feesTotalCents = feeRows.reduce((sum, r) => {
    try {
      if (!/^\d+(\.\d{1,2})?$/.test(r.qty.trim())) return sum;
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(r.unitPrice.trim())) return sum;
      return sum + mulQtyPrice(r.qty.trim(), r.unitPrice.trim());
    } catch {
      return sum;
    }
  }, 0n);

  return (
    <>
      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">布局模板</div>
            <div className="card-sub">按活动类型与场地推荐点位组合，可在生成后继续拖拽微调</div>
          </div>
          <span className="badge t-neutral">
            当前：{tpl.refW} × {tpl.refH} m
          </span>
        </div>
        <div className="card-body">
          <div className="wz-tpl-grid">
            {LAYOUT_TEMPLATES.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`tpl-card${templateKey === t.key ? ' active' : ''}`}
                onClick={async () => {
                  if (t.key === templateKey || tplBusy) return;
                  setTplBusy(true);
                  await onSelectTemplate(t.key);
                  setTplBusy(false);
                }}
              >
                <b>
                  {t.label}
                  {t.key === recommendedKey && <span className="badge t-success">推荐</span>}
                </b>
                <div className="row gap-sm">
                  <span className="tpl-size">
                    {t.refW} × {t.refH} m
                  </span>
                  <span className="tpl-hint">
                    {t.venueType === 'indoor' ? '室内' : '户外'} · {t.points.length} 个基准点位
                  </span>
                </div>
                <p>{t.desc}</p>
                <span className="tpl-hint">{t.eventHint}</span>
              </button>
            ))}
          </div>
          <div className="hint" style={{ marginTop: 10 }}>
            推荐模板依据：活动类型「{eventTypeLabel(brief.eventType)}」、场地「
            {brief.venueType === 'indoor' ? '室内' : '户外'}」自动匹配
            {templateKey === recommendedKey
              ? '（当前已采用推荐模板）'
              : `（推荐：${getTemplate(recommendedKey).label}）`}
            。{planAuto ? ' 示例底图会随模板切换自动重绘为对应尺寸。' : ''}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">比例尺标定</div>
            <div className="card-sub">在平面图上依次点击两点，并填写这两点之间的实际距离（米）</div>
          </div>
          {ppm > 0 ? <span className="badge t-success">已标定</span> : <span className="badge t-warn">待标定</span>}
        </div>
        <div className="card-body">
          {!planMeta ? (
            <div className="notice warn">
              <span className="n-ico">
                <Icon name="alert" size={16} />
              </span>
              <div>尚未上传平面图，请返回第 1 步上传平面图或使用自绘示例底图。</div>
            </div>
          ) : (
            <div className="wz-calib-board">
              <div className="calib-canvas" onClick={clickCalib} title="点击依次选择标定线段的两个端点">
                {planUrl ? (
                  <img src={planUrl} alt="标定平面图" draggable={false} />
                ) : (
                  <div className="asset-loading" style={{ height: 300 }}>
                    正在载入平面图…
                  </div>
                )}
                {planUrl && calib.p1 && calib.p2 && (
                  <svg aria-hidden="true">
                    <line
                      x1={`${(calib.p1[0] / planMeta.width) * 100}%`}
                      y1={`${(calib.p1[1] / planMeta.height) * 100}%`}
                      x2={`${(calib.p2[0] / planMeta.width) * 100}%`}
                      y2={`${(calib.p2[1] / planMeta.height) * 100}%`}
                      stroke="#E0642A"
                      strokeWidth={2.5}
                      strokeDasharray="7 5"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                )}
                {planUrl && calib.p1 && (
                  <>
                    <span
                      className="calib-pt"
                      style={{
                        left: `${(calib.p1[0] / planMeta.width) * 100}%`,
                        top: `${(calib.p1[1] / planMeta.height) * 100}%`,
                      }}
                    >
                      A
                    </span>
                    <span
                      className="calib-measure"
                      style={{
                        left: `${(calib.p1[0] / planMeta.width) * 100}%`,
                        top: `${(calib.p1[1] / planMeta.height) * 100}%`,
                        marginTop: -22,
                      }}
                    >
                      A（{calib.p1[0]}, {calib.p1[1]} px）
                    </span>
                  </>
                )}
                {planUrl && calib.p2 && (
                  <span
                    className="calib-pt p2"
                    style={{
                      left: `${(calib.p2[0] / planMeta.width) * 100}%`,
                      top: `${(calib.p2[1] / planMeta.height) * 100}%`,
                    }}
                  >
                    B
                  </span>
                )}
              </div>

              <div className="calib-side">
                <div className="row gap-sm wrap">
                  <button className="btn btn-outline btn-sm" onClick={useFullWidth}>
                    <Icon name="ruler" size={13} /> 图宽 = {tpl.refW} m
                  </button>
                  <button className="btn btn-outline btn-sm" onClick={useFullHeight}>
                    <Icon name="ruler" size={13} /> 图高 = {tpl.refH} m
                  </button>
                </div>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setCalib({ p1: null, p2: null, lengthM: String(tpl.refW) })}
                >
                  <Icon name="rotate" size={13} /> 清空重新标定
                </button>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label className="label req">A–B 实际距离（米）</label>
                  <div className="input-wrap suffix">
                    <input
                      className="input mono"
                      inputMode="decimal"
                      aria-label="A–B 实际距离（米）"
                      value={calib.lengthM}
                      onChange={(e) => setCalib({ ...calib, lengthM: e.target.value.replace(/[^\d.]/g, '') })}
                    />
                    <span>m</span>
                  </div>
                  {calib.lengthM !== '' && !validLen && <div className="error-text">距离需为 0–800 米之间的数字</div>}
                </div>
                <div className="calib-readout">
                  {!calib.p1 && <>请在左侧平面图上点击第 1 个端点 A。</>}
                  {calib.p1 && !calib.p2 && (
                    <>
                      已选 A 点：像素 ({calib.p1[0]}, {calib.p1[1]})<br />
                      请继续点击第 2 个端点 B。
                    </>
                  )}
                  {calib.p1 && calib.p2 && (
                    <>
                      A：({calib.p1[0]}, {calib.p1[1]}) px
                      <br />
                      B：({calib.p2[0]}, {calib.p2[1]}) px
                      <br />
                      像素距离：<b>{distPx.toFixed(1)} px</b>
                      <br />
                      比例尺：<b>{ppm > 0 ? `${ppm.toFixed(2)} px/m` : '—'}</b>
                      <br />
                      图像尺寸：{planMeta.width} × {planMeta.height} px
                    </>
                  )}
                </div>
                <div className="hint">
                  按整幅底图标定场地，上传前请裁去图框和留白。
                  {ppm > 0
                    ? `场地约 ${(planMeta.width / ppm).toFixed(2)} × ${(planMeta.height / ppm).toFixed(2)} m，点位图与 3D 布置共用此比例。`
                    : '请选择两个不同的端点。'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">风格参考区域</div>
            <div className="card-sub">选择需要生成风格参考图的区域。</div>
          </div>
          <span className="badge t-neutral">
            已选 {renderRegions.length} / {RENDER_REGIONS.length}
          </span>
        </div>
        <div className="card-body">
          <div className="grid-3">
            {RENDER_REGIONS.map((r) => {
              const on = renderRegions.includes(r.value);
              return (
                <button
                  key={r.value}
                  type="button"
                  className={`pick-card${on ? ' active' : ''}`}
                  onClick={() => toggleRegion(r.value)}
                >
                  <div className="pc-title">
                    {r.label}
                    <span className="pc-check">{on ? <Icon name="check" size={13} /> : null}</span>
                  </div>
                  <div className="pc-desc">{r.prompt}</div>
                </button>
              );
            })}
          </div>
          <div className="hint" style={{ marginTop: 10 }}>
            最终效果图会根据布置点位生成，并标注「示意」。
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">人工与运输费用</div>
            <div className="card-sub">费用会计入报价，请注明每项的计价依据。</div>
          </div>
          <div className="row gap-sm">
            <button className="btn btn-outline btn-sm" onClick={() => addFee('labor')}>
              <Icon name="plus" size={13} /> 人工项
            </button>
            <button className="btn btn-outline btn-sm" onClick={() => addFee('transport')}>
              <Icon name="plus" size={13} /> 运输项
            </button>
          </div>
        </div>
        <div className="card-body">
          {feeRows.length === 0 && <div className="hint">暂无费用行，可点击右上角添加人工或运输项。</div>}
          {feeRows.map((r) => {
            const qtyOk = /^\d+(\.\d{1,2})?$/.test(r.qty.trim()) && Number(r.qty) > 0;
            const priceOk = /^\d{1,9}(\.\d{1,2})?$/.test(r.unitPrice.trim());
            let sub = '—';
            try {
              if (qtyOk && priceOk) sub = formatMoney(centsToStr(mulQtyPrice(r.qty.trim(), r.unitPrice.trim())));
            } catch {
              sub = '—';
            }
            return (
              <div key={r.id}>
                <div className="wz-fee-row">
                  <select
                    className="select"
                    value={r.category}
                    onChange={(e) => patchFee(r.id, { category: e.target.value as FeeRow['category'] })}
                  >
                    <option value="labor">人工</option>
                    <option value="transport">运输</option>
                  </select>
                  <input
                    className={`input${!r.name.trim() ? ' invalid' : ''}`}
                    placeholder="费用名称"
                    value={r.name}
                    onChange={(e) => patchFee(r.id, { name: e.target.value })}
                  />
                  <input
                    className="input"
                    placeholder="规格 / 说明"
                    value={r.spec}
                    onChange={(e) => patchFee(r.id, { spec: e.target.value })}
                  />
                  <select
                    className="select"
                    value={r.unit}
                    onChange={(e) => patchFee(r.id, { unit: e.target.value as Unit })}
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <input
                    className={`input mono${qtyOk ? '' : ' invalid'}`}
                    placeholder="数量"
                    inputMode="decimal"
                    value={r.qty}
                    onChange={(e) => patchFee(r.id, { qty: e.target.value.replace(/[^\d.]/g, '') })}
                  />
                  <input
                    className={`input mono${priceOk ? '' : ' invalid'}`}
                    placeholder="未税单价"
                    inputMode="decimal"
                    value={r.unitPrice}
                    onChange={(e) => patchFee(r.id, { unitPrice: e.target.value.replace(/[^\d.]/g, '') })}
                  />
                  <button
                    className="btn btn-danger-ghost btn-icon btn-sm"
                    title="删除该费用行"
                    onClick={() => setFeeRows((prev) => prev.filter((x) => x.id !== r.id))}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
                <div className="row wrap" style={{ gap: 8, margin: '-2px 0 9px' }}>
                  <span className="tiny faint mono" style={{ width: 84 }}>
                    {sub}
                  </span>
                  <input
                    className={`input input-sm${r.remark.trim() ? '' : ' invalid'}`}
                    style={{ flex: 1, minWidth: 240 }}
                    placeholder="备注（必填）：计价口径、是否含装卸等"
                    value={r.remark}
                    onChange={(e) => patchFee(r.id, { remark: e.target.value })}
                  />
                </div>
              </div>
            );
          })}
          <div className="hr" />
          <div className="row between">
            <span className="small muted">共 {feeRows.length} 项费用 · 请在提交前补齐名称、数量、单价与备注</span>
            <span className="strong mono">小计 {formatMoney(centsToStr(feesTotalCents))}</span>
          </div>
        </div>
      </div>

      <div className="hint">
        费用行默认按示例填写（人工 ¥1,800 + 运输
        ¥600），可按实际项目调整；所有费用行在报价单中对账校验，缺备注会阻止对账通过。
        {calib.p1 && calib.p2 && validLen ? ` 当前标定 ${ppm.toFixed(2)} px/m。` : ''} 模板基准点位 {tpl.points.length}{' '}
        个，生成于 {fmtDateTime(new Date().toISOString())} 前的素材库。
      </div>
    </>
  );
}

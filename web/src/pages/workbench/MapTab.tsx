// 工作台 · 点位图标签：Konva 交互画布（拖拽/选中/旋转/尺寸/换物料）+ 几何校验面板
import { useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Image as KImage, Rect, Line, Group, Text, Circle } from 'react-konva';
import type Konva from 'konva';
import type { PointItem, Project } from '../../types';
import { ICON_OPTIONS, MAX_POINTS, ZONES_DEFAULT } from '../../lib/constants';
import { clampToBounds, countByLevel, polygonBounds, snapMeters, validateLayout } from '../../lib/geometry';
import { useAsset } from '../../hooks/useAsset';
import { footprint, unitOffset } from '../../lib/footprint';
import { useAppStore } from '../../store/useAppStore';
import { Icon } from '../../components/Icons';
import { Switch } from '../../components/ui';
import type { Category } from '../../types';
import { CATEGORY_LABEL } from '../../lib/constants';

import { zoneColor } from '../../lib/export/pointMap';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function MapTab({ project }: { project: Project }) {
  const updateProject = useAppStore((s) => s.updateProject);
  const commitProject = useAppStore((s) => s.commitProject);
  const addToast = useAppStore((s) => s.addToast);
  const priceTables = useAppStore((s) => s.priceTables);
  const { url: planUrl } = useAsset(project.venue.planAssetId || project.planAssetId);

  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showVio, setShowVio] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const hostRef = useRef<HTMLDivElement>(null);
  const dragBeforeRef = useRef<Project | null>(null);
  const [viewW, setViewW] = useState(900);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => setViewW(Math.max(320, el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!planUrl) {
      setImgEl(null);
      return;
    }
    let alive = true;
    const img = new window.Image();
    img.onload = () => {
      if (alive) setImgEl(img);
    };
    img.onerror = () => {
      if (alive) setImgEl(null);
    };
    img.src = planUrl;
    return () => {
      alive = false;
    };
  }, [planUrl]);

  const venue = project.venue;
  const bounds = useMemo(() => polygonBounds(venue.boundary), [venue.boundary]);
  const imgW = Math.max(1, venue.imageWidthPx || 1600);
  const imgH = Math.max(1, venue.imageHeightPx || 900);
  const spanX = Math.max(0.01, bounds.maxX - bounds.minX);
  const spanY = Math.max(0.01, bounds.maxY - bounds.minY);
  const sx = imgW / spanX; // 米 → 图像像素（x 方向）
  const sy = imgH / spanY;
  const viewH = Math.round((viewW * imgH) / imgW);
  const stageScale = viewW / imgW;

  const violations = useMemo(() => validateLayout(project.points, venue), [project.points, venue]);
  const cnt = useMemo(() => countByLevel(violations), [violations]);
  const selected = project.points.find((p) => p.id === selectedId) ?? null;

  const priceTable = priceTables.find((t) => t.id === project.priceTableId) ?? priceTables[0];
  const curItems = useMemo(() => {
    try {
      const v =
        priceTable?.versions.find((x) => x.version === priceTable.currentVersion) ??
        priceTable?.versions[priceTable.versions.length - 1];
      return (v?.items ?? []).filter((i) => i.enabled);
    } catch {
      return [];
    }
  }, [priceTable]);

  const patchPoint = (id: string, patch: Partial<PointItem>, withHistory = true) => {
    updateProject(
      project.id,
      (d) => {
        const p = d.points.find((x) => x.id === id);
        if (p) Object.assign(p, patch);
      },
      { history: withHistory }
    );
  };

  const removePoint = (id: string) => {
    const p = project.points.find((x) => x.id === id);
    updateProject(project.id, (d) => {
      d.points = d.points.filter((x) => x.id !== id);
    });
    setSelectedId(null);
    addToast(`已删除点位「${p?.name ?? ''}」，可撤销`, 'info');
  };

  const addPoint = () => {
    if (project.points.length >= MAX_POINTS) {
      addToast(`点位数量已达上限 ${MAX_POINTS}`, 'warn');
      return;
    }
    const newId = `pt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const item = curItems.find((i) => i.category === 'material') ?? curItems[0];
    updateProject(project.id, (d) => {
      d.points.push({
        id: newId,
        name: '新增点位',
        zone: '展示区',
        icon: 'other',
        spec: { w: 1, d: 1, h: 1 },
        materialSku: item?.sku ?? 'M-SIGN-01',
        x: Math.round(cx * 2) / 2,
        y: Math.round(cy * 2) / 2,
        rotation: 0,
        qty: 1,
        zOrder: d.points.length,
        source: '手动新增',
      });
    });
    setSelectedId(newId);
    addToast('已在场地中心新增点位，可在右侧属性面板修改', 'success');
  };

  const vioPointIds = useMemo(() => {
    const m = new Map<string, 'ERROR' | 'WARN'>();
    for (const v of violations) {
      const cur = m.get(v.pointId);
      if (cur === 'ERROR') continue;
      if (!cur || v.level === 'ERROR') m.set(v.pointId, v.level);
    }
    return m;
  }, [violations]);

  const sortedPoints = useMemo(() => [...project.points].sort((a, b) => a.zOrder - b.zOrder), [project.points]);
  const zonesUsed = useMemo(() => {
    const set = new Set<string>(ZONES_DEFAULT);
    for (const p of project.points) set.add(p.zone);
    return Array.from(set);
  }, [project.points]);

  return (
    <div className="map-wrap">
      <div className="map-stage-card">
        <div className="map-toolbar">
          <span className="row gap-sm">
            <Icon name="map" size={15} style={{ color: 'var(--primary)' }} />
            <b className="small">点位图编辑</b>
          </span>
          <span className="sep" />
          <button className="btn btn-outline btn-sm" onClick={addPoint}>
            <Icon name="plus" size={13} /> 新增点位
          </button>
          <span className="row gap-sm small muted">
            <Switch on={showLabels} onChange={setShowLabels} /> 显示名称
          </span>
          <span className="row gap-sm small muted">
            <Switch on={showVio} onChange={setShowVio} /> 校验标记
          </span>
          <span className="grow" />
          <span className="map-hint">拖拽点位可移动（0.5m 吸附），点击选中后在右侧修改属性</span>
        </div>
        <div className="map-canvas-host" ref={hostRef}>
          {views(
            project,
            venue,
            imgEl,
            viewW,
            viewH,
            stageScale,
            bounds,
            sx,
            sy,
            selectedId,
            setSelectedId,
            sortedPoints,
            showLabels,
            showVio,
            vioPointIds,
            dragBeforeRef,
            commitProject,
            clone,
            addToast
          )}
        </div>
        <div className="card-foot" style={{ borderRadius: 0 }}>
          <div className="map-legend">
            {Array.from(new Set(project.points.map((p) => p.zone))).map((z) => (
              <span className="map-legend-item" key={z}>
                <i style={{ background: zoneColor(z) }} /> {z}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="map-side">
        {selected ? (
          <div className="card">
            <div className="card-head">
              <div className="card-title">点位属性</div>
              <button className="btn btn-danger-ghost btn-sm" onClick={() => removePoint(selected.id)}>
                <Icon name="trash" size={13} /> 删除
              </button>
            </div>
            <div className="card-body">
              <div className="prop-grid">
                <div className="full">
                  <label className="label">名称</label>
                  <input
                    className="input input-sm"
                    key={selected.id + ':name:' + selected.name}
                    defaultValue={selected.name}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== selected.name) patchPoint(selected.id, { name: v });
                    }}
                  />
                </div>
                <div>
                  <label className="label">分区</label>
                  <select
                    className="select input-sm"
                    value={selected.zone}
                    onChange={(e) => patchPoint(selected.id, { zone: e.target.value })}
                  >
                    {zonesUsed.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">图标类型</label>
                  <select
                    className="select input-sm"
                    value={selected.icon}
                    onChange={(e) => patchPoint(selected.id, { icon: e.target.value })}
                  >
                    {ICON_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">宽 W（m）</label>
                  <input
                    className="input input-sm mono"
                    key={selected.id + ':w:' + selected.spec.w}
                    type="number"
                    min={0.1}
                    step={0.1}
                    defaultValue={selected.spec.w}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 0.1 && v !== selected.spec.w)
                        patchPoint(selected.id, { spec: { ...selected.spec, w: Math.round(v * 100) / 100 } });
                    }}
                  />
                </div>
                <div>
                  <label className="label">深 D（m）</label>
                  <input
                    className="input input-sm mono"
                    key={selected.id + ':d:' + selected.spec.d}
                    type="number"
                    min={0.1}
                    step={0.1}
                    defaultValue={selected.spec.d}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 0.1 && v !== selected.spec.d)
                        patchPoint(selected.id, { spec: { ...selected.spec, d: Math.round(v * 100) / 100 } });
                    }}
                  />
                </div>
                <div>
                  <label className="label">高 H（m）</label>
                  <input
                    className="input input-sm mono"
                    key={selected.id + ':h:' + selected.spec.h}
                    type="number"
                    min={0.1}
                    step={0.1}
                    defaultValue={selected.spec.h}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 0.1 && v !== selected.spec.h)
                        patchPoint(selected.id, { spec: { ...selected.spec, h: Math.round(v * 100) / 100 } });
                    }}
                  />
                </div>
                <div>
                  <label className="label">旋转（°）</label>
                  <input
                    className="input input-sm mono"
                    key={selected.id + ':rot:' + selected.rotation}
                    type="number"
                    step={5}
                    defaultValue={selected.rotation}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v !== selected.rotation)
                        patchPoint(selected.id, { rotation: Math.round(v) });
                    }}
                  />
                </div>
                <div>
                  <label className="label">数量</label>
                  <input
                    className="input input-sm mono"
                    key={selected.id + ':qty:' + selected.qty}
                    type="number"
                    min={1}
                    step={1}
                    defaultValue={selected.qty}
                    onBlur={(e) => {
                      const v = Math.round(Number(e.target.value));
                      if (Number.isInteger(v) && v >= 1 && v <= 200 && v !== selected.qty)
                        patchPoint(selected.id, { qty: v });
                      else e.target.value = String(selected.qty);
                    }}
                  />
                </div>
                <div>
                  <label className="label">中心 X（m）</label>
                  <input
                    className="input input-sm mono"
                    key={selected.id + ':x:' + selected.x}
                    type="number"
                    step={0.5}
                    defaultValue={selected.x}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v !== selected.x)
                        patchPoint(selected.id, { x: Math.round(v * 100) / 100 });
                    }}
                  />
                </div>
                <div>
                  <label className="label">中心 Y（m）</label>
                  <input
                    className="input input-sm mono"
                    key={selected.id + ':y:' + selected.y}
                    type="number"
                    step={0.5}
                    defaultValue={selected.y}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v !== selected.y)
                        patchPoint(selected.id, { y: Math.round(v * 100) / 100 });
                    }}
                  />
                </div>
                <div className="full">
                  <label className="label">关联物料</label>
                  <select
                    className="select input-sm"
                    value={selected.materialSku}
                    onChange={(e) => patchPoint(selected.id, { materialSku: e.target.value })}
                  >
                    {!curItems.some((i) => i.sku === selected.materialSku) && (
                      <option value={selected.materialSku}>{selected.materialSku}（未在当前价格表）</option>
                    )}
                    {(['material', 'labor', 'transport'] as Category[]).map((cat) => {
                      const list = curItems.filter((i) => i.category === cat);
                      if (!list.length) return null;
                      return (
                        <optgroup key={cat} label={CATEGORY_LABEL[cat]}>
                          {list.map((i) => (
                            <option key={i.sku} value={i.sku}>
                              {i.sku} · {i.name}（¥{i.unitPriceExclTax}/{i.unit}）
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                  <div className="hint">更换物料会同步更新清单和报价。</div>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        <div className="card">
          <div className="card-head">
            <div className="card-title">几何校验</div>
            <span className="row gap-sm">
              {cnt.errors > 0 && <span className="badge t-danger">{cnt.errors} 错误</span>}
              {cnt.warns > 0 && <span className="badge t-warn">{cnt.warns} 提醒</span>}
              {cnt.errors === 0 && cnt.warns === 0 && <span className="badge t-success">全部通过</span>}
            </span>
          </div>
          <div className="card-body" style={{ maxHeight: 230, overflow: 'auto' }}>
            {violations.length === 0 && (
              <div className="small muted row gap-sm">
                <Icon name="check" size={14} style={{ color: 'var(--success)' }} /> 未发现越界、碰撞、压占通道或重叠
              </div>
            )}
            {violations.map((v, i) => (
              <button
                key={i}
                className={`vio-item ${v.level}`}
                onClick={() => {
                  setSelectedId(v.pointId);
                  setShowVio(true);
                }}
              >
                <Icon
                  name={v.level === 'ERROR' ? 'alert' : 'info'}
                  size={13}
                  style={{ marginTop: 2, flex: '0 0 auto' }}
                />
                <span>{v.message}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-title">点位列表</div>
            <span className="badge t-neutral">{project.points.length}</span>
          </div>
          <div className="card-body" style={{ paddingTop: 8, paddingBottom: 10 }}>
            <div className="map-list">
              {sortedPoints.map((p) => (
                <button
                  key={p.id}
                  className={`map-list-item${p.id === selectedId ? ' active' : ''}`}
                  onClick={() => setSelectedId(p.id)}
                >
                  <span className="dotp" style={{ background: zoneColor(p.zone) }} />
                  <span className="nm">{p.name}</span>
                  <span className="meta">
                    ×{p.qty}
                    {vioPointIds.get(p.id) === 'ERROR' && <span className="t-danger"> · 冲突</span>}
                    {vioPointIds.get(p.id) === 'WARN' && <span className="t-warn"> · 提醒</span>}
                  </span>
                </button>
              ))}
              {project.points.length === 0 && (
                <div className="small muted">暂无点位，可点击右上角「新增点位」或重新生成。</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 画布渲染（拆成独立函数避免主组件过长） */
function views(
  project: Project,
  venue: Project['venue'],
  imgEl: HTMLImageElement | null,
  viewW: number,
  viewH: number,
  stageScale: number,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  sx: number,
  sy: number,
  selectedId: string | null,
  setSelectedId: (id: string | null) => void,
  sortedPoints: PointItem[],
  showLabels: boolean,
  showVio: boolean,
  vioPointIds: Map<string, 'ERROR' | 'WARN'>,
  dragBeforeRef: { current: Project | null },
  commitProject: (id: string, before: Project, next: Project) => void,
  clone: <T>(v: T) => T,
  addToast: (m: string, k?: 'success' | 'error' | 'info' | 'warn') => void
) {
  void addToast;
  const toPxX = (m: number) => (m - bounds.minX) * sx;
  const toPxY = (m: number) => (m - bounds.minY) * sy;

  const handleDragStart = () => {
    dragBeforeRef.current = clone(project);
  };
  const handleDragEnd = (p: PointItem, e: Konva.KonvaEventObject<DragEvent>) => {
    const before = dragBeforeRef.current ?? clone(project);
    dragBeforeRef.current = null;
    const node = e.target;
    let mx = node.x() / sx + bounds.minX;
    let my = node.y() / sy + bounds.minY;
    mx = snapMeters(mx, 0.5);
    my = snapMeters(my, 0.5);
    const [cx, cy] = clampToBounds(mx, my, bounds);
    const next = clone(before);
    const tp = next.points.find((x) => x.id === p.id);
    if (!tp) return;
    if (tp.x === cx && tp.y === cy) {
      node.position({ x: toPxX(tp.x), y: toPxY(tp.y) });
      return;
    }
    tp.x = cx;
    tp.y = cy;
    commitProject(project.id, before, next);
  };

  const boundaryPts = venue.boundary.flatMap(([x, y]) => [toPxX(x), toPxY(y)]);

  return (
    <div style={{ width: viewW, height: viewH, position: 'relative' }}>
      <Stage
        width={viewW}
        height={viewH}
        scaleX={stageScale}
        scaleY={stageScale}
        onMouseDown={(e) => {
          if (e.target === e.target.getStage()) setSelectedId(null);
        }}
      >
        <Layer listening={false}>
          {imgEl ? (
            <KImage image={imgEl} x={0} y={0} width={venue.imageWidthPx || 1600} height={venue.imageHeightPx || 900} />
          ) : (
            <Rect x={0} y={0} width={venue.imageWidthPx || 1600} height={venue.imageHeightPx || 900} fill="#f4f6f9" />
          )}
          {/* 边界 */}
          <Line points={boundaryPts} closed stroke="#1F4E8C" strokeWidth={3} dash={[14, 8]} />
          {/* 主通道 */}
          {venue.aisles.map((a) => (
            <Line
              key={a.id}
              points={[toPxX(a.x1), toPxY(a.y1), toPxX(a.x2), toPxY(a.y2)]}
              stroke="#2E86C1"
              strokeWidth={a.widthM * sx}
              opacity={0.14}
              lineCap="round"
              dash={[18, 10]}
            />
          ))}
          {venue.aisles.map((a) => (
            <Line
              key={a.id + ':c'}
              points={[toPxX(a.x1), toPxY(a.y1), toPxX(a.x2), toPxY(a.y2)]}
              stroke="#2E86C1"
              strokeWidth={2}
              opacity={0.6}
              dash={[12, 8]}
            />
          ))}
          {/* 承重墙/柱 */}
          {venue.walls.map((w) => (
            <Rect
              key={w.id}
              x={toPxX(w.x)}
              y={toPxY(w.y)}
              width={Math.max(4, w.w * sx)}
              height={Math.max(4, w.d * sy)}
              fill="#33404f"
              stroke="#1b2430"
              strokeWidth={1}
            />
          ))}
          {/* 门洞 */}
          {venue.doors.map((d) => {
            const cx = toPxX(d.x);
            const cy = toPxY(d.y);
            const half = (d.w * sx) / 2;
            const rad = ((d.angleDeg || 0) * Math.PI) / 180;
            const dx = Math.cos(rad) * half;
            const dy = Math.sin(rad) * half;
            return (
              <Group key={d.id}>
                <Line
                  points={[cx - dx, cy - dy, cx + dx, cy + dy]}
                  stroke="#E0642A"
                  strokeWidth={10}
                  opacity={0.28}
                  lineCap="round"
                />
                <Line points={[cx - dx, cy - dy, cx + dx, cy + dy]} stroke="#E0642A" strokeWidth={3} lineCap="round" />
              </Group>
            );
          })}
        </Layer>

        <Layer>
          {sortedPoints.map((p) => {
            const size = footprint(p);
            const wpx = Math.max(2, size.w * sx);
            const dpx = Math.max(2, size.d * sy);
            const cx = toPxX(p.x);
            const cy = toPxY(p.y);
            const color = zoneColor(p.zone);
            const labelSize = Math.max(10, Math.min(22, 11 / stageScale));
            const label = p.icon === 'upright' ? p.name.replace(/^桁架立柱（(.+)）$/, '立柱$1') : p.name;
            const stageLabel = p.icon === 'stage' && dpx > labelSize * 2.6;
            const isSel = p.id === selectedId;
            const vio = showVio ? vioPointIds.get(p.id) : undefined;
            return (
              <Group
                key={p.id}
                x={cx}
                y={cy}
                draggable
                onMouseDown={() => setSelectedId(p.id)}
                onTap={() => setSelectedId(p.id)}
                onDragStart={handleDragStart}
                onDragEnd={(e) => handleDragEnd(p, e)}
                onMouseEnter={(e) => {
                  const st = e.target.getStage();
                  if (st) st.container().style.cursor = 'move';
                }}
                onMouseLeave={(e) => {
                  const st = e.target.getStage();
                  if (st) st.container().style.cursor = 'default';
                }}
              >
                <Group rotation={p.rotation || 0}>
                  <Rect
                    width={wpx}
                    height={dpx}
                    offsetX={wpx / 2}
                    offsetY={dpx / 2}
                    fill={p.icon === 'lectern' ? '#E8B056' : size.n > 1 ? color + '30' : color}
                    opacity={0.86}
                    stroke={vio === 'ERROR' ? '#C6362C' : isSel ? '#E0642A' : '#ffffff'}
                    strokeWidth={isSel || vio ? 4 : 1.5}
                    cornerRadius={2}
                  />
                  {size.n > 1 &&
                    Array.from({ length: size.n }, (_, i) => {
                      const { x, z } = unitOffset(size, i);
                      return (
                        <Rect
                          key={i}
                          listening={false}
                          x={x * sx}
                          y={z * sy}
                          width={p.spec.w * sx}
                          height={p.spec.d * sy}
                          offsetX={(p.spec.w * sx) / 2}
                          offsetY={(p.spec.d * sy) / 2}
                          fill={color}
                          cornerRadius={4}
                          opacity={0.88}
                        />
                      );
                    })}
                </Group>
                {isSel && (
                  <Circle x={0} y={0} radius={5} fill="#E0642A" stroke="#fff" strokeWidth={2} listening={false} />
                )}
                {showVio && vio === 'ERROR' && (
                  <Group x={wpx / 2 - 4} y={-dpx / 2 - 4} listening={false}>
                    <Circle radius={13} fill="#C6362C" stroke="#fff" strokeWidth={2} />
                    <Text text="!" x={-3} y={-10} fontSize={18} fontStyle="bold" fill="#fff" />
                  </Group>
                )}
                {showLabels && (
                  <Text
                    x={0}
                    y={
                      stageLabel
                        ? -labelSize * 1.25
                        : p.icon === 'backdrop'
                          ? -dpx / 2 - labelSize * 1.4
                          : Math.max(dpx / 2, 10) + 4
                    }
                    width={Math.max(160, 11 * labelSize)}
                    offsetX={Math.max(80, 5.5 * labelSize)}
                    align="center"
                    text={
                      stageLabel ? `${p.name}\n${p.spec.w} × ${p.spec.d} m` : `${label}${p.qty > 1 ? ` ×${p.qty}` : ''}`
                    }
                    fontSize={labelSize}
                    lineHeight={1.24}
                    fontStyle="bold"
                    fill={stageLabel || p.icon === 'lectern' ? '#ffffff' : '#13253B'}
                    listening={false}
                    shadowColor={stageLabel || p.icon === 'lectern' ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.9)'}
                    shadowBlur={4}
                    shadowOpacity={1}
                  />
                )}
              </Group>
            );
          })}
        </Layer>
      </Stage>
      {!imgEl && (
        <div style={{ position: 'absolute', left: 14, top: 12 }} className="badge t-neutral">
          底图载入中或不可用，显示为空白纸面
        </div>
      )}
    </div>
  );
}

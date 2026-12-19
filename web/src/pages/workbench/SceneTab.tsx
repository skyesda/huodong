import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointItem, PriceItem, PriceTable, Project, ValidationItem } from '../../types';
import { Icon, type IconName } from '../../components/Icons';
import { Modal } from '../../components/ui';
import { persistNow, useAppStore } from '../../store/useAppStore';
import { STYLES, uid } from '../../lib/constants';
import { quoteContextFor } from '../../lib/quote';
import { elevation, footprint } from '../../lib/footprint';
import { polygonBounds } from '../../lib/geometry';
import { generatePointsFromTemplate, LAYOUT_TEMPLATES } from '../../lib/layoutTemplates';
import { downloadBlob, downloadDataUrl, selfCheckRenderPng, stampAigcMeta } from '../../lib/watermark';
import { ModelShelf } from '../../components/ModelShelf';
import { Engine, sceneViews, customerView, type View, type Quality } from '../../scene/engine';
import { deliveryScene, photoData } from '../../scene/photo';
import { VenueEditor } from './VenueEditor';
import { beam, colorOf, finishes, kind, labelOf, newPoint, sceneData, type Mode } from '../../scene/layout';
import { shareFile } from '../../scene/share';
import '../../styles/scene.css';

const tools: Array<[Mode, IconName, string, string]> = [
  ['move', 'move', '移动', '拖动组件移动，拖动空白处环视'],
  ['rotate', 'rotate', '旋转', '左右拖动组件旋转'],
  ['scale', 'scale', '缩放', '向上或向右拖动组件放大'],
  ['lift', 'arrowRight', '升降', '上下拖动组件调整离地高度'],
  ['orbit', 'compass', '环视', '拖动环视，右键平移'],
];

interface Props {
  project: Project;
  priceTable: PriceTable;
  total: string;
  pass: boolean;
  over: boolean;
  violations: ValidationItem[];
}
function NumberField({
  label,
  value,
  change,
  min = -999,
  max = 999,
  step = 0.01,
}: {
  label: string;
  value: number;
  change: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label>
      {label}
      <input
        aria-label={label}
        key={value}
        type="number"
        min={min}
        max={max}
        step={step}
        defaultValue={value}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const input = e.currentTarget;
          const v = Number(input.value);
          if (!input.value || !Number.isFinite(v) || v < min || v > max || (step === 1 && !Number.isInteger(v))) {
            input.value = String(value);
            useAppStore
              .getState()
              .addToast(label + ' 请输入 ' + min + ' 至 ' + max + (step === 1 ? ' 之间的整数' : ' 之间的数值'), 'warn');
          } else if (v !== value) change(Math.round(v * 1000) / 1000);
        }}
      />
    </label>
  );
}

function Properties({
  point: p,
  project,
  items,
  patch,
  duplicate,
  remove,
  back,
  select,
}: {
  point: PointItem;
  project: Project;
  items: PriceItem[];
  patch: (change: Partial<PointItem>) => void;
  duplicate: () => void;
  remove: () => void;
  back: () => void;
  select: (id: string) => void;
}) {
  const size = footprint(p);
  const color = colorOf(p, project.brief.style);
  const light = beam(p);
  const isLight = kind(p) === 'light';
  return (
    <div className="sc-properties">
      <div className="sc-title">
        <button className="sc-back" onClick={back}>
          <Icon name="chevronLeft" size={16} />
          全部点位
        </button>
        <button title="复制组件" onClick={duplicate}>
          <Icon name="copy" size={16} />
        </button>
        <button title="删除组件" onClick={remove}>
          <Icon name="trash" size={16} />
        </button>
      </div>
      <select className="sc-picker" aria-label="当前点位" value={p.id} onChange={(e) => select(e.target.value)}>
        {project.points.map((pt) => (
          <option key={pt.id} value={pt.id}>
            {pt.name}
          </option>
        ))}
      </select>
      <section>
        <h4>
          空间位置 <small>米 / 度</small>
        </h4>
        {kind(p) === 'lectern' && p.rigId && <small>致辞台随舞台移动，可单独调整位置和高度。</small>}
        {kind(p) === 'truss' && project.points.some((c) => c.rigId === p.id) && (
          <small>移动桁架时，关联的立柱和灯具会一起移动。</small>
        )}
        <div className="sc-fields">
          <NumberField label="中心 X" value={p.x} change={(x) => patch({ x })} />
          <NumberField label="中心 Y" value={p.y} change={(y) => patch({ y })} />
          <NumberField
            label="离地高度"
            value={elevation(p)}
            min={0}
            max={60}
            change={(elevation) => patch({ elevation })}
          />
          <NumberField
            label="旋转角度"
            value={p.rotation}
            min={-360}
            max={360}
            step={0.1}
            change={(rotation) => patch({ rotation })}
          />
        </div>
      </section>
      <section>
        <h4>
          单件尺寸 <small>米</small>
        </h4>
        <div className="sc-fields">
          {(['w', 'd', 'h'] as const).map((k, i) => (
            <NumberField
              key={k}
              label={['宽 W', '深 D', '高 H'][i]}
              value={p.spec[k]}
              min={0.01}
              max={100}
              change={(v) => patch({ spec: { ...p.spec, [k]: v } })}
            />
          ))}
          <NumberField
            label="数量"
            value={p.qty}
            min={1}
            max={p.modelTriangles ? Math.min(200, Math.floor(500000 / p.modelTriangles)) : 200}
            step={1}
            change={(qty) => patch({ qty })}
          />
        </div>
        {p.qty > 1 && (
          <small>
            {size.rows} 排 · 成组占地 {size.w.toFixed(2)} × {size.d.toFixed(2)} m
          </small>
        )}
      </section>
      <section>
        <h4>{isLight ? '灯光设置' : '材质与颜色'}</h4>
        {isLight && <small>前 6 台开启的灯具计算实时照明，其余灯具显示光束示意。</small>}
        {isLight && (
          <div className="sc-fields">
            {(['power', 'tilt', 'spread'] as const).map((k, i) => (
              <NumberField
                key={k}
                label={['亮度 %', '倾角 °', '光束角 °'][i]}
                value={light[k]}
                min={i === 2 ? 5 : 0}
                max={[100, 75, 90][i]}
                step={1}
                change={(v) => patch({ light: { ...light, [k]: v } })}
              />
            ))}
          </div>
        )}
        <div className="sc-paint">
          <input
            aria-label={isLight ? '光色' : '颜色'}
            type="color"
            value={color}
            onChange={(e) => patch({ color: e.target.value })}
          />
          <span>{p.modelId && !p.color ? '原模型配色' : color.toUpperCase()}</span>
          {!isLight && (
            <select
              aria-label="表面材质"
              value={p.finish ?? ''}
              onChange={(e) => patch({ finish: (e.target.value || undefined) as PointItem['finish'] })}
            >
              <option value="">默认材质</option>
              {finishes.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          )}
        </div>
        <div className="sc-swatches">
          {['#8d2334', '#e3ac50', '#fff3dc', '#35856b', '#2761a9', '#62cde5', '#705bb4', '#303b4e'].map((c) => (
            <button key={c} title={c} style={{ background: c }} onClick={() => patch({ color: c })} />
          ))}
          <button title={p.modelId ? '恢复模型配色' : '恢复主题色'} onClick={() => patch({ color: undefined })}>
            <Icon name="refresh" size={14} />
          </button>
        </div>
      </section>
      <section>
        <h4>计价物料</h4>
        <select aria-label="计价物料" value={p.materialSku} onChange={(e) => patch({ materialSku: e.target.value })}>
          {!items.some((i) => i.sku === p.materialSku) && (
            <option value={p.materialSku}>{p.materialSku}（已停用）</option>
          )}
          {items
            .filter((i) => !p.modelId || !/^M-(LIGHT|TRUSS|STAGE|PODIUM)-/.test(i.sku))
            .map((i) => (
              <option key={i.sku} value={i.sku}>
                {i.name} · ¥{i.unitPriceExclTax}/{i.unit}
              </option>
            ))}
        </select>
        <small>更换物料同步报价，饰面及色号记录在清单中。</small>
      </section>
    </div>
  );
}

export default function SceneTab({ project: p, priceTable, total, pass, over, violations }: Props) {
  const update = useAppStore((s) => s.updateProject);
  const toast = useAppStore((s) => s.addToast);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine>();
  const status = useRef<HTMLSpanElement>(null);
  const [id, setId] = useState('');
  const [panel, setPanel] = useState<'list' | 'add' | 'issues'>('list');
  const [preview, setPreview] = useState(false);
  const [mode, setMode] = useState<Mode>('move');
  const [snap, setSnap] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<'export' | 'save' | 'venue' | ''>('');
  const [quality, setQuality] = useState<Quality>('自动');
  const [view, setView] = useState<View | null>('全景');
  const [photo, setPhoto] = useState<Awaited<ReturnType<typeof photoData>>>();
  const show = (next: View) => {
    engine.current?.look(next);
    setView(next);
  };
  const fitKey = JSON.stringify(p.venue.photoFit);
  useEffect(() => {
    let active = true;
    setPhoto(undefined);
    void photoData(p, true)
      .then((value) => {
        if (active) setPhoto(value);
      })
      .catch(() => {
        if (active) toast('现场照片未载入，请检查原图。', 'warn');
      });
    return () => {
      active = false;
    };
  }, [fitKey]);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const data = useMemo(() => ({ ...sceneData(p), photo }), [p, photo]);
  const selected = p.points.find((pt) => pt.id === id);
  const items = useMemo(
    () => quoteContextFor(p, priceTable).version.items.filter((i) => i.category === 'material' && i.enabled),
    [p, priceTable]
  );
  const b = polygonBounds(p.venue.boundary);
  const conflicts = violations.filter((v) => v.level === 'ERROR').length;
  const layouts = p.layouts ?? [];
  const [name, setName] = useState('');
  const select = (id: string) => {
    setId(id);
    setPanel('list');
    setQuery('');
  };
  const patch = (change: Partial<PointItem>) => {
    update(p.id, (d) => {
      const target = d.points.find((pt) => pt.id === id);
      if (target) Object.assign(target, change);
    });
  };

  useEffect(() => {
    const c = canvas.current!;
    if (!c.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' })) {
      setError('当前浏览器无法使用 WebGL 2。可开启硬件加速后重试，或切换至点位图继续编辑。');
      return;
    }
    try {
      engine.current = new Engine(c, data, {
        manual: () => setView(null),
        select,
        error: setError,
        status: (text) => {
          if (status.current) status.current.textContent = text;
        },
        commit: (point) =>
          update(p.id, (d) => {
            const index = d.points.findIndex((pt) => pt.id === point.id);
            if (index !== -1) {
              const { x, y, rotation, spec, elevation } = point;
              Object.assign(d.points[index], { x, y, rotation, spec, elevation });
            }
          }),
      });
    } catch (e) {
      setError('3D 初始化失败，' + (e instanceof Error ? e.message : '请重试'));
    }
    return () => {
      engine.current?.dispose();
      engine.current = undefined;
    };
  }, [p.id]);
  useEffect(() => {
    engine.current?.update(data);
  }, [data]);
  useEffect(() => {
    if (photo) show('实景');
    else if (view === '实景') show('全景');
  }, [photo]);
  useEffect(() => {
    const scene = engine.current;
    if (!scene) return;
    scene.mode = mode;
    scene.snap = snap;
    scene.preview = preview;
    scene.select(id);
  }, [id, mode, snap, preview]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !modal) setPreview(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [modal]);

  function add(item?: PriceItem, copy?: PointItem) {
    if (!item) {
      toast('该物料未启用，无法复制', 'warn');
      return;
    }
    try {
      if (
        copy?.modelId &&
        p.points.reduce((sum, pt) => sum + (pt.modelTriangles || 0) * pt.qty, 0) +
          (copy.modelTriangles || 0) * copy.qty >
          500000
      )
        throw Error('模型总面数超出 50 万，请先简化。');
      const point = newPoint(item, p, 1, copy);
      update(p.id, (d) => {
        d.points.push(point);
      });
      select(point.id);
      setMode('move');
      toast('已添加「' + point.name + '」，可拖动调整位置', 'success');
    } catch (e) {
      toast(String(e), 'error');
    }
  }
  function nextName() {
    let i = layouts.length + 1;
    while (layouts.some((l) => l.name === '布置方案 ' + i)) i++;
    return '布置方案 ' + i;
  }
  function save(title = name.trim()) {
    if (!title) return;
    if (layouts.some((l) => l.name === title)) {
      toast('方案名称重复，请换一个名称', 'warn');
      return;
    }
    update(p.id, (d) => {
      d.layouts = [
        {
          id: uid('layout'),
          name: title,
          points: d.points,
          creative: d.brief.creative,
          themeTitle: d.plan?.themeTitle,
          style: d.brief.style,
          night: !!d.night,
          templateKey: d.templateKey,
        },
        ...(d.layouts ?? []),
      ];
    });
    if (persistNow()) {
      toast('已在本机保存「' + title + '」', 'success');
      setModal('');
    } else {
      useAppStore.getState().undo(p.id);
      toast('本机存储空间不足，未保存方案。请导出备份。', 'error');
    }
  }
  function switchLayout(id: string) {
    const target = layouts.find((l) => l.id === id);
    if (!target) return;
    update(
      p.id,
      (d) => {
        d.points = structuredClone(target.points);
        if (target.templateKey) d.templateKey = target.templateKey;
        d.brief.style = target.style;
        d.brief.creative = target.creative;
        if (target.themeTitle && d.plan) d.plan.themeTitle = target.themeTitle;
        d.night = target.night;
      },
      { followRig: false }
    );
    select('');
    toast('已切换至「' + target.name + '」，可撤销', 'success');
  }
  async function deliver(type: 'html' | 'glb' | 'png') {
    setBusy(true);
    try {
      const name = p.code + '_3D布置示意.';
      const scene = engine.current;
      if (type === 'html') downloadBlob(await shareFile(await deliveryScene(p)), name + 'html');
      else if (!scene) throw new Error('请先启用 WebGL 2');
      else if (type === 'png') {
        await scene.ready();
        const png = stampAigcMeta(scene.screenshot(), 'threejs');
        const check = await selfCheckRenderPng(png);
        if (!check.pass) throw new Error(check.note);
        downloadDataUrl(png, name + 'png');
      } else {
        const output = await scene.glb();
        if (!(output instanceof ArrayBuffer)) throw new Error('无法生成 GLB 文件');
        downloadBlob(new Blob([output], { type: 'model/gltf-binary' }), name + 'glb');
      }
      toast('已生成 ' + type.toUpperCase() + ' 文件', 'success');
      setModal('');
    } catch (e) {
      toast('导出失败，' + (e instanceof Error ? e.message : String(e)), 'error');
    } finally {
      setBusy(false);
    }
  }
  const viewButtons = sceneViews(data).map((v: View) => (
    <button key={v} aria-pressed={view === v} onClick={() => show(v)}>
      {v}
    </button>
  ));
  const selectedIssues = violations.filter((v) => v.pointId === id || v.otherPointId === id);
  return (
    <div className={'sc-root' + (preview ? ' sc-preview' : '') + (p.night ? ' sc-night' : '')}>
      {!preview && (
        <div className="sc-bar">
          <div className="sc-price" title={pass ? '价格表对账通过' : '报价对账异常'}>
            <span>含税合计</span> <b className={over || !pass ? 't-danger' : ''}>{total}</b>
            <small className={over || !pass ? 't-danger' : 't-success'}>
              {!pass ? '对账异常' : over ? '超预算' : '对账通过'}
            </small>
          </div>
          <select
            aria-label="套用布局模板"
            title="沿用场地与风格，按模板重新布置，可撤销"
            value=""
            onChange={(e) => {
              const template = LAYOUT_TEMPLATES.find((t) => t.key === e.target.value);
              if (
                !template ||
                !window.confirm(
                  `套用「${template.label}」？\n${template.desc}。\n保留当前场地、照片和风格，替换点位并重算报价。可撤销。`
                )
              )
                return;
              update(
                p.id,
                (d) => {
                  d.templateKey = template.key;
                  d.points = generatePointsFromTemplate(template.key, d.venue.boundary, d.brief).filter(
                    (pt) => !['light', 'lectern'].includes(pt.icon) || items.some((i) => i.sku === pt.materialSku)
                  );
                },
                { followRig: false }
              );
              select('');
              show('全景');
              toast('已套用布局，请检查场地通道和报价，可撤销', 'success');
            }}
          >
            <option disabled value="">
              布局模板
            </option>
            {LAYOUT_TEMPLATES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
          <button className="btn btn-outline btn-sm" onClick={() => setModal('venue')}>
            <Icon name="camera" size={15} />
            场地还原{p.photoAssetIds.length && !photo ? ' · 待配准' : ''}
          </button>
          <select
            aria-label="渲染画质"
            title="自动模式在交互期间降低分辨率，静止时恢复清晰画质"
            value={quality}
            onChange={(e) => {
              const q = e.target.value as Quality;
              engine.current?.qualityMode(q);
              setQuality(q);
            }}
          >
            {['自动', '流畅', '精细'].map((q) => (
              <option key={q} value={q}>
                {q}画质
              </option>
            ))}
          </select>
          <select
            aria-label="切换布置方案"
            value=""
            disabled={!layouts.length}
            onChange={(e) => switchLayout(e.target.value)}
          >
            <option value="" disabled>
              切换方案 · {layouts.length}
            </option>
            {layouts.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <button
            className="btn btn-outline btn-sm sc-client-action"
            onClick={() => window.dispatchEvent(new Event('eventdraft:studio'))}
          >
            <Icon name="sparkles" size={15} /> 客户交付
          </button>
          <div className="sc-save">
            <button className="btn btn-outline btn-sm" onClick={() => save(nextName())}>
              <Icon name="save" size={15} />
              保存方案
            </button>
            <button
              className="btn btn-outline btn-sm"
              title="命名保存与管理方案"
              aria-label="命名保存与管理方案"
              onClick={() => {
                setName(nextName());
                setModal('save');
              }}
            >
              <Icon name="chevronDown" size={14} />
            </button>
          </div>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => {
              if (view === '全景') show(customerView(data));
              setPreview(true);
            }}
          >
            <Icon name="eye" size={16} />
            客户预览
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => setModal('export')}>
            <Icon name="share" size={15} />
            导出与分享
          </button>
        </div>
      )}
      <div className="sc-work">
        <div className="sc-viewport">
          <canvas ref={canvas} aria-label="活动布置 3D 交互场景" />
          {error && <div className="sc-error">{error}</div>}
          {preview ? (
            <div className="sc-preview-head">
              <b>{data.title}</b>
              <button className="btn btn-primary" onClick={() => setPreview(false)}>
                <Icon name="x" size={15} />
                退出预览
              </button>
            </div>
          ) : (
            <div className="sc-tools sc-float">
              {tools.map(([key, icon, label, help]) => (
                <button key={key} title={help} aria-pressed={mode === key} onClick={() => setMode(key)}>
                  <Icon name={icon} size={16} />
                  <span>{label}</span>
                </button>
              ))}
              <button aria-pressed={snap} title="吸附 0.1 米 / 15°，按 Alt 临时关闭" onClick={() => setSnap(!snap)}>
                <Icon name="grid" size={15} />
                <span>吸附</span>
              </button>
            </div>
          )}
          <div className="sc-float sc-views">{viewButtons}</div>
          <div className="sc-float sc-zoom">
            {!preview && (
              <button
                title={p.night ? '切换日景' : '切换夜景'}
                onClick={() =>
                  update(p.id, (d) => {
                    d.night = !d.night;
                  })
                }
              >
                <Icon name={p.night ? 'sun' : 'moon'} size={16} />
              </button>
            )}
            {selected && !preview && (
              <button
                title="聚焦选中组件"
                onClick={() => {
                  engine.current?.focus(selected.id);
                  setView(null);
                }}
              >
                <Icon name="target" size={16} />
              </button>
            )}
            <button title="放大视角" disabled={view === '实景'} onClick={() => engine.current?.zoom(0.82)}>
              <Icon name="plus" size={16} />
            </button>
            <button title="缩小视角" disabled={view === '实景'} onClick={() => engine.current?.zoom(1.22)}>
              <Icon name="minus" size={16} />
            </button>
            <button title="还原全景" onClick={() => show('全景')}>
              <Icon name="maximize" size={15} />
            </button>
          </div>
          <span className="sc-status" ref={status} />
          <div className="sc-caption">
            <div>
              {!preview && (
                <b>
                  {data.outdoor ? '户外' : '室内'}　{+(b.maxX - b.minX).toFixed(2)} × {+(b.maxY - b.minY).toFixed(2)} m
                </b>
              )}
              <span>
                {view === '实景'
                  ? '现场照片合成 · 固定机位，切换视角可环视'
                  : (preview ? '拖动环视' : tools.find((t) => t[0] === mode)?.[3]) + ' · 滚轮缩放 · 右键平移'}
              </span>
            </div>
            <strong>3D 布置示意 · 非实景</strong>
          </div>
        </div>
        {!preview && (
          <aside className="sc-side">
            <div className="sc-tabs">
              <button aria-pressed={panel === 'list'} onClick={() => select('')}>
                <Icon name="layers" size={16} />
                点位 {p.points.length}
              </button>
              <button
                aria-pressed={panel === 'add'}
                onClick={() => {
                  setId('');
                  setPanel('add');
                  setQuery('');
                }}
              >
                <Icon name="plus" size={16} />
                组件库
              </button>
            </div>
            <div className="sc-scroll" key={panel + id}>
              {panel === 'list' && selected ? (
                <>
                  {selectedIssues.map((v) => (
                    <div key={v.message} className="sc-alert">
                      {v.message}
                    </div>
                  ))}
                  <Properties
                    project={p}
                    point={selected}
                    items={items}
                    patch={patch}
                    select={select}
                    back={() => select('')}
                    duplicate={() =>
                      add(
                        items.find((i) => i.sku === selected.materialSku),
                        selected
                      )
                    }
                    remove={() => {
                      update(p.id, (d) => {
                        d.points = d.points.filter((pt) => pt.id !== id);
                      });
                      select('');
                      toast('点位已删除，可撤销', 'info');
                    }}
                  />
                </>
              ) : panel === 'issues' ? (
                <>
                  <h4>空间校验</h4>
                  {!violations.length && <p>未检测到点位冲突。</p>}
                  {violations.map((v, i) => (
                    <button key={i} className="sc-alert" onClick={() => select(v.pointId)}>
                      {v.message}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {panel === 'list' && (
                    <div className="sc-theme">
                      <Icon name="palette" size={16} />
                      <select
                        aria-label="方案风格"
                        value={p.brief.style}
                        onChange={(e) =>
                          update(p.id, (d) => {
                            const design = d.brief.creative;
                            if (design) {
                              for (const pt of d.points)
                                if (pt.color && (pt.color === design.color || pt.color === design.lightColor))
                                  delete pt.color;
                              delete design.color;
                              delete design.lightColor;
                              delete design.style;
                            }
                            d.brief.style = e.target.value as Project['brief']['style'];
                          })
                        }
                      >
                        {STYLES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      {STYLES.find((s) => s.value === p.brief.style)?.palette.map((c) => (
                        <i key={c} style={{ background: c }} />
                      ))}
                    </div>
                  )}
                  <input
                    className="sc-search"
                    placeholder={panel === 'add' ? '搜索组件或物料编码' : '搜索点位或分区'}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {panel === 'add' && (
                    <ModelShelf
                      project={p}
                      items={items}
                      query={query}
                      insert={(point) => {
                        update(p.id, (d) => {
                          d.points.push(point);
                        });
                        select(point.id);
                        setMode('move');
                        toast('已放入场地并计价，可拖动调整位置', 'success');
                      }}
                    />
                  )}
                  {panel === 'list' ? (
                    Array.from(new Set(p.points.map((pt) => pt.zone))).map((zone) => {
                      const pts = p.points.filter((pt) => pt.zone === zone && (pt.name + zone).includes(query.trim()));
                      return pts.length ? (
                        <div key={zone} className="sc-zone">
                          <h4>
                            {zone}
                            <small>{pts.length}</small>
                          </h4>
                          {pts.map((pt) => (
                            <button key={pt.id} onClick={() => select(pt.id)}>
                              <i style={{ background: colorOf(pt, p.brief.style) }} />
                              <span>{pt.name}</span>
                              <small>× {pt.qty}</small>
                              <Icon name="chevronRight" size={13} />
                            </button>
                          ))}
                        </div>
                      ) : null;
                    })
                  ) : (
                    <div className="sc-catalog">
                      {items
                        .filter((item) =>
                          (labelOf(item) + item.name + item.sku).toLowerCase().includes(query.trim().toLowerCase())
                        )
                        .map((item) => (
                          <button key={item.sku} onClick={() => add(item)} title={item.name + ' · ' + item.sku}>
                            <Icon name="plus" size={14} />
                            <b>{labelOf(item)}</b>
                            <small>
                              ¥{+item.unitPriceExclTax} / {item.unit}
                            </small>
                          </button>
                        ))}
                    </div>
                  )}
                </>
              )}
            </div>
            <button
              className={'sc-check ' + (conflicts ? 'bad' : violations.length ? 'warn' : '')}
              onClick={() => {
                setPanel(panel === 'issues' ? 'list' : 'issues');
                setId('');
              }}
            >
              <Icon name={violations.length ? 'alert' : 'shield'} size={16} />
              {violations.length
                ? `${conflicts} 项冲突 · ${violations.length - conflicts} 项提醒`
                : '点位与通道校验通过'}
              <Icon name="chevronRight" size={15} />
            </button>
          </aside>
        )}
      </div>
      {modal === 'venue' && <VenueEditor project={p} onClose={() => setModal('')} />}
      <Modal
        title="保存当前布置"
        open={modal === 'save'}
        onClose={() => setModal('')}
        icon="save"
        footer={
          <button className="btn btn-primary" disabled={!name.trim()} onClick={() => save()}>
            保存到本机
          </button>
        }
      >
        <input
          className="input"
          aria-label="方案名称"
          maxLength={48}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) save();
          }}
        />
        <p className="small muted mt-2">保存点位、外观、风格和灯光。切换方案时按项目所选价目表重新计算。</p>
        {layouts.map((l) => (
          <div className="sc-saved" key={l.id}>
            <span>{l.name}</span>
            <small>{l.points.length} 个点位</small>
            <button
              title="删除已存方案"
              onClick={() => {
                update(p.id, (d) => {
                  d.layouts = d.layouts?.filter((t) => t.id !== l.id);
                });
                toast('已移除保存的方案，可撤销', 'info');
              }}
            >
              <Icon name="trash" size={15} />
            </button>
          </div>
        ))}
      </Modal>
      <Modal
        open={modal === 'export'}
        title="导出与分享"
        icon="share"
        onClose={() => {
          if (!busy) setModal('');
        }}
      >
        <div className="sc-deliver">
          {photo && (
            <span className="small muted">
              {p.venue.photoFit?.share ? '已允许将现场照片嵌入 HTML 和方案书。' : 'HTML 和方案书不会包含现场照片。'}
              实景视角下载 PNG 会包含照片。
            </span>
          )}
          <button disabled={busy} onClick={() => void deliver('html')}>
            <Icon name="share" />
            <b>离线交互预览 · HTML</b>
            <span>下载后直接发给客户，可旋转、缩放和切换视角。仅含场景与主题，不含价格及需求原文。</span>
          </button>
          <button disabled={busy || !!error} onClick={() => void deliver('png')}>
            <Icon name="camera" />
            <b>当前视角示意图 · PNG</b>
            <span>隐藏编辑控件，烧录“示意”水印并检查图片标识。</span>
          </button>
          <button disabled={busy || !!error} onClick={() => void deliver('glb')}>
            <Icon name="cube" />
            <b>三维模型 · GLB</b>
            <span>以米为单位，供支持 glTF 实例化的三维工具继续制作。</span>
          </button>
        </div>
        {busy && <p>正在生成文件…</p>}
      </Modal>
    </div>
  );
}

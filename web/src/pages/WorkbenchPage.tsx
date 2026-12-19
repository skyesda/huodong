// 工作台页面：项目状态、方案、点位图、3D 布置、效果图、BOM、报价与编辑历史。
import { lazy, Suspense, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { fmtDateTime, styleMeta } from '../lib/constants';
import { computeQuote } from '../lib/quote';
import { centsToStr, formatMoney, toCents } from '../lib/money';
import { countByLevel, validateLayout } from '../lib/geometry';
import { useAppStore } from '../store/useAppStore';
import { Icon } from '../components/Icons';
import { Badge, EmptyState, StatusBadge, Tabs } from '../components/ui';
import { GenerationOverlay } from '../components/GenerationOverlay';
import { PlanTab } from './workbench/PlanTab';
import { MapTab } from './workbench/MapTab';
import { RenderTab } from './workbench/RenderTab';
import { BomTab } from './workbench/BomTab';
import { Appearance } from '../components/Appearance';
import { OrderPanel } from './Orders';
import { QuoteTab } from './workbench/QuoteTab';

const SceneTab = lazy(() => import('./workbench/SceneTab'));
type TabKey = 'plan' | 'map' | 'scene' | 'render' | 'bom' | 'quote' | 'order';
const TAB_KEYS: TabKey[] = ['plan', 'map', 'scene', 'render', 'bom', 'quote', 'order'];

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

const TRIGGER_LABEL: Record<string, string> = {
  generate: '生成',
  export: '导出',
  price_table: '价格表',
  duplicate: '复制',
  manual: '手动保存',
  restore: '恢复前备份',
};

export function WorkbenchPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const project = useAppStore((s) => s.projects.find((p) => p.id === id));
  const priceTables = useAppStore((s) => s.priceTables);
  const undoLen = useAppStore((s) => s.undoStacks[id]?.length ?? 0);
  const redoLen = useAppStore((s) => s.redoStacks[id]?.length ?? 0);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const updateProject = useAppStore((s) => s.updateProject);
  const generateProject = useAppStore((s) => s.generateProject);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const addToast = useAppStore((s) => s.addToast);
  const addLog = useAppStore((s) => s.addLog);

  const [overlayDismissed, setOverlayDismissed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const rawTab = searchParams.get('tab') as TabKey | null;
  const tab: TabKey = rawTab && TAB_KEYS.includes(rawTab) ? rawTab : 'plan';
  const setTab = (k: TabKey) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', k);
    setSearchParams(next, { replace: true });
  };

  const quote = useMemo(() => {
    if (!project) return null;
    const pt = priceTables.find((t) => t.id === project.priceTableId) ?? priceTables[0];
    if (!pt) return null;
    try {
      return computeQuote(project, pt);
    } catch {
      return null;
    }
  }, [project, priceTables]);

  const viol = useMemo(() => (project ? validateLayout(project.points, project.venue) : []), [project]);
  const violCnt = useMemo(() => countByLevel(viol), [viol]);

  if (!project) {
    return (
      <div className="page">
        <EmptyState
          icon="alert"
          title="未找到该项目"
          desc="项目可能已被删除或链接已失效，请返回项目列表重新选择。"
          action={
            <button className="btn btn-primary" onClick={() => navigate('/')}>
              <Icon name="chevronLeft" size={15} /> 返回项目列表
            </button>
          }
        />
      </div>
    );
  }

  const p = project;
  const pt = priceTables.find((t) => t.id === p.priceTableId) ?? priceTables[0];
  const style = styleMeta(p.brief.style);
  const total = quote?.summary.total ?? '0.00';
  const budgetCents = p.brief.budget ? toCents(p.brief.budget) : 0n;
  const totalCents = toCents(total);
  const over = budgetCents > 0n && totalCents > budgetCents;
  const reconcilePass = quote?.reconcile.status === 'PASS';

  const doRegenerate = async (regenerateRenders: boolean) => {
    if (regenerating) return;
    const ok = await askConfirm({
      title: '重新生成方案',
      message: regenerateRenders
        ? '重新生成会替换当前点位、方案文案和风格参考图。可以从快照找回原方案。确认重新生成吗？'
        : '重新生成会替换当前点位和方案文案，保留原风格参考图。确认重新生成吗？',
      confirmText: '开始重新生成',
      tone: 'primary',
    });
    if (!ok) return;
    // 先为当前状态存一份快照，便于回溯
    updateProject(
      p.id,
      (d) => {
        const snap = {
          id: `snap_${Date.now().toString(36)}`,
          label: `重新生成前快照 · v${d.version}`,
          trigger: 'generate',
          at: new Date().toISOString(),
          project: { ...clone(d), snapshots: [] },
        };
        d.snapshots = [snap, ...d.snapshots].slice(0, 6);
      },
      { history: false }
    );
    setRegenerating(true);
    setOverlayDismissed(false);
    try {
      await generateProject(p.id, { templateKey: p.templateKey, regenerateRenders });
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <div className={tab === 'scene' ? 'page wb-scene' : tab === 'order' ? 'page wb-order' : 'page'}>
      <div className="wb-top">
        <div className="grow" style={{ minWidth: 260 }}>
          <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/')}>
              <Icon name="chevronLeft" size={14} /> 项目列表
            </button>
            <span className="mono small muted">{p.code}</span>
            <StatusBadge status={p.status} />
            <Badge tone="ink">v{p.version}</Badge>
            {p.exports.length > 0 && <Badge tone="success">已导出 {p.exports.length} 次</Badge>}
          </div>
          <h1 className="wb-title">{p.name}</h1>
          <div className="wb-meta">
            <span>{p.brief.clientName || '未填写客户'}</span>
            <span>·</span>
            <span>{p.brief.date || '日期待定'}</span>
            <span>·</span>
            <span>
              {p.brief.headcount} 人 · {p.brief.venueType === 'indoor' ? '室内' : '户外'}
            </span>
            <span>·</span>
            <span>
              <i
                style={{
                  display: 'inline-block',
                  width: 9,
                  height: 9,
                  borderRadius: 2,
                  background: style.palette[0],
                  marginRight: 4,
                }}
              />
              {style.label}
            </span>
            <span>·</span>
            <span>更新于 {fmtDateTime(p.updatedAt)}</span>
          </div>
        </div>
        <div className="wb-actions">
          {tab === 'scene' && <Appearance compact />}
          <button
            className="btn btn-outline btn-sm"
            onClick={() => {
              undo(p.id);
              addToast('已撤销上一步', 'info');
            }}
            disabled={undoLen === 0}
            title="撤销上一步（改稿/拖拽/属性修改）"
          >
            <Icon name="undo" size={14} /> 撤销{undoLen > 0 ? ` ${undoLen}` : ''}
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => {
              redo(p.id);
              addToast('已重做', 'info');
            }}
            disabled={redoLen === 0}
            title="重做"
          >
            <Icon name="redo" size={14} /> 重做{redoLen > 0 ? ` ${redoLen}` : ''}
          </button>
          <button className="btn btn-outline btn-sm" onClick={() => setDrawerOpen(true)} title="快照历史">
            <Icon name="history" size={14} /> 快照 {p.snapshots.length}
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => doRegenerate(true)}
            disabled={p.status === 'GENERATING' || regenerating}
          >
            <Icon name="refresh" size={14} className={p.status === 'GENERATING' || regenerating ? 'spin' : ''} />{' '}
            重新生成
          </button>
          <button className="btn btn-accent btn-sm" onClick={() => navigate(`/projects/${p.id}/export`)}>
            <Icon name="export" size={14} /> 导出中心
          </button>
        </div>
      </div>

      <div className="wb-kpis">
        <div className={`wb-kpi ${reconcilePass ? 'primary' : 'danger'}`}>
          <div className="wb-kpi-label">价税合计</div>
          <div className="wb-kpi-val">{formatMoney(total)}</div>
          <div className="wb-kpi-foot">{reconcilePass ? '对账通过' : '对账异常 · 导出已阻止'}</div>
        </div>
        <div className={`wb-kpi ${over ? 'danger' : budgetCents > 0n ? 'success' : ''}`}>
          <div className="wb-kpi-label">预算上限</div>
          <div className="wb-kpi-val">{budgetCents > 0n ? `${formatMoney(p.brief.budget)}` : '未设上限'}</div>
          <div className="wb-kpi-foot">
            {budgetCents > 0n
              ? over
                ? `超预算 ${formatMoney(centsToStr(totalCents - budgetCents))}`
                : '预算内'
              : '可在报价页或对话栏设置'}
          </div>
        </div>
        <div className={`wb-kpi ${violCnt.errors > 0 ? 'danger' : violCnt.warns > 0 ? 'accent' : 'success'}`}>
          <div className="wb-kpi-label">场地检查</div>
          <div className="wb-kpi-val">{p.points.length} 个点位</div>
          <div className="wb-kpi-foot">
            {violCnt.errors > 0
              ? `${violCnt.errors} 项冲突需处理`
              : violCnt.warns > 0
                ? `${violCnt.warns} 项提醒`
                : '边界 / 墙 / 门洞 / 通道均通过'}
          </div>
        </div>
        <div className="wb-kpi accent">
          <div className="wb-kpi-label">场地尺寸</div>
          <div className="wb-kpi-val">
            {
              +(
                Math.max(...p.venue.boundary.map((v) => v[0])) - Math.min(...p.venue.boundary.map((v) => v[0]))
              ).toFixed(2)
            }{' '}
            ×{' '}
            {
              +(
                Math.max(...p.venue.boundary.map((v) => v[1])) - Math.min(...p.venue.boundary.map((v) => v[1]))
              ).toFixed(2)
            }{' '}
            m
          </div>
          <div className="wb-kpi-foot">
            {p.venue.photoFit ? '现场照片已配准' : p.photoAssetIds.length ? '现场照片待配准' : '按平面图比例布置'}
          </div>
        </div>
      </div>

      <Tabs<TabKey>
        value={tab}
        onChange={setTab}
        items={[
          { key: 'plan', label: '方案', icon: 'plan' },
          { key: 'map', label: '点位图', icon: 'map', count: p.points.length },
          { key: 'scene', label: '3D 布置', icon: 'cube' },
          { key: 'render', label: '效果图', icon: 'image' },
          { key: 'bom', label: '物料与费用', icon: 'list' },
          { key: 'quote', label: '报价', icon: 'quote', count: quote?.lines.length ?? 0 },
          { key: 'order', label: '订单交付', icon: 'list' },
        ]}
      />

      <div className="wb-body" style={{ marginTop: tab === 'scene' ? 0 : 14 }}>
        {tab === 'scene' && (
          <Suspense fallback={<div className="center muted mt-4">正在加载 3D 编辑器…</div>}>
            {p.status !== 'GENERATING' && (
              <SceneTab
                key={p.id}
                project={p}
                priceTable={pt}
                violations={viol}
                total={formatMoney(total)}
                pass={reconcilePass}
                over={over}
              />
            )}
          </Suspense>
        )}
        {tab === 'order' && <OrderPanel key={p.id} p={p} pt={pt} />}
        {tab === 'plan' && <PlanTab project={p} onRegenerate={() => void doRegenerate(true)} />}
        {tab === 'map' && <MapTab project={p} />}
        {tab === 'render' && <RenderTab project={p} onEdit={() => setTab('scene')} />}
        {tab === 'bom' && <BomTab project={p} />}
        {tab === 'quote' && <QuoteTab project={p} />}
      </div>

      {!overlayDismissed && (p.status === 'GENERATING' || p.status === 'FAILED') && (
        <GenerationOverlay
          project={p}
          onRetry={() => {
            setOverlayDismissed(false);
            void generateProject(p.id, { templateKey: p.templateKey });
          }}
          onDismiss={() => setOverlayDismissed(true)}
        />
      )}

      {drawerOpen && (
        <div
          className="drawer-mask"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="drawer" role="dialog" aria-label="快照与历史">
            <div className="drawer-head">
              <div className="drawer-title">
                <Icon name="history" size={18} /> 快照与历史
              </div>
              <div className="row gap-sm">
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    updateProject(
                      p.id,
                      (d) => {
                        const snap = {
                          id: `snap_${Date.now().toString(36)}`,
                          label: `手动快照 · v${d.version}`,
                          trigger: 'manual',
                          at: new Date().toISOString(),
                          project: { ...clone(d), snapshots: [] },
                        };
                        d.snapshots = [snap, ...d.snapshots].slice(0, 6);
                      },
                      { history: false }
                    );
                    setDrawerOpen(false);
                    addToast('已保存当前状态为快照', 'success');
                  }}
                >
                  <Icon name="save" size={13} /> 保存当前快照
                </button>
                <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setDrawerOpen(false)} title="关闭">
                  <Icon name="x" size={16} />
                </button>
              </div>
            </div>
            <div className="drawer-body">
              <div className="snap-item cur">
                <div className="snap-top">
                  <span className="snap-label">当前状态</span>
                  <Badge tone="info" dot>
                    正在编辑
                  </Badge>
                </div>
                <div className="snap-meta">
                  <span>版本 v{p.version}</span>
                  <span>点位 {p.points.length}</span>
                  <span>价税合计 {formatMoney(total)}</span>
                  <span>更新于 {fmtDateTime(p.updatedAt)}</span>
                </div>
              </div>
              {p.snapshots.length === 0 && (
                <div className="small muted" style={{ padding: '12px 2px' }}>
                  暂无历史快照。每次生成完成、导出完成、价格表升级或你手动保存时，都会在此留下可恢复的快照（最多保留 6
                  条）。
                </div>
              )}
              {p.snapshots.map((sn) => {
                const sp = sn.project;
                let sTotal = '0.00';
                try {
                  const sQuote = computeQuote(sp, pt);
                  sTotal = sQuote.summary.total;
                } catch {
                  sTotal = '0.00';
                }
                return (
                  <div className="snap-item" key={sn.id}>
                    <div className="snap-top">
                      <span className="snap-label">{sn.label}</span>
                      <Badge tone="neutral">{TRIGGER_LABEL[sn.trigger] ?? sn.trigger}</Badge>
                    </div>
                    <div className="snap-meta">
                      <span>{fmtDateTime(sn.at)}</span>
                      <span>版本 v{sp.version}</span>
                      <span>点位 {sp.points.length}</span>
                      <span>价税合计 {formatMoney(sTotal)}</span>
                    </div>
                    <div className="snap-actions">
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={async () => {
                          const ok = await askConfirm({
                            title: '恢复快照',
                            message: `将把项目恢复到「${sn.label}」（${fmtDateTime(sn.at)}）。当前状态会先自动保存为一条新快照，恢复后可再次切换回来，是否继续？`,
                            confirmText: '恢复此快照',
                            tone: 'primary',
                          });
                          if (!ok) return;
                          updateProject(
                            p.id,
                            (d) => {
                              const backup = {
                                id: `snap_${Date.now().toString(36)}`,
                                label: `恢复前备份 · v${d.version}`,
                                trigger: 'restore',
                                at: new Date().toISOString(),
                                project: { ...clone(d), snapshots: [] },
                              };
                              const restored = clone(sn.project);
                              restored.id = d.id;
                              restored.updatedAt = new Date().toISOString();
                              restored.snapshots = [backup, ...d.snapshots].slice(0, 6);
                              return restored;
                            },
                            { followRig: false }
                          );
                          setDrawerOpen(false);
                          addToast(`已恢复到快照「${sn.label}」`, 'success');
                          addLog('info', 'project', `恢复快照「${sn.label}」`);
                        }}
                      >
                        <Icon name="rotate" size={13} /> 恢复此快照
                      </button>
                      <span className="tiny faint">恢复前会自动备份当前状态</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

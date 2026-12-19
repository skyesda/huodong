// P-01 项目列表：本机全部方案一览、检索筛选、预算与报价概览
import { memo, useMemo, useState } from 'react';
import { demoProject } from '../lib/orders';
import { readOne } from '../lib/businessDb';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import type { Project, ProjectStatus } from '../types';
import { EVENT_TYPES, STATUS_LABEL, eventTypeLabel, fmtDateTime, styleMeta } from '../lib/constants';
import { computeQuote } from '../lib/quote';
import { centsToStr, formatMoney, toCents } from '../lib/money';
import { Badge, AssetImage, EmptyState, StatusBadge } from '../components/ui';
import { Icon } from '../components/Icons';

import { polygonBounds } from '../lib/geometry';
import { footprint, unitOffset } from '../lib/footprint';
import { zoneColor } from '../lib/export/pointMap';

const ProjectPlan = memo(function ProjectPlan({ project }: { project: Project }) {
  const { points, venue, planAssetId, name } = project;
  if (!points.length) return <AssetImage assetId={planAssetId} alt={name + ' 平面图'} fit="cover" />;
  const { minX, minY, maxX, maxY } = polygonBounds(venue.boundary);
  return (
    <svg
      className="asset-img"
      viewBox={`${minX - 1} ${minY - 1} ${maxX - minX + 2} ${maxY - minY + 2}`}
      role="img"
      aria-label={name + ' 布置图'}
    >
      <polygon
        points={venue.boundary.map((p) => p.join(',')).join(' ')}
        fill="white"
        stroke="#a6b8ce"
        strokeWidth={0.1}
      />
      {points.map((p) => {
        const size = footprint(p);
        const detail = points.length < 80 && size.n <= 64;
        const { w, d } = detail ? p.spec : size;
        const path = Array.from({ length: detail ? size.n : 1 }, (_, i) => {
          const { x, z } = detail ? unitOffset(size, i) : { x: 0, z: 0 };
          return `M${x - w / 2} ${z - d / 2}h${w}v${d}h${-w}Z`;
        }).join('');
        return (
          <path
            key={p.id}
            d={path}
            transform={`translate(${p.x} ${p.y}) rotate(${p.rotation || 0})`}
            fill={zoneColor(p.zone)}
            opacity={0.88}
          />
        );
      })}
    </svg>
  );
});

type SortKey = 'updated' | 'total' | 'name' | 'created';

export function ProjectListPage() {
  const navigate = useNavigate();
  const all = useAppStore((s) => s.projects);
  const live = useMemo(() => all.filter((p) => !demoProject(p.id)), [all]);
  const [examples, setExamples] = useState(!live.length);
  const projects = useMemo(() => (examples ? all.filter((p) => demoProject(p.id)) : live), [all, examples, live]);
  const priceTables = useAppStore((s) => s.priceTables);
  const duplicateProject = useAppStore((s) => s.duplicateProject);
  const deleteProject = useAppStore((s) => s.deleteProject);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const addToast = useAppStore((s) => s.addToast);

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | ProjectStatus>('all');
  const [eventType, setEventType] = useState('all');
  const [sort, setSort] = useState<SortKey>('updated');

  const rows = useMemo(() => {
    const list = projects.map((p) => {
      const pt = priceTables.find((t) => t.id === p.priceTableId) ?? priceTables[0];
      let total = '0.00';
      let reconcilePass = true;
      let lineCount = 0;
      try {
        const q = computeQuote(p, pt);
        total = q.summary.total;
        reconcilePass = q.reconcile.status === 'PASS';
        lineCount = q.lines.length;
      } catch {
        reconcilePass = false;
      }
      const budgetCents = p.brief.budget ? toCents(p.brief.budget) : 0n;
      const totalCents = toCents(total);
      const over = budgetCents > 0n && totalCents > budgetCents;
      const usedPct = budgetCents > 0n ? Math.min(100, Number((totalCents * 10000n) / budgetCents) / 100) : 0;
      const overPct =
        budgetCents > 0n && totalCents > budgetCents
          ? Number(((totalCents - budgetCents) * 10000n) / budgetCents) / 100
          : 0;
      return { p, pt, total, reconcilePass, lineCount, budgetCents, totalCents, over, usedPct, overPct };
    });
    const q = query.trim().toLowerCase();
    const filtered = list.filter((r) => {
      if (status !== 'all' && r.p.status !== status) return false;
      if (eventType !== 'all' && r.p.brief.eventType !== eventType) return false;
      if (!q) return true;
      return (
        r.p.name.toLowerCase().includes(q) ||
        r.p.code.toLowerCase().includes(q) ||
        r.p.brief.clientName.toLowerCase().includes(q) ||
        r.p.brief.projectName.toLowerCase().includes(q)
      );
    });
    filtered.sort((a, b) => {
      if (sort === 'updated') return b.p.updatedAt.localeCompare(a.p.updatedAt);
      if (sort === 'created') return b.p.createdAt.localeCompare(a.p.createdAt);
      if (sort === 'name') return a.p.name.localeCompare(b.p.name, 'zh-Hans-CN');
      return Number(b.totalCents - a.totalCents);
    });
    return filtered;
  }, [projects, priceTables, query, status, eventType, sort]);

  const stats = useMemo(() => {
    let quoteSum = 0n;
    let overCount = 0;
    let exported = 0;
    let renderCount = 0;
    for (const p of live) {
      const pt = priceTables.find((t) => t.id === p.priceTableId) ?? priceTables[0];
      try {
        const q = computeQuote(p, pt);
        quoteSum += toCents(q.summary.total);
        const bc = p.brief.budget ? toCents(p.brief.budget) : 0n;
        if (bc > 0n && toCents(q.summary.total) > bc) overCount += 1;
      } catch {
        // 单个项目报价异常不影响整体统计
      }
      if (p.status === 'EXPORTED') exported += 1;
      renderCount += p.renders.length;
    }
    return { quoteSum, overCount, exported, renderCount };
  }, [live, priceTables]);

  const statusOptions = useMemo(() => {
    const found = new Set<ProjectStatus>();
    for (const p of projects) found.add(p.status);
    return Array.from(found);
  }, [projects]);

  const onDelete = async (p: Project) => {
    try {
      if (await readOne('orders', p.id)) {
        addToast('项目有关联订单，请保留交付记录。', 'warn');
        return;
      }
    } catch {
      addToast('无法确认订单状态，请刷新后重试。', 'warn');
      return;
    }
    const ok = await askConfirm({
      title: '删除项目',
      message: `确定删除「${p.name}」吗？该项目的方案、点位、报价与导出记录将从本机移除，且无法恢复。`,
      confirmText: '删除项目',
      tone: 'danger',
    });
    if (!ok) return;
    await deleteProject(p.id);
    addToast(`已删除项目「${p.name}」`, 'info');
  };

  const onDuplicate = (p: Project) => {
    const nid = duplicateProject(p.id);
    if (nid) setExamples(false);
    if (nid) addToast(`已复制为「${p.name}（副本）」`, 'success');
  };

  return (
    <div className="page">
      <div className="pl-hero">
        <div>
          <h1 className="pl-hero-title">我的布置项目</h1>
          <p className="pl-hero-sub">从客户消息开始，生成可编辑的 3D 方案与报价，确认后跟进搭建与验收。</p>
          <div className="pl-hero-actions">
            <button className="btn btn-accent btn-lg" onClick={() => navigate('/new')}>
              <Icon name="plus" size={16} /> 新建布置项目
            </button>
            {live.some((p) => p.points.length > 0) && (
              <button
                className="btn btn-outline btn-lg"
                onClick={() =>
                  navigate(
                    '/projects/' +
                      [...live].filter((p) => p.points.length).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
                        .id +
                      '?tab=scene'
                  )
                }
              >
                <Icon name="cube" size={16} /> 继续最近的 3D 布置
              </button>
            )}
          </div>
        </div>
        {!live.length ? (
          <div className="first-steps">
            <button onClick={() => navigate('/new')}>
              <b>01</b>
              <span>
                准备场地<small>可上传平面图，也可从示例底图开始</small>
              </span>
            </button>
            <button onClick={() => navigate('/projects/proj_demo1?tab=scene')}>
              <b>02</b>
              <span>
                试改一个场景<small>选择组件拖动，或用 AI 看场改稿</small>
              </span>
            </button>
            <button onClick={() => navigate('/projects/proj_demo1?tab=order')}>
              <b>03</b>
              <span>
                查看交付流程<small>从客户确认到派工、验收与结清</small>
              </span>
            </button>
          </div>
        ) : (
          <div className="pl-hero-stats">
            <div className="pl-hero-stat">
              <b>{live.length}</b>
              <span>项目总数</span>
            </div>
            <div className="pl-hero-stat accent">
              <b>{formatMoney(centsToStr(stats.quoteSum))}</b>
              <span>项目报价合计（不含示例）</span>
            </div>
            <div className="pl-hero-stat">
              <b>{stats.exported}</b>
              <span>已导出项目</span>
            </div>
            <div className="pl-hero-stat">
              <b>{stats.overCount}</b>
              <span>超预算项目</span>
            </div>
          </div>
        )}
      </div>
      <div className="project-filters">
        <button aria-pressed={!examples} onClick={() => setExamples(false)}>
          业务项目 · {live.length}
        </button>
        <button aria-pressed={examples} onClick={() => setExamples(true)}>
          示例场地 · {all.length - live.length}
        </button>
        <span>{examples ? '可直接试用，复制后作为新项目编辑' : '报价随物料与价格表更新'}</span>
      </div>
      <div className="pl-toolbar">
        <div className="pl-search">
          <span className="ico">
            <Icon name="search" size={15} />
          </span>
          <input
            className="input"
            placeholder="搜索项目名称、编号、客户…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="pl-toolbar-right">
          <select
            className="select"
            style={{ width: 130 }}
            value={status}
            onChange={(e) => setStatus(e.target.value as 'all' | ProjectStatus)}
          >
            <option value="all">全部状态</option>
            {statusOptions.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ width: 120 }}
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
          >
            <option value="all">全部类型</option>
            {EVENT_TYPES.map((e) => (
              <option key={e.value} value={e.value}>
                {e.label}
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ width: 142 }}
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
          >
            <option value="updated">按最近更新</option>
            <option value="created">按创建时间</option>
            <option value="total">按报价金额（高→低）</option>
            <option value="name">按项目名称</option>
          </select>
        </div>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon="projects"
          title="还没有布置项目"
          desc="从上传平面图与一句活动需求开始，三步即可得到方案书、点位图、效果示意与可对账的报价单。"
          action={
            <button className="btn btn-primary" onClick={() => navigate('/new')}>
              <Icon name="plus" size={15} /> 新建第一个项目
            </button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="search"
          title="没有符合条件的项目"
          desc="试试调整搜索关键词或筛选条件。"
          action={
            <button
              className="btn btn-outline"
              onClick={() => {
                setQuery('');
                setStatus('all');
                setEventType('all');
              }}
            >
              清空筛选条件
            </button>
          }
        />
      ) : (
        <div className="pl-grid">
          {rows.map(({ p, total, reconcilePass, over, usedPct, overPct, budgetCents, lineCount }) => {
            const sm = styleMeta(p.brief.style);
            const hasQuote = p.points.length > 0 && lineCount > 0;
            return (
              <article className="proj-card" key={p.id}>
                <div className="proj-thumb" onClick={() => navigate(`/projects/${p.id}`)} style={{ cursor: 'pointer' }}>
                  <ProjectPlan project={p} />
                  <div className="proj-thumb-tint" style={{ background: sm.palette[0] }} />
                  <div className="proj-thumb-shade" />
                  <div className="proj-thumb-top">
                    <StatusBadge status={p.status} />
                    <Badge tone="ink" dot>
                      v{p.version}
                    </Badge>
                  </div>
                  <div className="proj-thumb-bottom">
                    <span>{p.code}</span>
                    <span>
                      {p.venue.boundary.length >= 4
                        ? `${p.venue.boundary.reduce((mx, pt) => Math.max(mx, pt[0]), 0).toFixed(0)} × ${p.venue.boundary.reduce((my, pt) => Math.max(my, pt[1]), 0).toFixed(0)} m`
                        : '—'}
                    </span>
                  </div>
                </div>
                <div className="proj-body">
                  <div className="proj-code">
                    <Icon name="clock" size={12} /> 更新于 {fmtDateTime(p.updatedAt)}
                    {hasQuote ? (
                      reconcilePass ? (
                        <span style={{ marginLeft: 'auto' }} className="t-success">
                          对账通过
                        </span>
                      ) : (
                        <span style={{ marginLeft: 'auto' }} className="t-danger">
                          对账异常
                        </span>
                      )
                    ) : null}
                  </div>
                  <div className="proj-name" onClick={() => navigate(`/projects/${p.id}`)} title={p.name}>
                    {p.name}
                  </div>
                  <div className="proj-meta">
                    <span className="proj-meta-item">
                      <Icon name="layers" size={13} /> {eventTypeLabel(p.brief.eventType)}
                    </span>
                    <span className="proj-meta-item">
                      <Icon name="calendar" size={13} /> {p.brief.date || '日期待定'}
                    </span>
                    <span className="proj-meta-item">
                      <Icon name="users" size={13} /> {p.brief.headcount || '—'} 人
                    </span>
                    <span className="proj-meta-item">
                      <Icon name="palette" size={13} /> {sm.label}
                    </span>
                  </div>
                  <div className="proj-meta">
                    <span className="proj-meta-item">
                      <Icon name="file" size={13} /> {p.brief.clientName || '客户待补充'}
                    </span>
                    <span className="proj-meta-item">
                      <Icon name="map" size={13} /> {p.points.length} 个点位
                    </span>
                    <span className="proj-meta-item">
                      <Icon name="image" size={13} /> {p.renders.length} 张风格参考
                    </span>
                  </div>
                  <div className="proj-divider" />
                  {hasQuote ? (
                    <>
                      <div className="proj-quote">
                        <span className="proj-quote-label">价税合计</span>
                        <span className={`proj-quote-val${over ? ' over' : ''}`}>{formatMoney(total)}</span>
                      </div>
                      {budgetCents > 0n ? (
                        <div className="proj-budget">
                          <div className="proj-budget-track">
                            <i
                              className={over ? 'over' : usedPct > 85 ? 'warn' : ''}
                              style={{ width: `${Math.max(3, usedPct)}%` }}
                            />
                          </div>
                          <div className="proj-budget-text">
                            <span>预算 {formatMoney(p.brief.budget)}</span>
                            <span className={over ? 't-danger' : ''}>
                              {over ? `超支 ${overPct.toFixed(1)}%` : `占用 ${usedPct.toFixed(1)}%`}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="proj-empty-line">未设置预算上限</div>
                      )}
                    </>
                  ) : (
                    <div className="proj-empty-line">
                      {p.points.length === 0
                        ? '尚未生成点位与报价，进入工作台完成生成。'
                        : '报价不可用，请检查价格表或点位物料。'}
                    </div>
                  )}
                </div>
                <div className="proj-actions">
                  <button className="btn btn-primary btn-sm" onClick={() => navigate(`/projects/${p.id}`)}>
                    <Icon name="play" size={13} /> 进入工作台
                  </button>
                  {!!p.points.length && (
                    <button
                      className="btn btn-outline btn-sm"
                      title="打开 3D 布置"
                      onClick={() => navigate(`/projects/${p.id}?tab=scene`)}
                    >
                      <Icon name="cube" size={14} /> 3D 布置
                    </button>
                  )}
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => navigate('/projects/' + p.id + '?tab=order')}
                  >
                    <Icon name="list" size={13} /> 交付
                  </button>
                  <span className="spacer" />
                  <button className="btn btn-ghost btn-icon btn-sm" title="复制项目" onClick={() => onDuplicate(p)}>
                    <Icon name="copy" size={15} />
                  </button>
                  {!demoProject(p.id) && (
                    <button
                      className="btn btn-danger-ghost btn-icon btn-sm"
                      title="删除项目"
                      onClick={() => void onDelete(p)}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

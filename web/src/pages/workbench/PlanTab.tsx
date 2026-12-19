// 工作台 · 方案文档标签：阅读/编辑主题与各章节文案，风格与方案概要
import { useState } from 'react';
import type { Project } from '../../types';
import { eventTypeLabel, fmtDateTime, styleMeta } from '../../lib/constants';
import { themeOf } from '../../lib/planDoc';
import { buildBudgetAdvice, computeQuote } from '../../lib/quote';
import { formatMoney } from '../../lib/money';
import { useAppStore } from '../../store/useAppStore';
import { Icon } from '../../components/Icons';
import { EmptyState } from '../../components/ui';

type SecKey = 'understanding' | 'theme' | 'zones' | 'points' | 'craft';
const SECS: Array<{ key: SecKey; no: string; title: string }> = [
  { key: 'understanding', no: '01', title: '需求理解' },
  { key: 'theme', no: '02', title: '主题与风格' },
  { key: 'zones', no: '03', title: '功能分区' },
  { key: 'points', no: '04', title: '点位与物料配置' },
  { key: 'craft', no: '05', title: '工艺材质与灯光' },
];

export function PlanTab({ project, onRegenerate }: { project: Project; onRegenerate: () => void }) {
  const updateProject = useAppStore((s) => s.updateProject);
  const addToast = useAppStore((s) => s.addToast);
  const priceTables = useAppStore((s) => s.priceTables);
  const [editing, setEditing] = useState(false);
  const [, setTitle] = useState(project.plan?.themeTitle ?? '');
  const [secEdit, setSecEdit] = useState<SecKey | null>(null);
  const [draft, setDraft] = useState('');
  const [titleDraft, setTitleDraft] = useState('');

  const plan = project.plan;
  const style = styleMeta(project.brief.style);
  const theme = themeOf(project.brief.style);
  const pt = priceTables.find((t) => t.id === project.priceTableId) ?? priceTables[0];
  let total = '0.00';
  let adviceOver = false;
  try {
    const q = computeQuote(project, pt);
    total = q.summary.total;
    adviceOver = buildBudgetAdvice(project, q, pt).overBudget;
  } catch {
    /* 忽略 */
  }

  if (!plan) {
    return (
      <div className="card">
        <div className="card-body">
          <EmptyState
            icon="plan"
            title="方案文案尚未生成"
            desc="点击「重新生成」，按已确认的需求和场地重新安排点位、生成方案。"
            action={
              <button className="btn btn-primary" onClick={onRegenerate}>
                <Icon name="sparkles" size={15} /> 生成方案
              </button>
            }
          />
        </div>
      </div>
    );
  }

  const startEditSec = (key: SecKey) => {
    setSecEdit(key);
    setDraft(plan.sections[key]);
  };
  const saveSec = () => {
    if (!secEdit) return;
    const key = secEdit;
    updateProject(project.id, (d) => {
      if (!d.plan) return;
      d.plan.sections[key] = draft.trim();
      d.plan.updatedAt = new Date().toISOString();
    });
    setSecEdit(null);
    addToast('方案段落已更新', 'success');
  };
  const startEditTitle = () => {
    setTitleDraft(plan.themeTitle);
    setEditing(true);
  };
  const saveTitle = () => {
    const next = titleDraft.trim();
    if (!next) {
      addToast('主题名称不能为空', 'warn');
      return;
    }
    updateProject(project.id, (d) => {
      if (!d.plan) return;
      d.plan.themeTitle = next;
      d.plan.updatedAt = new Date().toISOString();
    });
    setTitle(next);
    setEditing(false);
    addToast('主题名称已更新', 'success');
  };

  return (
    <div className="plan-wrap">
      <div className="paper-sheet">
        <div className="paper-kicker">Proposal · {project.code}</div>
        {editing ? (
          <div className="plan-edit-title" style={{ margin: '8px 0 4px' }}>
            <input
              className="input"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              placeholder="方案主题名称"
              autoFocus
            />
            <button className="btn btn-primary btn-sm" onClick={saveTitle}>
              保存
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
              取消
            </button>
          </div>
        ) : (
          <div className="paper-title">
            {plan.themeTitle}
            <button
              className="btn btn-ghost btn-icon btn-sm"
              title="编辑主题名称"
              onClick={startEditTitle}
              style={{ marginLeft: 6, verticalAlign: 'middle' }}
            >
              <Icon name="edit" size={14} />
            </button>
          </div>
        )}
        <div className="paper-sub">
          {project.name} · {eventTypeLabel(project.brief.eventType)} · {style.label} · {fmtDateTime(plan.updatedAt)}{' '}
          更新
        </div>

        {SECS.map((s) => {
          const isEdit = secEdit === s.key;
          return (
            <div className="plan-sec" key={s.key}>
              <div className="plan-sec-h">
                <span className="no">{s.no}</span>
                {s.title}
                <span className="grow" />
                {isEdit ? (
                  <span className="row gap-sm">
                    <button className="btn btn-primary btn-xs" onClick={saveSec}>
                      保存
                    </button>
                    <button className="btn btn-ghost btn-xs" onClick={() => setSecEdit(null)}>
                      取消
                    </button>
                  </span>
                ) : (
                  <button
                    className="btn btn-ghost btn-icon btn-sm"
                    title={`编辑「${s.title}」`}
                    onClick={() => startEditSec(s.key)}
                  >
                    <Icon name="edit" size={13} />
                  </button>
                )}
              </div>
              {isEdit ? (
                <textarea
                  className="textarea"
                  rows={8}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  autoFocus
                />
              ) : (
                <div className="plan-sec-body">{plan.sections[s.key] || '（暂无内容）'}</div>
              )}
            </div>
          );
        })}
      </div>

      <div className="side-stack">
        <div className="card">
          <div className="card-head">
            <div className="card-title">风格与主题</div>
          </div>
          <div className="card-body">
            <div className="strong">{style.label}</div>
            <div className="small muted" style={{ marginTop: 2 }}>
              {style.desc}
            </div>
            <div className="pal-row">
              {style.palette.map((c, i) => (
                <div className="pal-chip" key={i} style={{ background: c }}>
                  {c}
                </div>
              ))}
            </div>
            <div className="hint" style={{ marginTop: 10 }}>
              主题意象：{theme.name}「{theme.slogan}」
            </div>
            <div className="row wrap gap-sm" style={{ marginTop: 8 }}>
              {theme.keywords.map((k) => (
                <span className="tag" key={k}>
                  {k}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-title">方案摘要</div>
          </div>
          <div className="card-body">
            <div className="info-list">
              <div className="li">
                <span>项目编号</span>
                <b className="mono">{project.code}</b>
              </div>
              <div className="li">
                <span>客户 / 主办方</span>
                <b>{project.brief.clientName || '—'}</b>
              </div>
              <div className="li">
                <span>活动日期</span>
                <b className="mono">{project.brief.date || '待定'}</b>
              </div>
              <div className="li">
                <span>人数规模</span>
                <b className="mono">{project.brief.headcount || '—'} 人</b>
              </div>
              <div className="li">
                <span>点位数量</span>
                <b className="mono">{project.points.length} 个</b>
              </div>
              <div className="li">
                <span>当前版本</span>
                <b className="mono">v{project.version}</b>
              </div>
              <div className="li">
                <span>价税合计</span>
                <b className="mono">{formatMoney(total)}</b>
              </div>
              {adviceOver && (
                <div className="li">
                  <span>预算状态</span>
                  <b className="t-danger">已超预算</b>
                </div>
              )}
            </div>
            {project.brief.special && (
              <div className="notice warn" style={{ marginTop: 12 }}>
                <span className="n-ico">
                  <Icon name="alert" size={15} />
                </span>
                <div>
                  <b>特殊要求</b>
                  <div className="small" style={{ marginTop: 3, lineHeight: 1.7 }}>
                    {project.brief.special}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="notice info">
          <span className="n-ico">
            <Icon name="edit" size={15} />
          </span>
          <div>点击段落旁的编辑按钮修改文案。更改主题名称后，3D 背板将同步更新。</div>
        </div>
      </div>
    </div>
  );
}

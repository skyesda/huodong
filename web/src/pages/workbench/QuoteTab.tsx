// 工作台 · 报价标签：折扣控件、明细表、汇总、七步计算过程、对账面板与预算建议
import { useMemo } from 'react';
import type { DiscountType, Project } from '../../types';
import { CATEGORY_LABEL, DISCOUNT_LABEL } from '../../lib/constants';
import { buildBudgetAdvice, buildCalcSteps, computeQuote } from '../../lib/quote';
import { centsToStr, formatMoney, toCents, validateMoneyInput } from '../../lib/money';
import { useAppStore } from '../../store/useAppStore';
import { Icon } from '../../components/Icons';
import { Badge } from '../../components/ui';
import { useNavigate } from 'react-router-dom';

export function QuoteTab({ project }: { project: Project }) {
  const navigate = useNavigate();
  const updateProject = useAppStore((s) => s.updateProject);
  const addToast = useAppStore((s) => s.addToast);
  const priceTables = useAppStore((s) => s.priceTables);
  const pt = priceTables.find((t) => t.id === project.priceTableId) ?? priceTables[0];

  const quote = useMemo(() => computeQuote(project, pt), [project, pt]);
  const calcSteps = useMemo(() => buildCalcSteps(quote), [quote]);
  const advice = useMemo(() => {
    try {
      return buildBudgetAdvice(project, quote, pt);
    } catch {
      return null;
    }
  }, [project, quote, pt]);
  const s = quote.summary;
  const reconcilePass = quote.reconcile.status === 'PASS';

  const discErr =
    project.discountType === 'percent'
      ? (() => {
          if (!project.discountValue) return null;
          const m = validateMoneyInput(project.discountValue);
          if (m) return m;
          const n = Number(project.discountValue);
          if (n < 0 || n > 100) return '比例折扣需在 0%–100% 之间';
          return null;
        })()
      : project.discountType === 'fixed'
        ? validateMoneyInput(project.discountValue || '0')
        : null;

  const patchDiscount = (patch: { discountType?: DiscountType; discountValue?: string }) => {
    updateProject(project.id, (d) => {
      if (patch.discountType !== undefined) d.discountType = patch.discountType;
      if (patch.discountValue !== undefined) d.discountValue = patch.discountValue;
      if (patch.discountType === 'none') d.discountValue = '';
    });
  };

  const applyAdviceDiscount = () => {
    const sug = advice?.suggestions.find((x) => x.action === 'discount');
    if (!sug) return;
    updateProject(project.id, (d) => {
      d.discountType = 'percent';
      d.discountValue = sug.discountValue ?? '10.00';
    });
    addToast(`已按建议应用比例折扣 ${sug.discountValue ?? '10.00'}%`, 'success');
  };

  const exportBlocked = !reconcilePass || !!quote.error;

  return (
    <div className="quote-grid">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">报价单明细</div>
              <div className="card-sub">
                价格表「{pt?.name ?? '—'}」当前启用 V{quote.priceTableVersion}，税率 {s.taxRatePct}
              </div>
            </div>
            <Badge tone={reconcilePass ? 'success' : 'danger'} dot>
              {reconcilePass ? '对账通过' : '对账未通过'}
            </Badge>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table className="table compact">
                <thead>
                  <tr>
                    <th style={{ width: 42 }}>行</th>
                    <th style={{ width: 58 }}>分组</th>
                    <th style={{ width: 110 }}>物料编码</th>
                    <th>名称</th>
                    <th style={{ width: 112 }}>规格</th>
                    <th style={{ width: 46 }}>单位</th>
                    <th className="num" style={{ width: 72 }}>
                      数量
                    </th>
                    <th className="num" style={{ width: 96 }}>
                      未税单价
                    </th>
                    <th className="num" style={{ width: 104 }}>
                      小计
                    </th>
                    <th style={{ width: 150 }}>备注</th>
                  </tr>
                </thead>
                <tbody>
                  {quote.lines.map((l) => (
                    <tr key={l.no}>
                      <td className="mono muted">{l.no}</td>
                      <td>
                        <span
                          className={`badge ${l.group === 'material' ? 't-info' : l.group === 'labor' ? 't-warn' : 't-neutral'}`}
                        >
                          {CATEGORY_LABEL[l.group]}
                        </span>
                      </td>
                      <td className="mono small">{l.sku}</td>
                      <td className="cell-strong">
                        {l.name}
                        {l.historicalPrice && (
                          <span
                            className="badge t-warn"
                            style={{ marginLeft: 6 }}
                            title="该物料当前已停用或缺失，采用最近历史启用价"
                          >
                            历史价
                          </span>
                        )}
                      </td>
                      <td className="small muted">{l.specText}</td>
                      <td className="mono">{l.unit}</td>
                      <td className="num mono">{l.qty}</td>
                      <td className="num mono">{formatMoney(l.unitPrice)}</td>
                      <td className="num mono strong">{formatMoney(l.subtotal)}</td>
                      <td className="small muted">{l.remark}</td>
                    </tr>
                  ))}
                  {quote.lines.length === 0 && (
                    <tr>
                      <td colSpan={10}>
                        <div className="muted small" style={{ padding: 16, textAlign: 'center' }}>
                          暂无报价行：点位为空时无法派生物料，请先生成方案或添加点位。
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          {quote.error && (
            <div className="card-foot" style={{ background: '#fdf1ef', borderRadius: 0 }}>
              <span className="row gap-sm t-danger small">
                <Icon name="alert" size={14} /> 报价计算异常：{quote.error}
              </span>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">计算过程（七步）</div>
              <div className="card-sub">各项金额四舍五入到分。</div>
            </div>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table className="table compact">
                <thead>
                  <tr>
                    <th style={{ width: 40 }}>步</th>
                    <th style={{ width: 130 }}>项目</th>
                    <th>公式</th>
                    <th className="num" style={{ width: 150 }}>
                      结果
                    </th>
                    <th style={{ width: 240 }}>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {calcSteps.map((c) => (
                    <tr key={c.no}>
                      <td className="mono strong">{c.no}</td>
                      <td className="cell-strong">{c.label}</td>
                      <td className="small">{c.formula}</td>
                      <td className="num mono strong">{c.result}</td>
                      <td className="small muted">{c.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">折扣设置</div>
              <div className="card-sub">修改后立即重算。也可在下方输入「打九折」或「立减 500 元」。</div>
            </div>
          </div>
          <div className="card-body">
            <div className="grid-2">
              <div className="field" style={{ marginBottom: 0 }}>
                <label className="label">折扣方式</label>
                <select
                  className="select"
                  value={project.discountType}
                  onChange={(e) => patchDiscount({ discountType: e.target.value as DiscountType })}
                >
                  {(Object.keys(DISCOUNT_LABEL) as DiscountType[]).map((k) => (
                    <option key={k} value={k}>
                      {DISCOUNT_LABEL[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label className="label">
                  {project.discountType === 'percent'
                    ? '折扣比例（%）'
                    : project.discountType === 'fixed'
                      ? '立减金额（元）'
                      : '折扣值'}
                  {project.discountType !== 'none' && <span className="req">*</span>}
                </label>
                <div className="input-wrap">
                  {project.discountType === 'fixed' && <span className="prefix">¥</span>}
                  <input
                    className={`input mono${discErr ? ' invalid' : ''}`}
                    disabled={project.discountType === 'none'}
                    placeholder={
                      project.discountType === 'none'
                        ? '未启用折扣'
                        : project.discountType === 'percent'
                          ? '如 10'
                          : '如 500'
                    }
                    inputMode="decimal"
                    value={project.discountValue}
                    onChange={(e) => patchDiscount({ discountValue: e.target.value.replace(/[^\d.]/g, '') })}
                  />
                  {project.discountType === 'percent' && <span className="suffix">%</span>}
                </div>
                {discErr && <div className="error-text">{discErr}</div>}
              </div>
            </div>
            {project.discountType !== 'none' && (
              <div className="hint" style={{ marginTop: 10 }}>
                当前折扣金额 {formatMoney(s.discountAmt)}，折后未税 {formatMoney(s.netExcl)}，较未折扣少{' '}
                {formatMoney(s.discountAmt)}。
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="side-stack">
        <div className="sum-card">
          <div className="sum-card-head">
            <div className="t">报价汇总</div>
            <div className="s">含税报价 · 税率 {s.taxRatePct}</div>
          </div>
          <div className="sum-lines">
            <div className="sum-line">
              <span>物料小计（未税）</span>
              <b>{formatMoney(s.groupSubtotals.material)}</b>
            </div>
            <div className="sum-line">
              <span>人工小计（未税）</span>
              <b>{formatMoney(s.groupSubtotals.labor)}</b>
            </div>
            <div className="sum-line">
              <span>运输小计（未税）</span>
              <b>{formatMoney(s.groupSubtotals.transport)}</b>
            </div>
            <div className="sum-line">
              <span>未税小计</span>
              <b>{formatMoney(s.subtotalExcl)}</b>
            </div>
            <div className="sum-line">
              <span>折扣（{DISCOUNT_LABEL[quote.discountType]}）</span>
              <b>− {formatMoney(s.discountAmt)}</b>
            </div>
            <div className="sum-line">
              <span>折后未税</span>
              <b>{formatMoney(s.netExcl)}</b>
            </div>
            <div className="sum-line">
              <span>税额（{s.taxRatePct}）</span>
              <b>{formatMoney(s.taxAmt)}</b>
            </div>
          </div>
          <div className="sum-total">
            <div className="row1">
              <span>价税合计</span>
              <span className="big">{formatMoney(s.total)}</span>
            </div>
            <div className="sum-upper">大写：{s.totalUpper || '—'}</div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-title">对账校验</div>
            <Badge tone={reconcilePass ? 'success' : 'danger'} dot>
              {reconcilePass ? '通过' : '需核对'}
            </Badge>
          </div>
          <div className="card-body">
            <div className={`recon-box ${quote.reconcile.status}`}>
              <div className="rb-title">
                <Icon name={reconcilePass ? 'shield' : 'alert'} size={14} />
                {reconcilePass ? '清单与报价一致' : `发现 ${quote.reconcile.diffs.length} 处差异`}
              </div>
              {reconcilePass ? (
                <div>数量、单价、各项小计与总额均一致。</div>
              ) : (
                <ul>
                  {quote.reconcile.diffs.map((d, i) => (
                    <li key={i}>{d.message}</li>
                  ))}
                </ul>
              )}
              <div className="recon-counts">
                <span className="badge t-neutral">物料行 {quote.reconcile.materialLineCount}</span>
                <span className="badge t-neutral">人工 {quote.reconcile.laborCount}</span>
                <span className="badge t-neutral">运输 {quote.reconcile.transportCount}</span>
              </div>
            </div>
          </div>
        </div>

        {advice && advice.hasBudget && (
          <div className="card">
            <div className="card-head">
              <div className="card-title">预算分析</div>
              <Badge tone={advice.overBudget ? 'danger' : 'success'} dot>
                {advice.overBudget ? '超预算' : '预算内'}
              </Badge>
            </div>
            <div className="card-body">
              <div className="info-list">
                <div className="li">
                  <span>预算上限</span>
                  <b className="mono">{formatMoney(advice.budget)}</b>
                </div>
                <div className="li">
                  <span>当前价税合计</span>
                  <b className="mono">{formatMoney(advice.total)}</b>
                </div>
                {advice.overBudget ? (
                  <>
                    <div className="li">
                      <span>超出金额</span>
                      <b className="mono t-danger">{formatMoney(advice.over)}</b>
                    </div>
                    <div className="li">
                      <span>超出比例</span>
                      <b className="mono t-danger">{advice.overPct}</b>
                    </div>
                  </>
                ) : (
                  <div className="li">
                    <span>可用余量</span>
                    <b className="mono t-success">
                      {formatMoney(centsToStr(toCents(advice.budget) - toCents(advice.total)))}
                    </b>
                  </div>
                )}
              </div>
              {advice.overBudget && advice.suggestions.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <div className="label" style={{ marginBottom: 4 }}>
                    调价建议
                  </div>
                  {advice.suggestions.map((sg) => (
                    <div className="advice-item" key={sg.key}>
                      <Icon name="info" size={14} style={{ color: 'var(--accent)', marginTop: 2, flex: '0 0 auto' }} />
                      <div className="grow">
                        <b>{sg.title}</b>
                        <div>{sg.detail}</div>
                        {sg.action === 'discount' && (
                          <button
                            className="btn btn-outline btn-xs"
                            style={{ marginTop: 5 }}
                            onClick={applyAdviceDiscount}
                          >
                            应用 {sg.discountValue}% 折扣
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="card">
          <div className="card-body">
            {exportBlocked ? (
              <div className="notice danger" style={{ marginBottom: 10 }}>
                <span className="n-ico">
                  <Icon name="alert" size={15} />
                </span>
                <div>对账未通过，导出已被阻止。请根据上方差异修复（点位物料编码、费用行备注等）后再前往导出中心。</div>
              </div>
            ) : (
              <div className="notice success" style={{ marginBottom: 10 }}>
                <span className="n-ico">
                  <Icon name="check" size={15} />
                </span>
                <div>对账通过，可前往导出中心生成方案书 PPTX、报价单 XLSX、点位图 PNG 与交付包 ZIP。</div>
              </div>
            )}
            <button
              className="btn btn-accent btn-block"
              disabled={exportBlocked}
              onClick={() => navigate(`/projects/${project.id}/export`)}
            >
              <Icon name="export" size={15} /> 前往导出中心
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

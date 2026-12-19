// 工作台 · BOM 物料清单与人工/运输费用行：可编辑备注与费用，自动派生报价
import type { FeeRow, Project, Unit } from '../../types';
import { UNITS, uid } from '../../lib/constants';
import { buildBom, bomTotalsByUnit } from '../../lib/bom';
import { versionOf } from '../../lib/priceSeed';
import { centsToStr, formatMoney, mulQtyPrice } from '../../lib/money';
import { useAppStore } from '../../store/useAppStore';
import { Icon } from '../../components/Icons';
import { Badge, EmptyState } from '../../components/ui';

export function BomTab({ project }: { project: Project }) {
  const updateProject = useAppStore((s) => s.updateProject);
  const addToast = useAppStore((s) => s.addToast);
  const priceTables = useAppStore((s) => s.priceTables);

  const priceTable = priceTables.find((t) => t.id === project.priceTableId) ?? priceTables[0];
  const version =
    versionOf(priceTable, project.quoteVersionMode === 'history' ? project.quoteVersion : undefined) ??
    priceTable?.versions[priceTable.versions.length - 1];
  const rows = buildBom(project.points, version, project.bomRemarks);
  const totals = bomTotalsByUnit(rows);

  const setRemark = (sku: string, specText: string, value: string) => {
    const key = `${sku}|${specText}`;
    updateProject(
      project.id,
      (d) => {
        const remarks = { ...d.bomRemarks };
        if (value.trim()) remarks[key] = value.trim();
        else delete remarks[key];
        d.bomRemarks = remarks;
      },
      { history: false }
    );
  };

  const patchFee = (id: string, patch: Partial<FeeRow>) => {
    updateProject(project.id, (d) => {
      const row = d.feeRows.find((r) => r.id === id);
      if (row) Object.assign(row, patch);
    });
  };

  const addFee = (category: 'labor' | 'transport') => {
    const id = uid('fee');
    updateProject(project.id, (d) => {
      d.feeRows.push({
        id,
        category,
        name: category === 'labor' ? '新增人工项' : '新增运输项',
        spec: '',
        unit: '项',
        qty: '1',
        unitPrice: '0.00',
        remark: '',
      });
    });
    addToast('已新增费用行，请补齐名称、单价与备注（对账要求）', 'info');
  };

  const removeFee = (id: string) => {
    updateProject(project.id, (d) => {
      d.feeRows = d.feeRows.filter((r) => r.id !== id);
    });
    addToast('已删除费用行，可撤销', 'info');
  };

  const feeTotal = project.feeRows.reduce((sum, r) => {
    try {
      if (!/^\d+(\.\d{1,2})?$/.test(r.qty.trim())) return sum;
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(r.unitPrice.trim())) return sum;
      return sum + mulQtyPrice(r.qty.trim(), r.unitPrice.trim());
    } catch {
      return sum;
    }
  }, 0n);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">物料清单</div>
            <div className="card-sub">
              面积按价格表选用宽×深或宽×高，桁架立柱按高度计。价格表 V{version?.version ?? '—'}
            </div>
          </div>
          <div className="row gap-sm">
            <Badge tone="neutral">{rows.length} 行</Badge>
            <Badge tone="info">{project.points.length} 个点位</Badge>
          </div>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          {rows.length === 0 ? (
            <div style={{ padding: 20 }}>
              <EmptyState icon="list" title="暂无物料清单" desc="先在点位图中添加物料，或重新生成方案。" />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table compact bom-table">
                <thead>
                  <tr>
                    <th style={{ width: 58 }}>序号</th>
                    <th style={{ width: 124 }}>物料编码</th>
                    <th>物料名称</th>
                    <th style={{ width: 150 }}>规格（W×D×H）</th>
                    <th style={{ width: 150 }}>材质 / 说明</th>
                    <th style={{ width: 52 }}>单位</th>
                    <th className="num" style={{ width: 88 }}>
                      数量
                    </th>
                    <th style={{ width: 130 }}>关联分区</th>
                    <th style={{ width: 190 }}>备注（可编辑）</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.no}>
                      <td className="mono">{r.no}</td>
                      <td className="mono small">{r.sku}</td>
                      <td className="cell-strong">
                        {r.name}
                        {r.pointIds.length > 1 && <span className="cell-sub">（{r.pointIds.length} 个点位合并）</span>}
                      </td>
                      <td className="mono small">{r.specText}</td>
                      <td className="small muted">{r.material}</td>
                      <td className="mono">{r.unit}</td>
                      <td className="num mono strong">{r.qty}</td>
                      <td className="small">{r.zone}</td>
                      <td>
                        <input
                          className="cell"
                          key={r.no + ':' + (project.bomRemarks[`${r.sku}|${r.specText}`] ?? '')}
                          defaultValue={project.bomRemarks[`${r.sku}|${r.specText}`] ?? ''}
                          placeholder={r.remark && r.remark !== '—' ? r.remark : '输入备注…'}
                          onBlur={(e) => setRemark(r.sku, r.specText, e.target.value)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {totals.length > 0 && (
          <div className="card-foot" style={{ flexWrap: 'wrap' }}>
            <span className="small muted">按单位汇总</span>
            <div className="bom-unit-chips">
              {totals.map((t) => (
                <span className="bom-unit-chip" key={t.unit}>
                  {t.unit}
                  <b>{t.total}</b>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">人工与运输费用</div>
            <div className="card-sub">独立成组参与报价与对账；每行必须有名称、数量 &gt; 0、单价与必填备注</div>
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
          {project.feeRows.length === 0 && <div className="hint">暂无费用行，点击右上角添加人工或运输项。</div>}
          {project.feeRows.map((r, idx) => {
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
                    className={`input${r.name.trim() ? '' : ' invalid'}`}
                    placeholder={`第 ${idx + 1} 行费用名称`}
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
                    onClick={() => removeFee(r.id)}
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
                    placeholder="备注（必填）：计价口径、是否含装卸等，缺少备注将导致对账不通过"
                    value={r.remark}
                    onChange={(e) => patchFee(r.id, { remark: e.target.value })}
                  />
                </div>
              </div>
            );
          })}
          <div className="hr" />
          <div className="row between">
            <span className="small muted">共 {project.feeRows.length} 项 · 标记红色的字段不合法会阻止对账通过</span>
            <span className="strong mono">费用合计 {formatMoney(centsToStr(feeTotal))}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

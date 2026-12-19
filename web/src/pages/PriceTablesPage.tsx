// 价格表管理：查看版本、编辑 物料编码 与税率、保存生成新版本（版本 +1 并为引用项目写快照）
import { useEffect, useMemo, useState } from 'react';
import type { Category, PriceItem, PriceTable, PriceTableVersion, Unit } from '../types';
import { CATEGORIES, UNITS, fmtDateTime } from '../lib/constants';
import { currentVersionOf, versionOf } from '../lib/priceSeed';
import { rateToPct, pctToRate, taxRatePercent, validateMoneyInput } from '../lib/money';
import { useAppStore } from '../store/useAppStore';
import { Icon } from '../components/Icons';
import { Badge, FieldError, PageHeader, Switch } from '../components/ui';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

interface EditDraft {
  name: string;
  taxRatePct: string;
  note: string;
  changeSummary: string;
  items: PriceItem[];
}

export function PriceTablesPage() {
  const priceTables = useAppStore((s) => s.priceTables);
  const projects = useAppStore((s) => s.projects);
  const savePriceTable = useAppStore((s) => s.savePriceTable);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const addToast = useAppStore((s) => s.addToast);

  const [activeId, setActiveId] = useState<string>(() => priceTables[0]?.id ?? '');
  const active: PriceTable | undefined = priceTables.find((t) => t.id === activeId) ?? priceTables[0];
  const curVer: PriceTableVersion | undefined = currentVersionOf(active);

  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | Category>('all');
  const [histVersion, setHistVersion] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!active) return;
    const v = currentVersionOf(active);
    if (!v) return;
    setDraft({
      name: active.name,
      taxRatePct: rateToPct(v.taxRate),
      note: v.note,
      changeSummary: '',
      items: clone(v.items),
    });
    setDirty(false);
    setHistVersion(null);
    setQuery('');
    setCatFilter('all');
  }, [activeId, active?.currentVersion, active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const usageCount = useMemo(
    () => projects.filter((p) => p.priceTableId === active?.id).length,
    [projects, active?.id]
  );

  if (!active || !curVer || !draft) {
    return (
      <div className="page">
        <PageHeader title="价格表" sub="暂无可用的价格表数据" />
      </div>
    );
  }

  const hist: PriceTableVersion | undefined = histVersion ? versionOf(active, histVersion) : undefined;
  const editingDisabled = histVersion !== null;

  const patchItem = (sku: string, patch: Partial<PriceItem>) => {
    setDraft((d) => {
      if (!d) return d;
      return { ...d, items: d.items.map((it) => (it.sku === sku ? { ...it, ...patch } : it)) };
    });
    setDirty(true);
  };

  const addItem = () => {
    let n = draft.items.length + 1;
    let sku = `M-NEW-${String(n).padStart(2, '0')}`;
    while (draft.items.some((i) => i.sku === sku)) {
      n += 1;
      sku = `M-NEW-${String(n).padStart(2, '0')}`;
    }
    setDraft((d) => {
      if (!d) return d;
      return {
        ...d,
        items: [
          ...d.items,
          {
            sku,
            name: '新增物料',
            spec: '',
            unit: '个',
            category: 'material',
            unitPriceExclTax: '0.00',
            enabled: true,
            region: '',
            supplier: '',
            costPriceExclTax: '',
            ext: {},
          },
        ],
      };
    });
    setDirty(true);
    addToast(`已新增物料：${sku}，请完善名称与价格后保存`, 'info');
  };

  const removeItem = async (sku: string) => {
    const used = projects.some((p) => p.priceTableId === active.id && p.points.some((pt) => pt.materialSku === sku));
    const ok = await askConfirm({
      title: '删除物料',
      message: used
        ? `物料编码 ${sku} 正被本机项目点位引用。删除后这些点位将按历史价回退或报错，建议改用「停用」而非删除。确定仍要删除吗？`
        : `确定从当前编辑草稿中移除物料 ${sku} 吗？（保存后生效，旧版本仍可回溯）`,
      confirmText: '删除',
      tone: 'danger',
    });
    if (!ok) return;
    setDraft((d) => (d ? { ...d, items: d.items.filter((i) => i.sku !== sku) } : d));
    setDirty(true);
  };

  const pctErr = (() => {
    const m = validateMoneyInput(draft.taxRatePct);
    if (m) return m;
    const n = Number(draft.taxRatePct);
    if (n < 0 || n > 100) return '税率需在 0%–100% 之间';
    return null;
  })();

  const nameErr = draft.name.trim() ? null : '请填写价格表名称';

  const validateAll = (): string | null => {
    if (nameErr) return nameErr;
    if (pctErr) return pctErr;
    const seen = new Set<string>();
    for (let i = 0; i < draft.items.length; i++) {
      const it = draft.items[i];
      if (!it.sku.trim()) return `第 ${i + 1} 行缺少 物料编码`;
      if (seen.has(it.sku)) return `物料编码重复：${it.sku}`;
      seen.add(it.sku);
      if (!it.name.trim()) return `物料编码 ${it.sku} 缺少名称`;
      const pe = validateMoneyInput(it.unitPriceExclTax);
      if (pe) return `物料编码 ${it.sku} 未税单价不合法：${pe}`;
      if (it.costPriceExclTax && it.costPriceExclTax.trim()) {
        const ce = validateMoneyInput(it.costPriceExclTax);
        if (ce) return `物料编码 ${it.sku} 成本价不合法：${ce}`;
      }
    }
    return null;
  };

  const save = async () => {
    if (saving) return;
    const err = validateAll();
    if (err) {
      addToast(err, 'error');
      return;
    }
    if (draft.items.length === 0) {
      addToast('至少保留 1 项物料', 'error');
      return;
    }
    const ok = await askConfirm({
      title: '保存为新版本',
      message: `将把「${draft.name.trim()}」保存为 V${active.currentVersion + 1}。${usageCount} 个相关项目将保留改价前的快照，确认保存吗？`,
      confirmText: `保存为 V${active.currentVersion + 1}`,
      tone: 'primary',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const nv = savePriceTable(active.id, {
        name: draft.name.trim(),
        taxRate: pctToRate(draft.taxRatePct),
        items: draft.items,
        note: draft.note,
        changeSummary: draft.changeSummary,
      });
      if (nv > 0) {
        setDirty(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const discard = async () => {
    if (!dirty) {
      addToast('当前没有未保存的更改', 'info');
      return;
    }
    const ok = await askConfirm({
      title: '放弃未保存修改',
      message: '将把当前编辑内容还原为当前版本的数据，未保存的更改会丢失，是否继续？',
      confirmText: '放弃修改',
      tone: 'danger',
    });
    if (!ok) return;
    setDraft({
      name: active.name,
      taxRatePct: rateToPct(curVer.taxRate),
      note: curVer.note,
      changeSummary: '',
      items: clone(curVer.items),
    });
    setDirty(false);
    addToast('已还原为当前版本数据', 'info');
  };

  const viewItems = editingDisabled && hist ? hist.items : draft.items;
  const q = query.trim().toLowerCase();
  const filtered = viewItems.filter((it) => {
    if (catFilter !== 'all' && it.category !== catFilter) return false;
    if (!q) return true;
    return (
      it.sku.toLowerCase().includes(q) ||
      it.name.toLowerCase().includes(q) ||
      it.spec.toLowerCase().includes(q) ||
      (it.supplier ?? '').toLowerCase().includes(q)
    );
  });
  const enabledCount = viewItems.filter((i) => i.enabled).length;

  return (
    <div className="page">
      <PageHeader
        title="价格表管理"
        sub="编辑物料、单价和税率。保存为新版本后，可查看之前的报价。"
        actions={
          editingDisabled ? (
            <button className="btn btn-outline" onClick={() => setHistVersion(null)}>
              <Icon name="chevronLeft" size={15} /> 返回当前版本编辑
            </button>
          ) : (
            <>
              <button className="btn btn-ghost" onClick={discard} disabled={!dirty}>
                <Icon name="rotate" size={14} /> 放弃修改
              </button>
              <button className="btn btn-accent" onClick={save} disabled={!dirty || saving}>
                <Icon name="save" size={15} /> {saving ? '保存中…' : `保存为 V${active.currentVersion + 1}`}
              </button>
            </>
          )
        }
      />

      <div className="pt-grid">
        <div className="pt-list">
          {priceTables.map((t) => {
            const v = currentVersionOf(t);
            const cnt = projects.filter((p) => p.priceTableId === t.id).length;
            return (
              <button
                key={t.id}
                className={`pt-card${t.id === active.id ? ' active' : ''}`}
                onClick={() => setActiveId(t.id)}
              >
                <div className="pt-name">
                  {t.name}
                  {t.isDefault && <Badge tone="info">默认</Badge>}
                </div>
                <div className="pt-meta">
                  <span>当前版本 V{t.currentVersion}</span>
                  <span>税率 {taxRatePercent(v?.taxRate ?? '0.0000')}</span>
                  <span>{v?.items.length ?? 0} 项物料</span>
                  <span>引用项目 {cnt} 个</span>
                  <span>更新于 {fmtDateTime(t.updatedAt)}</span>
                </div>
              </button>
            );
          })}
          <div className="notice info">
            <span className="n-ico">
              <Icon name="info" size={15} />
            </span>
            <div className="small" style={{ lineHeight: 1.75 }}>
              背景板或显示屏可选宽×高，舞台和地毯可选宽×深。保存后可在历史版本中查看原价目。
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <div className="card-title">版本历史</div>
              <span className="badge t-neutral">{active.versions.length}</span>
            </div>
            <div className="card-body">
              {active.versions
                .slice()
                .sort((a, b) => b.version - a.version)
                .map((v) => (
                  <div className="pt-ver-item" key={v.version}>
                    <div className="pv-top">
                      <Badge tone={v.version === active.currentVersion ? 'success' : 'neutral'}>V{v.version}</Badge>
                      <span className="mono small">税率 {taxRatePercent(v.taxRate)}</span>
                      <span className="small muted">{v.items.length} 项物料</span>
                      <span className="grow" />
                      <button
                        className="btn btn-ghost btn-xs"
                        onClick={() => setHistVersion(v.version === active.currentVersion ? null : v.version)}
                      >
                        {v.version === active.currentVersion ? '当前' : histVersion === v.version ? '取消查看' : '查看'}
                      </button>
                    </div>
                    <div className="pv-note">
                      {v.changeSummary || '—'}
                      <br />
                      {fmtDateTime(v.createdAt)}
                      {v.note ? ` · ${v.note}` : ''}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          {editingDisabled && hist && (
            <div className="notice warn">
              <span className="n-ico">
                <Icon name="history" size={15} />
              </span>
              <div>
                正在只读查看历史版本 <b>V{hist.version}</b>（{fmtDateTime(hist.createdAt)}
                ）。历史版本不可编辑；点击右上角「返回当前版本编辑」继续修改。
              </div>
            </div>
          )}

          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">基础信息</div>
                <div className="card-sub">
                  当前版本 V{active.currentVersion} · 引用项目 {usageCount} 个
                  {hist ? ` · 正在查看 V${hist.version}` : ''}
                </div>
              </div>
              {dirty && !editingDisabled && (
                <Badge tone="warn" dot>
                  有未保存修改
                </Badge>
              )}
            </div>
            <div className="card-body">
              <div className="grid-2">
                <div className="field">
                  <label className="label req">价格表名称</label>
                  <input
                    className={`input${nameErr ? ' invalid' : ''}`}
                    disabled={editingDisabled}
                    value={draft.name}
                    onChange={(e) => {
                      setDraft({ ...draft, name: e.target.value });
                      setDirty(true);
                    }}
                  />
                  <FieldError>{nameErr}</FieldError>
                </div>
                <div className="field">
                  <label className="label req">税率（%）</label>
                  <div className="input-wrap suffix">
                    <input
                      className={`input mono${pctErr ? ' invalid' : ''}`}
                      disabled={editingDisabled}
                      inputMode="decimal"
                      value={draft.taxRatePct}
                      onChange={(e) => {
                        setDraft({ ...draft, taxRatePct: e.target.value.replace(/[^\d.]/g, '') });
                        setDirty(true);
                      }}
                    />
                    <span>%</span>
                  </div>
                  <FieldError>{pctErr}</FieldError>
                  <div className="hint">税率跟随价格表版本，是税额计算的唯一来源</div>
                </div>
              </div>
              <div className="grid-2" style={{ marginTop: 12 }}>
                <div className="field">
                  <label className="label">版本备注</label>
                  <input
                    className="input"
                    disabled={editingDisabled}
                    placeholder="如：季度调价 / 新增物料"
                    value={draft.note}
                    onChange={(e) => {
                      setDraft({ ...draft, note: e.target.value });
                      setDirty(true);
                    }}
                  />
                </div>
                <div className="field">
                  <label className="label">变更说明（写入版本历史）</label>
                  <input
                    className="input"
                    disabled={editingDisabled}
                    placeholder="如：主舞台单价上调 5%，新增 LED 屏"
                    value={draft.changeSummary}
                    onChange={(e) => {
                      setDraft({ ...draft, changeSummary: e.target.value });
                      setDirty(true);
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">
                  物料明细（{filtered.length} / {viewItems.length}）
                </div>
                <div className="card-sub">已启用 {enabledCount} 项。停用后，已有点位会标明最近一次启用的历史价。</div>
              </div>
              {!editingDisabled && (
                <button className="btn btn-outline btn-sm" onClick={addItem}>
                  <Icon name="plus" size={13} /> 新增物料
                </button>
              )}
            </div>
            <div className="card-body">
              <div className="pt-toolbar">
                <div className="input-wrap prefix grow">
                  <span>
                    <Icon name="search" size={14} />
                  </span>
                  <input
                    className="input input-sm"
                    placeholder="搜索物料编码 / 名称 / 规格 / 供应商"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <select
                  className="select input-sm"
                  style={{ width: 140 }}
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value as 'all' | Category)}
                >
                  <option value="all">全部分类</option>
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="table-wrap">
                <table className="table compact pt-table">
                  <thead>
                    <tr>
                      <th style={{ width: 120 }}>物料编码</th>
                      <th style={{ minWidth: 180 }}>名称</th>
                      <th style={{ minWidth: 148 }}>规格 / 材质</th>
                      <th style={{ minWidth: 94 }}>计价单位</th>
                      <th style={{ width: 78 }}>分类</th>
                      <th className="num" style={{ width: 104 }}>
                        未税单价
                      </th>
                      <th className="num" style={{ width: 96 }}>
                        成本价
                      </th>
                      <th style={{ width: 110 }}>产地/区域</th>
                      <th style={{ width: 120 }}>供应商</th>
                      <th style={{ width: 58 }}>启用</th>
                      <th style={{ width: 52 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((it) => (
                      <tr key={it.sku} className={it.enabled ? '' : 'disabled-row'}>
                        <td>
                          <input
                            className="cell"
                            style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}
                            disabled={editingDisabled}
                            defaultValue={it.sku}
                            key={`${it.sku}:sku`}
                            onBlur={(e) => {
                              const v = e.target.value.trim();
                              if (v && v !== it.sku) {
                                if (draft.items.some((x) => x.sku === v)) {
                                  addToast(`物料编码已存在：${v}`, 'error');
                                  return;
                                }
                                patchItem(it.sku, { sku: v });
                              }
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="cell"
                            disabled={editingDisabled}
                            defaultValue={it.name}
                            key={`${it.sku}:name`}
                            onBlur={(e) => {
                              const v = e.target.value.trim();
                              if (v !== it.name) patchItem(it.sku, { name: v });
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="cell"
                            disabled={editingDisabled}
                            defaultValue={it.spec}
                            key={`${it.sku}:spec`}
                            onBlur={(e) => patchItem(it.sku, { spec: e.target.value.trim() })}
                          />
                          {it.category === 'material' && (
                            <input
                              className="cell"
                              aria-label={it.name + '材质'}
                              placeholder="材质说明"
                              disabled={editingDisabled}
                              value={it.ext?.material ?? ''}
                              onChange={(e) => patchItem(it.sku, { ext: { ...it.ext, material: e.target.value } })}
                            />
                          )}
                        </td>
                        <td>
                          <select
                            className="cell"
                            disabled={editingDisabled}
                            value={it.unit}
                            onChange={(e) => patchItem(it.sku, { unit: e.target.value as Unit })}
                          >
                            {UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                          {it.unit === '㎡' && (
                            <select
                              aria-label={it.name + '面积计算'}
                              className="cell"
                              disabled={editingDisabled}
                              value={it.ext?.areaBasis ?? 'floor'}
                              onChange={(e) => patchItem(it.sku, { ext: { ...it.ext, areaBasis: e.target.value } })}
                            >
                              <option value="floor">宽×深</option>
                              <option value="front">宽×高</option>
                            </select>
                          )}
                        </td>
                        <td>
                          <select
                            className="cell"
                            disabled={editingDisabled}
                            value={it.category}
                            onChange={(e) => patchItem(it.sku, { category: e.target.value as Category })}
                          >
                            {CATEGORIES.map((c) => (
                              <option key={c.value} value={c.value}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            className="cell num"
                            disabled={editingDisabled}
                            defaultValue={it.unitPriceExclTax}
                            key={`${it.sku}:price`}
                            onBlur={(e) => {
                              const v = e.target.value.trim();
                              const err = validateMoneyInput(v);
                              if (err) {
                                addToast(`物料编码 ${it.sku} 单价不合法：${err}`, 'error');
                                return;
                              }
                              if (v !== it.unitPriceExclTax) patchItem(it.sku, { unitPriceExclTax: v });
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="cell num"
                            disabled={editingDisabled}
                            placeholder="—"
                            defaultValue={it.costPriceExclTax ?? ''}
                            key={`${it.sku}:cost`}
                            onBlur={(e) => {
                              const v = e.target.value.trim();
                              if (v && validateMoneyInput(v)) {
                                addToast(`物料编码 ${it.sku} 成本价不合法`, 'error');
                                return;
                              }
                              if (v !== (it.costPriceExclTax ?? '')) patchItem(it.sku, { costPriceExclTax: v });
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className="cell"
                            disabled={editingDisabled}
                            defaultValue={it.region ?? ''}
                            key={`${it.sku}:region`}
                            onBlur={(e) => patchItem(it.sku, { region: e.target.value.trim() })}
                          />
                        </td>
                        <td>
                          <input
                            className="cell"
                            disabled={editingDisabled}
                            defaultValue={it.supplier ?? ''}
                            key={`${it.sku}:supplier`}
                            onBlur={(e) => patchItem(it.sku, { supplier: e.target.value.trim() })}
                          />
                        </td>
                        <td>
                          <Switch
                            on={it.enabled}
                            disabled={editingDisabled}
                            onChange={(v) => patchItem(it.sku, { enabled: v })}
                          />
                        </td>
                        <td>
                          {!editingDisabled && (
                            <button
                              className="btn btn-danger-ghost btn-icon btn-sm"
                              title="删除物料"
                              onClick={() => removeItem(it.sku)}
                            >
                              <Icon name="trash" size={13} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filtered.length === 0 && (
                      <tr>
                        <td colSpan={11}>
                          <div className="small muted" style={{ padding: 16, textAlign: 'center' }}>
                            没有匹配的物料
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="row between wrap gap-sm" style={{ marginTop: 10 }}>
                <span className="small muted">共 {viewItems.length} 项物料</span>
                {!editingDisabled && (
                  <span className="small muted">
                    修改单元格后按回车或点击别处生效；全部修改只在点击「保存为 V{active.currentVersion + 1}」后写入
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

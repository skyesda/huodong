import type {
  BomRow,
  CalcStep,
  FeeRow,
  PriceItem,
  PriceTable,
  PriceTableVersion,
  Project,
  Quote,
  QuoteGroup,
  QuoteLine,
  QuoteSummary,
  ReconcileDiff,
  ReconcileResult,
} from '../types';
import { CATEGORY_LABEL, uid } from './constants';
import { buildBom } from './bom';
import {
  calcPercentDiscount,
  calcTax,
  centsToStr,
  formatMoney,
  mulQtyPrice,
  parseRmbUpper,
  rmbUpper,
  roundHalfUpDiv,
  taxRatePercent,
  toCents,
  toRateScaled,
} from './money';
import { currentVersionOf, versionOf } from './priceSeed';

export interface ResolvedPrice {
  item?: PriceItem;
  historical: boolean;
  disabledNow: boolean;
  sourceVersion?: number;
}

/** 价格解析：优先当前查看版本中启用的行；停用或缺失时回退到最近的历史启用价并标记 historical */
export function resolvePriceItem(
  sku: string,
  version: PriceTableVersion,
  allVersions: PriceTableVersion[]
): ResolvedPrice {
  const direct = version.items.find((i) => i.sku === sku);
  if (direct && direct.enabled)
    return { item: direct, historical: false, disabledNow: false, sourceVersion: version.version };
  const sorted = [...allVersions].sort((a, b) => b.version - a.version);
  const prior = sorted.filter((v) => v.version <= version.version);
  for (const v of prior) {
    const it = v.items.find((i) => i.sku === sku && i.enabled);
    if (it) return { item: it, historical: true, disabledNow: !!direct && !direct.enabled, sourceVersion: v.version };
  }
  for (const v of sorted) {
    const it = v.items.find((i) => i.sku === sku && i.enabled);
    if (it) return { item: it, historical: true, disabledNow: !!direct && !direct.enabled, sourceVersion: v.version };
  }
  return {
    item: direct && direct.enabled ? direct : undefined,
    historical: false,
    disabledNow: !!direct && !direct.enabled,
    sourceVersion: undefined,
  };
}

export interface QuoteContext {
  project: Project;
  priceTable: PriceTable;
  version: PriceTableVersion;
  bom: BomRow[];
}

export function quoteContextFor(project: Project, priceTable: PriceTable): QuoteContext {
  const version =
    project.quoteVersionMode === 'history' && project.quoteVersion
      ? (versionOf(priceTable, project.quoteVersion) ?? currentVersionOf(priceTable)!)
      : currentVersionOf(priceTable)!;
  const bom = buildBom(project.points, version, project.bomRemarks);
  return { project, priceTable, version, bom };
}

/** 报价主计算：行小计 → 未税小计 → 折扣 → 折后未税 → 税额 → 价税合计 → 大写 + 七步对账 */
export function computeQuote(project: Project, priceTable: PriceTable): Quote {
  const ctx = quoteContextFor(project, priceTable);
  return computeQuoteWithContext(ctx);
}

export function computeQuoteWithContext(ctx: QuoteContext): Quote {
  const { project, priceTable, version, bom } = ctx;
  const allVersions = priceTable.versions;
  const errors: string[] = [];
  const lines: QuoteLine[] = [];
  let no = 1;

  // 物料行：严格由 BOM 逐行派生
  for (const row of bom) {
    const resolved = resolvePriceItem(row.sku, version, allVersions);
    let unitPrice = '0.00';
    let remark = row.remark || '—';
    let historical = false;
    if (!resolved.item) {
      errors.push(`SKU ${row.sku} 未在价格表中找到，无法定价`);
      remark = 'SKU 未匹配价格表';
    } else {
      unitPrice = centsToStr(toCents(resolved.item.unitPriceExclTax));
      historical = resolved.historical;
      if (resolved.disabledNow) remark = '历史价（已停用）';
      else if (resolved.historical) remark = `历史价（取自 V${resolved.sourceVersion}）`;
      if (row.remark && row.remark !== '—') remark = row.remark;
    }
    let subtotal = '0.00';
    try {
      subtotal = centsToStr(mulQtyPrice(row.qty, unitPrice));
    } catch {
      errors.push(`物料行 ${row.no} 数量或单价非法`);
    }
    if (toCents(row.qty) <= 0n) errors.push(`物料行 ${row.no}「${row.name}」数量必须大于 0`);
    lines.push({
      no: no++,
      group: 'material',
      sku: row.sku,
      name: row.name,
      specText: row.specText,
      material: row.material,
      unit: row.unit,
      qty: row.qty,
      unitPrice,
      subtotal,
      pointIds: row.pointIds,
      remark,
      historicalPrice: historical,
    });
  }

  // 人工 / 运输行：来自项目费用行（人工、运输独立成组参与对账）
  const feeList: FeeRow[] = [...project.feeRows].sort((a, b) => {
    const order = { labor: 0, transport: 1 } as const;
    return order[a.category] - order[b.category];
  });
  for (const fee of feeList) {
    let subtotal = '0.00';
    try {
      subtotal = centsToStr(mulQtyPrice(fee.qty || '0', fee.unitPrice || '0.00'));
    } catch {
      errors.push(`费用行「${fee.name}」数量或单价非法`);
    }
    if (toCents(fee.qty || '0') <= 0n) errors.push(`费用行「${fee.name}」数量必须大于 0`);
    lines.push({
      no: no++,
      group: fee.category,
      sku: fee.category === 'labor' ? 'FEE-LABOR' : 'FEE-TRANSPORT',
      name: fee.name,
      specText: fee.spec || '—',
      material: '—',
      unit: fee.unit,
      qty: fee.qty,
      unitPrice: fee.unitPrice,
      subtotal,
      pointIds: [],
      remark: fee.remark || '—',
    });
  }

  // 汇总
  const subtotalCents = lines.reduce((acc, l) => acc + toCents(l.subtotal), 0n);
  const discountType = project.discountType;
  let discountCents = 0n;
  let discountValue = project.discountValue || '';
  if (discountType === 'percent') {
    const pct = toCents(discountValue || '0');
    if (pct < 0n || pct > 10000n) {
      errors.push('比例折扣需在 0%–100% 之间');
      discountCents = calcPercentDiscount(subtotalCents, '100.00');
    } else {
      discountCents = calcPercentDiscount(subtotalCents, discountValue || '0');
    }
  } else if (discountType === 'fixed') {
    let fixed = 0n;
    try {
      fixed = toCents(discountValue || '0');
    } catch {
      errors.push('立减金额格式非法');
    }
    if (fixed < 0n) {
      errors.push('立减金额不能为负');
      fixed = 0n;
    }
    if (fixed > subtotalCents) {
      errors.push(
        `立减金额 ${formatMoney(centsToStr(fixed))} 超过未税小计 ${formatMoney(centsToStr(subtotalCents))}，请调整折扣`
      );
      discountCents = subtotalCents;
    } else {
      discountCents = fixed;
    }
  } else {
    discountValue = '';
  }
  if (discountCents > subtotalCents) discountCents = subtotalCents;
  const netCents = subtotalCents - discountCents;
  let taxCents = 0n;
  let taxRate = version.taxRate;
  try {
    toRateScaled(taxRate);
    taxCents = calcTax(netCents, taxRate);
  } catch {
    errors.push('价格表税率非法');
    taxRate = '0.0000';
  }
  const totalCents = netCents + taxCents;
  let totalUpper = '';
  try {
    totalUpper = rmbUpper(totalCents);
  } catch (e) {
    errors.push(e instanceof Error ? e.message : '大写金额计算失败');
  }

  const groupSubtotals: Record<QuoteGroup, string> = {
    material: centsToStr(lines.filter((l) => l.group === 'material').reduce((a, l) => a + toCents(l.subtotal), 0n)),
    labor: centsToStr(lines.filter((l) => l.group === 'labor').reduce((a, l) => a + toCents(l.subtotal), 0n)),
    transport: centsToStr(lines.filter((l) => l.group === 'transport').reduce((a, l) => a + toCents(l.subtotal), 0n)),
  };
  const summary: QuoteSummary = {
    subtotalExcl: centsToStr(subtotalCents),
    discountAmt: centsToStr(discountCents),
    netExcl: centsToStr(netCents),
    taxAmt: centsToStr(taxCents),
    taxRatePct: taxRatePercent(taxRate),
    total: centsToStr(totalCents),
    totalUpper,
    groupSubtotals,
  };

  const baseQuote: Quote = {
    id: uid('q'),
    priceTableId: priceTable.id,
    priceTableVersion: version.version,
    taxRate,
    discountType,
    discountValue,
    lines,
    summary,
    reconcile: {
      status: 'PASS',
      diffs: [],
      bomCount: bom.length,
      materialLineCount: 0,
      laborCount: 0,
      transportCount: 0,
    },
  };
  const reconcile = reconcileQuote(baseQuote, ctx);
  const allDiffs = [...reconcile.diffs];
  for (const e of errors) allDiffs.push({ code: 'INPUT', message: e });
  return {
    ...baseQuote,
    error: errors.length ? errors.join('；') : undefined,
    reconcile: { ...reconcile, status: allDiffs.length ? 'FAIL' : 'PASS', diffs: allDiffs },
  };
}

/** 对账校验（七步 + BOM↔物料行 + 三组汇总 + 大写互逆） */
export function reconcileQuote(quote: Quote, ctx: QuoteContext): ReconcileResult {
  const diffs: ReconcileDiff[] = [];
  const { bom, version, priceTable } = ctx;
  const materialLines = quote.lines.filter((l) => l.group === 'material');
  const laborLines = quote.lines.filter((l) => l.group === 'labor');
  const transportLines = quote.lines.filter((l) => l.group === 'transport');
  const push = (code: string, message: string, rowRef?: string) => diffs.push({ code, message, rowRef });

  // ① BOM ↔ 物料行 一一对应
  const bomKeys = new Set<string>();
  for (const row of bom) {
    const key = `${row.sku}|${row.specText}`;
    bomKeys.add(key);
    const matched = materialLines.filter((l) => l.sku === row.sku && l.specText === row.specText);
    if (matched.length === 0) {
      push('BOM_MISSING_LINE', `清单 ${row.no}「${row.name}」未出现在报价物料行`, row.no);
      continue;
    }
    if (matched.length > 1) {
      push('BOM_DUP_LINE', `清单 ${row.no}「${row.name}」对应多条报价行`, row.no);
    }
    const line = matched[0];
    if (toCents(line.qty) !== toCents(row.qty)) {
      push('QTY_MISMATCH', `「${row.name}」清单数量 ${row.qty} 与报价数量 ${line.qty} 不一致`, row.no);
    }
    const resolved = resolvePriceItem(row.sku, version, priceTable.versions);
    if (resolved.item) {
      const expectPrice = centsToStr(toCents(resolved.item.unitPriceExclTax));
      if (toCents(line.unitPrice) !== toCents(expectPrice)) {
        push(
          'PRICE_MISMATCH',
          `「${row.name}」单价 ${line.unitPrice} 与价格表 V${version.version} 的 ${expectPrice} 不一致`,
          row.no
        );
      }
      if (line.unit !== resolved.item.unit) {
        push('UNIT_MISMATCH', `「${row.name}」单位 ${line.unit} 与价格表单位 ${resolved.item.unit} 不一致`, row.no);
      }
    } else {
      push('SKU_NOT_FOUND', `「${row.name}」SKU ${row.sku} 未匹配价格表`, row.no);
    }
  }
  for (const line of materialLines) {
    if (!bomKeys.has(`${line.sku}|${line.specText}`)) {
      push('EXTRA_MATERIAL_LINE', `报价行「${line.name}」在物料清单中不存在（可能存在未入清单的物料）`, line.sku);
    }
  }
  if (materialLines.length !== bom.length) {
    push('COUNT_MISMATCH', `物料行数 ${materialLines.length} ≠ 清单行数 ${bom.length}`);
  }

  // ② 行小计 = qty × unitPrice（逐行重算）
  for (const line of quote.lines) {
    try {
      const expect = mulQtyPrice(line.qty, line.unitPrice);
      if (toCents(line.subtotal) !== expect) {
        push(
          'LINE_SUBTOTAL',
          `第 ${line.no} 行「${line.name}」小计应为 ${formatMoney(centsToStr(expect))}，当前 ${formatMoney(line.subtotal)}`
        );
      }
    } catch {
      push('LINE_INVALID', `第 ${line.no} 行「${line.name}」数量或单价非法`);
    }
  }

  // ③ 分组汇总一致性
  for (const g of ['material', 'labor', 'transport'] as const) {
    const sum = quote.lines.filter((l) => l.group === g).reduce((a, l) => a + toCents(l.subtotal), 0n);
    const shown = quote.summary.groupSubtotals[g];
    if (centsToStr(sum) !== shown) {
      push('GROUP_SUM', `${CATEGORY_LABEL[g]}组小计 ${shown} ≠ 行合计 ${centsToStr(sum)}`);
    }
  }
  const allSum = quote.lines.reduce((a, l) => a + toCents(l.subtotal), 0n);
  if (centsToStr(allSum) !== quote.summary.subtotalExcl) {
    push('SUBTOTAL_SUM', `未税小计 ${quote.summary.subtotalExcl} ≠ 行小计合计 ${centsToStr(allSum)}`);
  }
  const groupSum =
    toCents(quote.summary.groupSubtotals.material) +
    toCents(quote.summary.groupSubtotals.labor) +
    toCents(quote.summary.groupSubtotals.transport);
  if (centsToStr(groupSum) !== quote.summary.subtotalExcl) {
    push('GROUP_TOTAL', `三组合计 ${centsToStr(groupSum)} ≠ 未税小计 ${quote.summary.subtotalExcl}`);
  }

  // ④ 折扣规则
  const subtotalCents = toCents(quote.summary.subtotalExcl);
  const discountCents = toCents(quote.summary.discountAmt);
  if (quote.discountType === 'none' && discountCents !== 0n) {
    push('DISCOUNT', '无折扣时折扣金额应为 0');
  }
  if (quote.discountType === 'percent') {
    const pct = toCents(quote.discountValue || '0');
    if (pct < 0n || pct > 10000n) {
      push('DISCOUNT_RANGE', '比例折扣超出 0%–100%');
    } else {
      const expect = calcPercentDiscount(subtotalCents, quote.discountValue || '0');
      if (expect !== discountCents)
        push('DISCOUNT_CALC', `折扣金额 ${quote.summary.discountAmt} 与比例折扣重算结果 ${centsToStr(expect)} 不一致`);
    }
  }
  if (quote.discountType === 'fixed') {
    let fixed = 0n;
    try {
      fixed = toCents(quote.discountValue || '0');
    } catch {
      push('DISCOUNT_INVALID', '立减金额格式非法');
    }
    if (fixed > subtotalCents) {
      push('DISCOUNT_EXCEED', '立减金额超过未税小计（应拒绝 422）');
    } else if (fixed !== discountCents) {
      push('DISCOUNT_CALC', `折扣金额 ${quote.summary.discountAmt} 与立减金额 ${centsToStr(fixed)} 不一致`);
    }
  }
  if (discountCents > subtotalCents) push('DISCOUNT_OVER', '折扣金额大于未税小计');

  // ⑤ 折后未税、税额、价税合计
  const netCents = subtotalCents - discountCents;
  if (centsToStr(netCents) !== quote.summary.netExcl) {
    push('NET_CALC', `折后未税 ${quote.summary.netExcl} ≠ 未税小计 − 折扣 = ${centsToStr(netCents)}`);
  }
  let expectTax = 0n;
  try {
    expectTax = calcTax(netCents, quote.taxRate);
  } catch {
    push('TAX_RATE', '税率非法');
  }
  if (centsToStr(expectTax) !== quote.summary.taxAmt) {
    push('TAX_CALC', `税额 ${quote.summary.taxAmt} ≠ 折后未税 × 税率 = ${centsToStr(expectTax)}`);
  }
  const totalCents = netCents + expectTax;
  if (centsToStr(totalCents) !== quote.summary.total) {
    push('TOTAL_CALC', `价税合计 ${quote.summary.total} ≠ 折后未税 + 税额 = ${centsToStr(totalCents)}`);
  }

  // ⑥ 大写与互逆校验
  try {
    const expectUpper = rmbUpper(totalCents);
    if (expectUpper !== quote.summary.totalUpper) {
      push('UPPER_TEXT', `大写金额与合计不匹配：应为「${expectUpper}」`);
    }
    const back = parseRmbUpper(quote.summary.totalUpper);
    if (back === null || back !== totalCents) {
      push('UPPER_REVERSE', `大写金额反向解析失败或与小写不一致：「${quote.summary.totalUpper}」`);
    }
  } catch (e) {
    push('UPPER_ERROR', e instanceof Error ? e.message : '大写金额异常');
  }

  // ⑦ 费用行检查：三组必须覆盖人工/运输行（允许项目无费用行，但需显式）
  const expectedFees = ctx.project.feeRows.filter((f) => f.category === 'labor' || f.category === 'transport');
  if (laborLines.length + transportLines.length !== expectedFees.length) {
    push(
      'FEE_COUNT',
      `人工/运输行数 ${laborLines.length + transportLines.length} ≠ 项目费用行数 ${expectedFees.length}`
    );
  }

  return {
    status: diffs.length ? 'FAIL' : 'PASS',
    diffs,
    bomCount: bom.length,
    materialLineCount: materialLines.length,
    laborCount: laborLines.length,
    transportCount: transportLines.length,
  };
}

export function buildCalcSteps(quote: Quote): CalcStep[] {
  const s = quote.summary;
  const first = quote.lines[0];
  const subtotalCents = toCents(s.subtotalExcl);
  const discountCents = toCents(s.discountAmt);
  const netCents = toCents(s.netExcl);
  const taxCents = toCents(s.taxAmt);
  const totalCents = toCents(s.total);
  let reverseOk = false;
  try {
    reverseOk = parseRmbUpper(s.totalUpper) === totalCents;
  } catch {
    reverseOk = false;
  }
  const discountFormula =
    quote.discountType === 'percent'
      ? `${formatMoney(s.subtotalExcl)} × ${quote.discountValue || '0'}%`
      : quote.discountType === 'fixed'
        ? `立减 ${formatMoney(quote.discountValue || '0')}（≤ 未税小计）`
        : '无折扣';
  return [
    {
      no: '①',
      label: '行小计（逐行）',
      formula: first ? `例：${first.qty} ${first.unit} × ${formatMoney(first.unitPrice)}` : '无明细行',
      result: first ? formatMoney(first.subtotal) : '¥0.00',
      note: '每行 ROUND_HALF_UP 保留 2 位；数量由尺寸推导 / 费用行手工填写',
    },
    {
      no: '②',
      label: '未税小计',
      formula: `物料 ${formatMoney(s.groupSubtotals.material)} + 人工 ${formatMoney(s.groupSubtotals.labor)} + 运输 ${formatMoney(s.groupSubtotals.transport)}`,
      result: formatMoney(s.subtotalExcl),
      note: `行小计合计 ${formatMoney(centsToStr(subtotalCents))}`,
    },
    {
      no: '③',
      label: '折扣',
      formula: discountFormula,
      result: `−${formatMoney(s.discountAmt)}`,
      note: `折后未税 = 未税小计 − 折扣 = ${formatMoney(centsToStr(subtotalCents - discountCents))}`,
    },
    {
      no: '④',
      label: '折后未税',
      formula: `${formatMoney(s.subtotalExcl)} − ${formatMoney(s.discountAmt)}`,
      result: formatMoney(s.netExcl),
      note: '全部以「分」为整数单位运算，避免浮点误差',
    },
    {
      no: '⑤',
      label: '税额',
      formula: `${formatMoney(s.netExcl)} × ${s.taxRatePct}`,
      result: formatMoney(s.taxAmt),
      note: `税率跟随价格表 V${quote.priceTableVersion}（唯一来源）`,
    },
    {
      no: '⑥',
      label: '价税合计',
      formula: `${formatMoney(s.netExcl)} + ${formatMoney(s.taxAmt)}`,
      result: formatMoney(s.total),
      note: `净额 ${formatMoney(centsToStr(netCents))} / 税额 ${formatMoney(centsToStr(taxCents))}`,
    },
    {
      no: '⑦',
      label: '大写互逆校验',
      formula: `${formatMoney(s.total)} → 人民币大写 → 反向解析`,
      result: s.totalUpper || '—',
      note: reverseOk ? '反向解析结果与小写一致 ✓' : '反向解析不一致 ✗',
    },
  ];
}

export interface BudgetSuggestion {
  key: string;
  title: string;
  detail: string;
  saving: string;
  action: 'layout' | 'discount' | 'quote';
  discountValue?: string;
}

export interface BudgetAdvice {
  hasBudget: boolean;
  overBudget: boolean;
  budget: string;
  total: string;
  over: string;
  overPct: string;
  suggestions: BudgetSuggestion[];
}

/** 超预算检测与 3 条可执行调节建议（FR-30） */
export function buildBudgetAdvice(project: Project, quote: Quote, priceTable: PriceTable): BudgetAdvice {
  const budgetRaw = project.brief.budget;
  const budgetCents = budgetRaw ? toCents(budgetRaw) : 0n;
  const totalCents = toCents(quote.summary.total);
  const hasBudget = budgetCents > 0n;
  const overCents = hasBudget && totalCents > budgetCents ? totalCents - budgetCents : 0n;
  const overPct =
    hasBudget && totalCents > 0n ? `${centsToStr(roundHalfUpDiv(overCents * 10000n, totalCents))}%` : '0.00%';
  const suggestions: BudgetSuggestion[] = [];
  if (overCents <= 0n) {
    return {
      hasBudget,
      overBudget: false,
      budget: centsToStr(budgetCents),
      total: quote.summary.total,
      over: '0.00',
      overPct: '0.00%',
      suggestions,
    };
  }
  const version = versionOf(priceTable, quote.priceTableVersion) ?? currentVersionOf(priceTable);
  const items = version?.items ?? [];
  // 建议 1：主舞台降级
  const downgrade: Record<string, string> = {
    'M-STAGE-02': 'M-STAGE-01',
    'M-BACK-03': 'M-BACK-02',
    'M-DESK-02': 'M-DESK-01',
  };
  for (const line of quote.lines) {
    if (line.group !== 'material') continue;
    const altSku = downgrade[line.sku];
    if (!altSku) continue;
    const alt = items.find((i) => i.sku === altSku && i.enabled);
    if (!alt) continue;
    const curP = toCents(line.unitPrice);
    const altP = toCents(alt.unitPriceExclTax);
    if (altP >= curP) continue;
    const saving = mulQtyPrice(line.qty, centsToStr(curP - altP));
    suggestions.push({
      key: 'downgrade',
      title: '同功能材质降级',
      detail: `将「${line.name}」(${line.sku}) 替换为「${alt.name}」(${alt.sku})，单价 ${formatMoney(line.unitPrice)} → ${formatMoney(centsToStr(altP))}，预计节省 ${formatMoney(centsToStr(saving))}（未税）`,
      saving: centsToStr(saving),
      action: 'layout',
    });
    break;
  }
  // 建议 2：比例折扣
  const subtotalCents = toCents(quote.summary.subtotalExcl);
  const disc10 = calcPercentDiscount(subtotalCents, '10.00');
  const netNew = subtotalCents - disc10;
  let taxNew = 0n;
  try {
    taxNew = calcTax(netNew, quote.taxRate);
  } catch {
    taxNew = 0n;
  }
  const saving10 = totalCents - (netNew + taxNew);
  suggestions.push({
    key: 'discount',
    title: '给到 9 折空间',
    detail: `在报价单选择「比例折扣」10%，折后价税合计 ${formatMoney(centsToStr(netNew + taxNew))}，较当前少 ${formatMoney(centsToStr(saving10))}，可覆盖超预算缺口`,
    saving: centsToStr(saving10),
    action: 'discount',
    discountValue: '10.00',
  });
  // 建议 3：压缩非核心物料
  const nonCore = ['M-SIGN-03', 'M-FLOWER-01', 'M-FLOWER-02', 'M-FLOWER-03', 'M-TRUSS-01', 'M-TENT-01', 'M-BOOTH-01'];
  const line3 = [...quote.lines]
    .filter((l) => l.group === 'material' && nonCore.includes(l.sku) && toCents(l.qty) > 0n)
    .sort((a, b) => Number(toCents(b.subtotal) - toCents(a.subtotal)))[0];
  if (line3) {
    const save3 = mulQtyPrice('1.00', line3.unitPrice);
    suggestions.push({
      key: 'trim',
      title: '压缩非核心物料',
      detail: `「${line3.name}」占 ${formatMoney(line3.subtotal)}，减少 1 ${line3.unit} 可省 ${formatMoney(centsToStr(save3))}（未税）；可优先调整端景造型或花艺数量`,
      saving: centsToStr(save3),
      action: 'layout',
    });
  }
  return {
    hasBudget,
    overBudget: true,
    budget: centsToStr(budgetCents),
    total: quote.summary.total,
    over: centsToStr(overCents),
    overPct,
    suggestions,
  };
}

/** 临时以某折扣方案重算总价（用于 UI 预览） */
export function totalWithDiscount(quote: Quote, type: 'percent' | 'fixed', value: string): bigint {
  const subtotalCents = toCents(quote.summary.subtotalExcl);
  let discount = 0n;
  if (type === 'percent') discount = calcPercentDiscount(subtotalCents, value);
  else discount = toCents(value);
  if (discount > subtotalCents) discount = subtotalCents;
  if (discount < 0n) discount = 0n;
  const net = subtotalCents - discount;
  let tax = 0n;
  try {
    tax = calcTax(net, quote.taxRate);
  } catch {
    tax = 0n;
  }
  return net + tax;
}

export type { PriceTableVersion };

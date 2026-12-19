// 报价单 / BOM / 计算说明 XLSX 导出（SheetJS）与自检
import * as XLSX from 'xlsx';
import type { ProposalModel } from './model';
import { mulQtyPrice, toCents } from '../money';
import { buildBom } from '../bom';
import { versionOf } from '../priceSeed';
import { CATEGORY_LABEL, DISCOUNT_LABEL } from '../constants';
import { fmtDateTime } from '../constants';

function aoaSheet(rows: Array<Array<string | number>>, cols: number[]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = cols.map((w) => ({ wch: w }));
  return ws;
}

export function buildQuoteXlsx(model: ProposalModel): Blob {
  const q = model.quote;
  const wb = XLSX.utils.book_new();
  const ver = versionOf(model.priceTable, model.priceTableVersion);
  const bom = buildBom(model.project.points, ver, model.project.bomRemarks);

  // ---- 封面与汇总 ----
  const cover: Array<Array<string | number>> = [
    ['布置快案 EventDraft · 报价单'],
    [`报价单_${model.projectName}_${model.fileDate}_v${model.version}.xlsx`],
    [],
    ['项目信息', '内容'],
    ['项目名称', model.projectName],
    ['项目编号', model.code],
    ['方案版本', `v${model.version}`],
    ['导出时间', fmtDateTime(model.exportedAt)],
    ['客户名称', model.clientName],
    ['活动类型', model.eventLabel],
    ['场地类型', model.venueLabel],
    ['活动日期', model.dateText],
    ['预计人数', model.headcount],
    ['布置风格', model.styleLabel],
    model.clientCopy ? ['报价币种', '人民币（元）'] : ['预算上限（元）', model.budgetText],
    ['创意主题', model.themeTitle],
    [],
    ['报价汇总', '金额（人民币元）'],
    ['未税小计', q.summary.subtotalExcl],
    [`折扣（${model.discountText}）`, q.summary.discountAmt],
    ['折后未税', q.summary.netExcl],
    [`税额（税率 ${model.taxRatePct}）`, q.summary.taxAmt],
    ['价税合计', q.summary.total],
    ['价税合计（大写）', q.summary.totalUpper],
    [],
    ['口径说明', '内容'],
    ['价格表', `${model.priceTable.name}（V${model.priceTableVersion}）`],
    ['税率', `${model.taxRatePct}（跟随价格表版本，不单独修改）`],
    ['对账状态', q.reconcile.status === 'PASS' ? '通过' : `未通过（${q.reconcile.diffs.length} 处差异）`],
    ['效果图标识', '效果图为布置示意，尺寸与材质以现场确认为准。'],
  ];
  XLSX.utils.book_append_sheet(wb, aoaSheet(cover, [26, 82]), '封面与汇总');

  // ---- 报价明细 ----
  const detail: Array<Array<string | number>> = [
    ['序号', '分组', '物料编码', '名称', '规格', '单位', '数量', '未税单价(元)', '小计(元)', '备注'],
  ];
  q.lines.forEach((l) => {
    detail.push([
      l.no,
      CATEGORY_LABEL[l.group] ?? l.group,
      l.sku,
      l.name,
      l.specText,
      l.unit,
      l.qty,
      l.unitPrice,
      l.subtotal,
      l.historicalPrice ? '历史版本单价' : '',
    ]);
  });
  detail.push([]);
  detail.push(['', '', '', '', '', '', '', '未税小计', q.summary.subtotalExcl, '']);
  detail.push(['', '', '', '', '', '', '', `折扣（${model.discountText}）`, q.summary.discountAmt, '']);
  detail.push(['', '', '', '', '', '', '', '折后未税', q.summary.netExcl, '']);
  detail.push(['', '', '', '', '', '', '', `税额（${model.taxRatePct}）`, q.summary.taxAmt, '']);
  detail.push(['', '', '', '', '', '', '', '价税合计', q.summary.total, '']);
  detail.push(['', '', '', '', '', '', '', '价税合计（大写）', q.summary.totalUpper, '']);
  XLSX.utils.book_append_sheet(wb, aoaSheet(detail, [8, 10, 18, 34, 28, 9, 12, 18, 16, 25]), '报价明细');

  // ---- 分组汇总 ----
  const groups: Array<Array<string | number>> = [['分组', '小计(元)']];
  (['material', 'labor', 'transport'] as const).forEach((g) => {
    groups.push([CATEGORY_LABEL[g], q.summary.groupSubtotals[g] ?? '0.00']);
  });
  groups.push(['合计', q.summary.subtotalExcl]);
  groups.push([]);
  groups.push(['折扣类型', DISCOUNT_LABEL[q.discountType] ?? q.discountType]);
  groups.push(['折扣值', q.discountValue || '—']);
  groups.push(['折扣金额', q.summary.discountAmt]);
  groups.push(['折后未税', q.summary.netExcl]);
  groups.push(['税率', model.taxRatePct]);
  groups.push(['税额', q.summary.taxAmt]);
  groups.push(['价税合计', q.summary.total]);
  XLSX.utils.book_append_sheet(wb, aoaSheet(groups, [24, 18]), '分组汇总');

  // ---- BOM 清单 ----
  const bomSheet: Array<Array<string | number>> = [
    ['序号', '物料编码', '名称', '规格', '材质/说明', '单位', '数量', '所属区域', '备注'],
  ];
  bom.forEach((b) =>
    bomSheet.push([b.no, b.sku, b.name, b.specText, b.material, b.unit, b.qty, b.zone, b.remark || '—'])
  );
  XLSX.utils.book_append_sheet(wb, aoaSheet(bomSheet, [8, 18, 34, 28, 46, 9, 12, 24, 26]), '物料清单');

  // ---- 计算说明 ----
  const calc: Array<Array<string | number>> = [['步骤', '项目', '公式', '结果', '说明']];
  model.calcSteps.forEach((s) => calc.push([s.no, s.label, s.formula, s.result, s.note]));
  calc.push([]);
  calc.push([
    '对账',
    '状态',
    q.reconcile.status === 'PASS' ? '通过' : '需核对',
    `物料 ${q.reconcile.materialLineCount} 项 / 人工 ${q.reconcile.laborCount} 项 / 运输 ${q.reconcile.transportCount} 项`,
    '',
  ]);
  q.reconcile.diffs.forEach((d) => calc.push(['差异', d.code, d.rowRef ?? '', d.message, '']));
  XLSX.utils.book_append_sheet(wb, aoaSheet(calc, [8, 18, 44, 30, 44]), '计算说明');

  // ---- 填表说明 ----
  const help: Array<Array<string | number>> = [
    ['报价说明'],
    ['1', '本报价按当前方案的物料数量、人工及运输费用计算。规格按宽×深×高标注，单位为米。'],
    ['2', '数量乘未税单价得出各行小计，汇总并扣除折扣后计算税额。金额四舍五入至分。'],
    ['3', '面积按清单注明的宽×深或宽×高计算，桁架立柱取高，其他杆件取宽，均乘件数。'],
    ['4', '税率与物料单价以封面注明的价格表版本为准。'],
    ['5', '效果图均为示意，尺寸、材质和搭建条件以双方确认为准。'],
  ];
  XLSX.utils.book_append_sheet(wb, aoaSheet(help, [6, 120]), '报价说明');

  const arr = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Blob([arr], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export interface XlsxVerify {
  pass: boolean;
  note: string;
}

/** 回读 XLSX 自检：合计、大写、对账必须与内存模型一致 */
export async function verifyQuoteXlsx(blob: Blob, model: ProposalModel): Promise<XlsxVerify> {
  try {
    const buf = await blob.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sumWs = wb.Sheets['封面与汇总'];
    const detWs = wb.Sheets['报价明细'];
    if (!sumWs || !detWs) return { pass: false, note: '缺少“封面与汇总”或“报价明细”工作表' };
    const sumRows = XLSX.utils.sheet_to_json<Array<string | number>>(sumWs, { header: 1, raw: false });
    const detRows = XLSX.utils.sheet_to_json<Array<string | number>>(detWs, { header: 1, raw: false });
    const pick = (rows: Array<Array<string | number>>, key: string): string => {
      const r = rows.find((row) => String(row[0] ?? '').trim() === key);
      return r ? String(r[1] ?? '').trim() : '';
    };
    const checks: string[] = [];
    const exp = model.quote.summary;
    if (pick(sumRows, '价税合计') !== exp.total) checks.push(`封面价税合计应为 ${exp.total}`);
    if (pick(sumRows, '价税合计（大写）') !== exp.totalUpper) checks.push('封面大写金额不一致');
    if (pick(sumRows, '未税小计') !== exp.subtotalExcl) checks.push('封面未税小计不一致');
    const totalRow = detRows.find((row) => String(row[7] ?? '').trim() === '价税合计');
    if (!totalRow || String(totalRow[8] ?? '').trim() !== exp.total) checks.push('明细价税合计行不一致');
    const upperRow = detRows.find((row) => String(row[7] ?? '').trim() === '价税合计（大写）');
    if (!upperRow || String(upperRow[8] ?? '').trim() !== exp.totalUpper) checks.push('明细大写行不一致');
    // 行小计逐行回算
    const dataLines = detRows
      .slice(1)
      .filter((row) => /^\d+$/.test(String(row[0] ?? '').trim()) && String(row[8] ?? '').trim() !== '');
    if (dataLines.length !== model.quote.lines.length)
      checks.push(`明细行数 ${dataLines.length} ≠ ${model.quote.lines.length}`);
    let subtotal = 0n;
    dataLines.forEach((row, i) => {
      const price = String(row[7]),
        qty = String(row[6]);
      const line = model.quote.lines[i];
      const amount = mulQtyPrice(qty, price);
      if (
        !line ||
        row[2] !== line.sku ||
        qty !== line.qty ||
        price !== line.unitPrice ||
        amount !== toCents(row[8]) ||
        amount !== toCents(line.subtotal)
      ) {
        checks.push(`第 ${i + 1} 项的编码、数量或金额不一致`);
      }
      subtotal += amount;
    });
    if (subtotal !== toCents(exp.subtotalExcl)) checks.push('逐行复算与未税小计不符');
    if (checks.length) return { pass: false, note: `自检未通过：${checks.join('；')}` };
    return {
      pass: true,
      note: `自检通过：明细 ${dataLines.length} 行、合计与大写回读一致，对账 ${model.quote.reconcile.status}`,
    };
  } catch (e) {
    return { pass: false, note: `自检异常：${e instanceof Error ? e.message : String(e)}` };
  }
}

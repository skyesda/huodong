// 导出物共用的数据模型（方案书 / 报价单 / 交付包 / 打印视图统一从这里取数）
import type { PriceTable, Project, RenderRegion } from '../../types';
import {
  DISCOUNT_LABEL,
  RENDER_CAPTION,
  RENDER_PROVIDER_LABEL,
  WATERMARK_META,
  WATERMARK_TEXT,
  eventTypeLabel,
  fmtDateCompact,
  fmtDateTime,
  styleMeta,
} from '../constants';
import { buildCalcSteps, computeQuote } from '../quote';
import { formatMoney, centsToStr, roundHalfUpDiv, toCents } from '../money';
import { themeOf, marketRoute } from '../planDoc';
import { regionLabelOf } from '../presetRender';

export interface ExportRenderItem {
  id: string;
  region: RenderRegion | 'scene';
  regionLabel: string;
  caption: string;
  providerLabel: string;
  promptDigest: string;
  durationMs: number;
  createdAt: string;
  pngDataUrl: string;
}

export interface ExportLayoutImage {
  pngDataUrl: string;
  width: number;
  height: number;
  selfCheck: { pass: boolean; note: string };
}

export interface BudgetState {
  hasBudget: boolean;
  budget: string;
  total: string;
  over: boolean;
  overAmount: string;
  overPct: string;
}

export interface ProposalModel {
  clientCopy?: boolean;
  project: Project;
  priceTable: PriceTable;
  projectName: string;
  code: string;
  version: number;
  exportedAt: string;
  fileDate: string;
  eventLabel: string;
  styleLabel: string;
  styleDesc: string;
  palette: [string, string, string];
  venueLabel: string;
  clientName: string;
  headcount: number;
  dateText: string;
  budgetText: string;
  special: string;
  themeName: string;
  slogan: string;
  themeTitle: string;
  sections: { understanding: string; theme: string; zones: string; points: string; craft: string };
  quote: ReturnType<typeof computeQuote>;
  calcSteps: ReturnType<typeof buildCalcSteps>;
  taxRatePct: string;
  discountText: string;
  priceTableVersion: number;
  budget: BudgetState;
  renders: ExportRenderItem[];
  layoutPng: string;
  watermarkText: string;
  watermarkMeta: string;
  caption: string;
}

export function discountTextOf(type: string, value: string): string {
  if (type === 'percent') return `${DISCOUNT_LABEL.percent} ${value}%`;
  if (type === 'fixed') return `${DISCOUNT_LABEL.fixed} ${formatMoney(value || '0')}`;
  return DISCOUNT_LABEL.none;
}

export function budgetStateOf(project: Project, total: string): BudgetState {
  const b = project.brief.budget;
  const hasBudget = !!b && toCents(b) > 0n;
  if (!hasBudget) {
    return { hasBudget: false, budget: '', total, over: false, overAmount: '0.00', overPct: '0.00' };
  }
  const over = toCents(total) > toCents(b);
  const diff = toCents(total) - toCents(b);
  const overAmount = over ? centsToStr(diff) : '0.00';
  const overPct = over ? centsToStr(roundHalfUpDiv(diff * 10000n, toCents(total))) : '0.00';
  return { hasBudget: true, budget: b, total, over, overAmount, overPct };
}

export function buildProposalModel(
  project: Project,
  priceTable: PriceTable,
  renders: ExportRenderItem[],
  layoutPng: string,
  now = new Date()
): ProposalModel {
  const quote = computeQuote(project, priceTable);
  const theme = themeOf(project.brief.style);
  const sections = {
    ...(project.plan?.sections ?? { understanding: '', theme: '', zones: '', points: '', craft: '' }),
  };
  const route = project.brief.creative?.route;
  const walk = marketRoute(project.points);
  if (walk && route && sections.zones.includes(route)) sections.zones = sections.zones.replace(route, () => walk);
  const sm = styleMeta(project.brief.style);
  const exportedAt = now.toISOString();
  const hasBudget = !!project.brief.budget && toCents(project.brief.budget) > 0n;
  return {
    project,
    priceTable,
    projectName: project.name,
    code: project.code,
    version: project.version,
    exportedAt,
    fileDate: fmtDateCompact(exportedAt),
    eventLabel: eventTypeLabel(project.brief.eventType),
    styleLabel: sm.label,
    styleDesc: sm.desc,
    palette: [
      project.points.find((p) => p.icon === 'backdrop')?.color || sm.palette[0],
      project.points.find((p) => p.icon === 'light')?.color || sm.palette[1],
      sm.palette[2],
    ],
    venueLabel: project.brief.venueType === 'indoor' ? '室内会场' : '户外场地',
    clientName: project.brief.clientName || '—',
    headcount: project.brief.headcount,
    dateText: project.brief.date || '待定',
    budgetText: hasBudget ? formatMoney(project.brief.budget) : '未设上限',
    special: project.brief.special || '无',
    themeName: project.plan?.themeTitle.split(' · ')[0] || theme.name,
    slogan: project.plan?.themeTitle.split(' · ')[1] || theme.slogan,
    themeTitle: project.plan?.themeTitle ?? theme.name,
    sections,
    quote,
    calcSteps: buildCalcSteps(quote),
    taxRatePct: quote.summary.taxRatePct,
    discountText: discountTextOf(quote.discountType, quote.discountValue),
    priceTableVersion: quote.priceTableVersion,
    budget: budgetStateOf(project, quote.summary.total),
    renders,
    layoutPng,
    watermarkText: WATERMARK_TEXT,
    watermarkMeta: WATERMARK_META,
    caption: RENDER_CAPTION,
  };
}

export function providerLabelOf(provider: string): string {
  return RENDER_PROVIDER_LABEL[provider as keyof typeof RENDER_PROVIDER_LABEL] ?? provider;
}

export function renderItemMeta(
  r: {
    id: string;
    region: RenderRegion;
    provider: string;
    promptDigest: string;
    durationMs: number;
    createdAt: string;
    caption?: string;
  },
  pngDataUrl: string
): ExportRenderItem {
  return {
    id: r.id,
    region: r.region,
    regionLabel: regionLabelOf(r.region),
    caption: r.caption || RENDER_CAPTION,
    providerLabel: providerLabelOf(r.provider),
    promptDigest: r.promptDigest,
    durationMs: r.durationMs,
    createdAt: r.createdAt,
    pngDataUrl,
  };
}

export function fileStamp(model: { fileDate: string; version: number }): string {
  return `${model.fileDate}_v${model.version}`;
}

export function exportedAtText(model: ProposalModel): string {
  return fmtDateTime(model.exportedAt);
}

/** 从勘误/对账信息生成纯文本差异列表（导出与界面共用） */
export function reconcileSummaryText(model: ProposalModel): string {
  const rec = model.quote.reconcile;
  if (rec.status === 'PASS')
    return `已核对物料 ${rec.materialLineCount} 项、人工 ${rec.laborCount} 项、运输 ${rec.transportCount} 项，金额与大写互逆一致。`;
  return `对账未通过（${rec.diffs.length} 处差异）：` + rec.diffs.map((d) => `[${d.code}] ${d.message}`).join('；');
}

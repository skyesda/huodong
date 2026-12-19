// 交付包 ZIP 打包与标识/完整性自检
import JSZip from 'jszip';
import type { ExportFileResult, ExportRecord, ExportType, Project, SnapshotItem } from '../../types';
import type { ProposalModel } from './model';
import { exportedAtText, reconcileSummaryText } from './model';
import { WATERMARK_META, WATERMARK_TEXT } from '../constants';
import { RENDER_CAPTION } from '../constants';

export interface ZipPart {
  name: string;
  blob: Blob;
}

export interface DeliveryZipInput {
  model: ProposalModel;
  zipName: string;
  parts: ZipPart[]; // PPTX、XLSX、点位图 PNG、效果图 PNG（含路径）
  files: ExportFileResult[]; // 已自检的导出文件结果（不含 ZIP 自身）
}

export function buildDeliveryZipBlob(input: DeliveryZipInput): Promise<Blob> {
  const { model, zipName, parts, files } = input;
  const zip = new JSZip();
  parts.forEach((p) => zip.file(p.name, p.blob));

  const manifest = {
    product: '布置快案 EventDraft',
    package: zipName,
    project: { name: model.projectName, code: model.code, version: model.version },
    exportedAt: model.exportedAt,
    fileDate: model.fileDate,
    priceTable: {
      id: model.priceTable.id,
      name: model.priceTable.name,
      version: model.priceTableVersion,
      taxRatePct: model.taxRatePct,
    },
    quote: {
      subtotalExcl: model.quote.summary.subtotalExcl,
      discountAmt: model.quote.summary.discountAmt,
      netExcl: model.quote.summary.netExcl,
      taxAmt: model.quote.summary.taxAmt,
      total: model.quote.summary.total,
      totalUpper: model.quote.summary.totalUpper,
      reconcile: model.quote.reconcile.status,
    },
    watermark: {
      text: WATERMARK_TEXT,
      meta: WATERMARK_META,
      caption: RENDER_CAPTION,
      note: '所有效果图均为 AI 生成示意，右下角已烧录标识，PNG tEXt 元数据声明 AIGC=1；本交付包不提供任何去水印或隐藏标识的版本。',
    },
    renders: model.renders.map((r) => ({
      region: r.region,
      regionLabel: r.regionLabel,
      providerLabel: r.providerLabel,
      caption: r.caption,
      promptDigest: r.promptDigest,
      createdAt: r.createdAt,
    })),
    files: files.map((f) => ({
      type: f.type,
      fileName: f.fileName,
      sizeBytes: f.sizeBytes,
      selfCheckPASS: f.selfCheckPASS,
      selfCheckNote: f.selfCheckNote,
    })),
    bomCount: model.quote.reconcile.bomCount,
    pointsCount: model.project.points.length,
    scene: '3D布置示意.html',
    reconcileSummary: reconcileSummaryText(model),
  };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const readme = [
    `交付包：${zipName}`,
    `项目：${model.projectName}（${model.code}）`,
    `方案版本：v${model.version}`,
    `导出时间：${exportedAtText(model)}`,
    `价格表：${model.priceTable.name} V${model.priceTableVersion}（税率 ${model.taxRatePct}）`,
    '',
    '【包内文件】',
    '解压后，用支持 WebGL 2 的浏览器打开 3D布置示意.html，可离线旋转、缩放和切换视角。',
    ...parts.map((p) => `- ${p.name}`),
    '- manifest.json（导出清单与自检结果）',
    '- 交付说明.txt（本文件）',
    '',
    '【AI 生成内容标识】',
    `1. 效果图均为 AI 生成示意，画面右下角烧录标识：“${WATERMARK_TEXT}”。`,
    '2. 效果图 PNG 文件带 AIGC 与水印元数据。三维全景标为 threejs，预置风格示意图标为 preset。',
    `3. 方案书（PPTX）封面、每张效果图页面与结尾页均标注“${WATERMARK_TEXT}”，效果图说明为“${RENDER_CAPTION}”。`,
    '4. 本交付包不提供任何去除水印、隐藏标识或绕过元数据校验的导出方式。',
    '',
    '【报价与对账】',
    `价税合计：¥${model.quote.summary.total}（大写：${model.quote.summary.totalUpper}）`,
    reconcileSummaryText(model),
    '',
    '【提示】本报价为布置执行估算，不含场地租金、审批报备及超时进场费用；最终以双方确认的物料与现场复核尺寸为准。',
  ].join('\r\n');
  zip.file('交付说明.txt', readme);

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export interface ZipVerify {
  pass: boolean;
  note: string;
}

/** 回读 ZIP：检查清单完整性、PPTX/XLSX 存在、效果图带元数据声明、清单内自检全部 PASS */
export async function verifyZipBlob(blob: Blob, expectedEntries: string[]): Promise<ZipVerify> {
  try {
    const zip = await JSZip.loadAsync(blob);
    const names = Object.keys(zip.files);
    const missing: string[] = [];
    for (const n of expectedEntries) if (!names.includes(n)) missing.push(n);
    for (const extra of ['manifest.json', '交付说明.txt']) if (!names.includes(extra)) missing.push(extra);
    if (missing.length) return { pass: false, note: `ZIP 缺少文件：${missing.join('、')}` };
    const manifestText = await zip.file('manifest.json')!.async('string');
    const manifest = JSON.parse(manifestText) as {
      watermark?: { text?: string; meta?: string };
      files?: Array<{ selfCheckPASS?: boolean; fileName?: string }>;
      quote?: { total?: string };
    };
    if (!manifest.watermark || manifest.watermark.text !== WATERMARK_TEXT)
      return { pass: false, note: 'manifest.json 缺少 AI 标识说明' };
    const bad = (manifest.files ?? []).filter((f) => f.selfCheckPASS !== true);
    if (bad.length)
      return { pass: false, note: `manifest 中自检未通过：${bad.map((b) => b.fileName ?? '?').join('、')}` };
    const readme = await zip.file('交付说明.txt')!.async('string');
    if (!readme.includes('AI 生成') || !readme.includes('示意'))
      return { pass: false, note: '交付说明缺少 AI 标识声明' };
    return { pass: true, note: `自检通过：ZIP 共 ${names.length} 个条目，清单与 AI 标识声明完整` };
  } catch (e) {
    return { pass: false, note: `自检异常：${e instanceof Error ? e.message : String(e)}` };
  }
}

/** 从导出结果构造导出历史记录 */
export function makeExportRecord(
  version: number,
  createdAt: string,
  priceTableVersion: number,
  files: ExportFileResult[]
): ExportRecord {
  return {
    id: `exp_${version}_${Date.now().toString(36)}`,
    version,
    createdAt,
    priceTableVersion,
    files: files.map((f) => ({ ...f })),
    allPass: files.length > 0 && files.every((f) => f.selfCheckPASS),
  };
}

/** 生成导出成功后的快照（含版本 +1 之前/之后的项目状态由调用方决定） */
export function makeExportSnapshot(project: Project, label: string): SnapshotItem {
  return {
    id: `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label,
    trigger: 'export',
    at: new Date().toISOString(),
    project: JSON.parse(JSON.stringify({ ...project, snapshots: [] })) as Project,
  };
}

export type ExportTypeLabelMap = Record<ExportType, string>;
export const EXPORT_TYPE_LABEL: ExportTypeLabelMap = {
  pptx: '方案书 PPTX',
  xlsx: '报价单 XLSX',
  png: '点位图 PNG',
  zip: '交付包 ZIP',
  pdf: '方案书 PDF（浏览器打印）',
};

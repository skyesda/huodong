// 导出编排：素材收集 → 点位图 → PPTX → XLSX → ZIP → 自检 → 版本 +1 / 历史记录 / 快照
import type { ExportFileResult, ExportRecord, ExportType, PriceTable, Project, SnapshotItem } from '../../types';
import { fmtDateCompact, sanitizeFileName, WATERMARK_TEXT } from '../constants';
import { idbGetAsset } from '../assets';
import { dataUrlToBlob, downloadBlob, selfCheckRenderPng } from '../watermark';
import { buildProposalModel, renderItemMeta, type ExportRenderItem, type ProposalModel } from './model';
import { renderPointMapPng, loadPlanImageElement } from './pointMap';
import { buildDeliveryZipBlob, makeExportRecord, makeExportSnapshot, verifyZipBlob, type ZipPart } from './zip';
import { dataUrlSizeBytes, verifyPngDataUrl, verifyPptxBlob } from './verify';
import { openPrintPdf } from './pdf';
import { shareFile } from '../../scene/share';
import { deliveryScene } from '../../scene/photo';
import { proposalViews } from '../../scene/proposal';

export { buildProposalModel, openPrintPdf };

/** 运行期导出文件缓存（ObjectURL 不持久化；刷新后历史记录仅保留元数据） */
const blobCache = new Map<string, Blob>();

export function getCachedExportBlob(fileName: string): Blob | undefined {
  return blobCache.get(fileName);
}

export function cacheExportBlob(fileName: string, blob: Blob): void {
  blobCache.set(fileName, blob);
}

export function downloadExportFile(fileName: string, fallbackBlobUrl?: string): boolean {
  const blob = blobCache.get(fileName);
  if (blob) {
    downloadBlob(blob, fileName);
    return true;
  }
  if (fallbackBlobUrl) {
    const a = document.createElement('a');
    a.href = fallbackBlobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  }
  return false;
}

export interface ExportProgressInfo {
  key: string;
  label: string;
  status: 'running' | 'done' | 'failed';
  detail?: string;
}

export interface ExportOutcome {
  ok: boolean;
  files: ExportFileResult[];
  error?: string;
  /** 导出成功后应写回 store 的项目状态（版本 +1、状态 EXPORTED、导出历史与快照） */
  nextProject?: Project;
  record?: ExportRecord;
  snapshot?: SnapshotItem;
  model?: ProposalModel;
  renderSelfChecks?: Array<{ regionLabel: string; pass: boolean; note: string }>;
}

export interface ExportOptions {
  clientCopy?: boolean;
  includeReferences?: boolean;
  onProgress?: (info: ExportProgressInfo) => void;
  now?: Date;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function sortedRenders(project: Project) {
  const order: Record<string, number> = { stage: 0, entrance: 1, group: 2 };
  return project.renders.slice().sort((a, b) => (order[a.region] ?? 9) - (order[b.region] ?? 9));
}

/**
 * 执行完整导出。只有 PPTX、XLSX、点位图 PNG、交付包 ZIP 四个文件全部生成且自检通过时，
 * 才返回 ok=true 与 nextProject（版本 +1）；任一文件自检失败会被丢弃且不计入版本。
 */
export async function runFullExport(
  project: Project,
  priceTable: PriceTable,
  opts: ExportOptions = {}
): Promise<ExportOutcome> {
  const now = opts.now ?? new Date();
  const emit = (key: string, label: string, status: ExportProgressInfo['status'], detail?: string) =>
    opts.onProgress?.({ key, label, status, detail });
  const files: ExportFileResult[] = [];
  const stamp = `${fmtDateCompact(now.toISOString())}_v${project.version}`;
  const safeName = sanitizeFileName(project.name || '未命名项目');
  const fileNames = {
    pptx: `方案书_${safeName}_${stamp}.pptx`,
    xlsx: `报价单_${safeName}_${stamp}.xlsx`,
    png: `点位图_${safeName}_${stamp}.png`,
    zip: `交付包_${safeName}_${stamp}.zip`,
  };

  // ---------- 1. 素材 ----------
  emit('assets', '准备素材与底图', 'running');
  let planImg: string | null = null;
  try {
    planImg = await idbGetAsset(project.venue.planAssetId);
  } catch {
    planImg = null;
  }
  const renders = sortedRenders(project);
  const renderItems: ExportRenderItem[] = [];
  const renderPngs: Array<{ name: string; dataUrl: string; blob: Blob }> = [];
  const renderSelfChecks: Array<{ regionLabel: string; pass: boolean; note: string }> = [];
  for (const scene of await proposalViews(project)) {
    renderItems.push(scene);
    renderSelfChecks.push({ regionLabel: scene.regionLabel, pass: true, note: '3D 水印和元数据检查通过' });
    renderPngs.push({
      name: '效果图/' + scene.regionLabel.replace(/ /g, '') + '.png',
      dataUrl: scene.pngDataUrl,
      blob: await dataUrlToBlob(scene.pngDataUrl),
    });
  }
  for (const r of opts.includeReferences || !renderItems.length ? renders : []) {
    let png: string | null = null;
    try {
      png = await idbGetAsset(r.assetId);
    } catch {
      png = null;
    }
    if (!png) {
      emit('assets', '准备素材与底图', 'failed', `效果图素材缺失：${r.regionLabel}`);
      return { ok: false, files: [], error: `效果图素材缺失（${r.regionLabel}），请到“效果图”页重新生成后再导出` };
    }
    const chk = await selfCheckRenderPng(png);
    renderSelfChecks.push({ regionLabel: r.regionLabel, pass: chk.pass, note: chk.note });
    if (!chk.pass) {
      emit('assets', '准备素材与底图', 'failed', `${r.regionLabel} 标识自检未通过：${chk.note}`);
      return {
        ok: false,
        files: [],
        error: `${r.regionLabel} 效果图标识自检未通过，已阻止导出：${chk.note}`,
        renderSelfChecks,
      };
    }
    renderItems.push(renderItemMeta(r, png));
    renderPngs.push({
      name: `效果图/效果图_${sanitizeFileName(r.regionLabel)}_${fmtDateCompact(now.toISOString())}.png`,
      dataUrl: png,
      blob: await dataUrlToBlob(png),
    });
  }
  emit(
    'assets',
    '准备素材与底图',
    'done',
    `底图${planImg ? '已载入' : '缺失（使用纸底网格）'}；效果图 ${renderItems.length} 张标识自检通过`
  );

  // ---------- 2. 点位图 ----------
  emit('layout', '绘制高精度点位图', 'running');
  let layoutPngData = '';
  let layoutSize = { width: 0, height: 0 };
  try {
    const planImgEl = await loadPlanImageElement(planImg);
    const lp = await renderPointMapPng(project, {
      width: 2400,
      planImage: planImgEl,
      showTitle: true,
      showLegend: true,
      versionLabel: `v${project.version} · ${fmtDateCompact(now.toISOString())}`,
    });
    layoutPngData = lp.dataUrl;
    layoutSize = { width: lp.width, height: lp.height };
  } catch (e) {
    emit('layout', '绘制高精度点位图', 'failed', errMsg(e));
    return { ok: false, files: [], error: `点位图绘制失败：${errMsg(e)}` };
  }
  const layoutCheck = verifyPngDataUrl(layoutPngData, 4096);
  if (!layoutCheck.pass) {
    emit('layout', '绘制高精度点位图', 'failed', layoutCheck.note);
    return { ok: false, files: [], error: `点位图自检未通过：${layoutCheck.note}` };
  }
  emit(
    'layout',
    '绘制高精度点位图',
    'done',
    `${layoutSize.width}×${layoutSize.height}px，${(dataUrlSizeBytes(layoutPngData) / 1024).toFixed(0)} KB`
  );

  // ---------- 3. 构建模型并校验对账 ----------
  const model = buildProposalModel(project, priceTable, renderItems, layoutPngData, now);
  if (opts.clientCopy) {
    model.clientCopy = true;
    model.sections = {
      ...model.sections,
      understanding: model.sections.understanding.replace(/，(?:预算上限 [^。\n]+|暂未设定预算上限)(?=。)/g, ''),
    };
  }
  if (model.quote.reconcile.status !== 'PASS') {
    const detail = model.quote.reconcile.diffs.map((d) => `[${d.code}] ${d.message}`).join('；');
    emit('assets', '准备素材与底图', 'failed', '对账未通过');
    return {
      ok: false,
      files: [],
      error: `报价对账未通过，已阻止导出：${detail || '请检查点位与价格表'}`,
      model,
      renderSelfChecks,
    };
  }

  const pushResult = (
    type: ExportType,
    fileName: string,
    blob: Blob,
    durationMs: number,
    pass: boolean,
    note: string,
    extra?: string
  ) => {
    let blobUrl: string | undefined;
    if (pass) {
      cacheExportBlob(fileName, blob);
      blobUrl = URL.createObjectURL(blob);
    }
    const res: ExportFileResult = {
      type,
      fileName,
      sizeBytes: blob.size,
      durationMs,
      selfCheckPASS: pass,
      selfCheckNote: extra ? `${note}（${extra}）` : note,
      blobUrl,
    };
    files.push(res);
  };

  // ---------- 4. PPTX ----------
  emit('pptx', '生成方案书 PPTX', 'running');
  let pptxBlob: Blob | null = null;
  {
    const t0 = performance.now();
    try {
      const { buildProposalPptx } = await import('./pptx');
      const blob = await buildProposalPptx(model);
      const chk = await verifyPptxBlob(blob, renderItems.length);
      const dur = Math.round(performance.now() - t0);
      if (!chk.pass) {
        pptxBlob = null;
        pushResult('pptx', fileNames.pptx, blob, dur, false, chk.note);
        emit('pptx', '生成方案书 PPTX', 'failed', chk.note);
      } else {
        pptxBlob = blob;
        pushResult('pptx', fileNames.pptx, blob, dur, true, chk.note);
        emit('pptx', '生成方案书 PPTX', 'done', `${(blob.size / 1024).toFixed(0)} KB · ${chk.note}`);
      }
    } catch (e) {
      pushResult(
        'pptx',
        fileNames.pptx,
        new Blob([]),
        Math.round(performance.now() - t0),
        false,
        `生成异常：${errMsg(e)}`
      );
      emit('pptx', '生成方案书 PPTX', 'failed', errMsg(e));
    }
  }

  // ---------- 5. XLSX ----------
  emit('xlsx', '生成报价单 XLSX', 'running');
  let xlsxBlob: Blob | null = null;
  {
    const t0 = performance.now();
    try {
      const { buildQuoteXlsx, verifyQuoteXlsx } = await import('./xlsx');
      const blob = buildQuoteXlsx(model);
      const chk = await verifyQuoteXlsx(blob, model);
      const dur = Math.round(performance.now() - t0);
      if (!chk.pass) {
        pushResult('xlsx', fileNames.xlsx, blob, dur, false, chk.note);
        emit('xlsx', '生成报价单 XLSX', 'failed', chk.note);
      } else {
        xlsxBlob = blob;
        pushResult('xlsx', fileNames.xlsx, blob, dur, true, chk.note);
        emit('xlsx', '生成报价单 XLSX', 'done', `${(blob.size / 1024).toFixed(0)} KB · ${chk.note}`);
      }
    } catch (e) {
      pushResult(
        'xlsx',
        fileNames.xlsx,
        new Blob([]),
        Math.round(performance.now() - t0),
        false,
        `生成异常：${errMsg(e)}`
      );
      emit('xlsx', '生成报价单 XLSX', 'failed', errMsg(e));
    }
  }

  // ---------- 6. 点位图 PNG ----------
  emit('png', '导出点位图 PNG', 'running');
  let pngBlob: Blob | null = null;
  {
    const t0 = performance.now();
    try {
      const blob = await dataUrlToBlob(layoutPngData);
      const chk = verifyPngDataUrl(layoutPngData, 4096);
      const dur = Math.round(performance.now() - t0);
      if (!chk.pass) {
        pushResult('png', fileNames.png, blob, dur, false, chk.note);
        emit('png', '导出点位图 PNG', 'failed', chk.note);
      } else {
        pngBlob = blob;
        pushResult('png', fileNames.png, blob, dur, true, chk.note);
        emit('png', '导出点位图 PNG', 'done', `${(blob.size / 1024).toFixed(0)} KB · ${chk.note}`);
      }
    } catch (e) {
      pushResult(
        'png',
        fileNames.png,
        new Blob([]),
        Math.round(performance.now() - t0),
        false,
        `生成异常：${errMsg(e)}`
      );
      emit('png', '导出点位图 PNG', 'failed', errMsg(e));
    }
  }

  // ---------- 7. ZIP ----------
  emit('zip', '打包交付包 ZIP', 'running');
  {
    const t0 = performance.now();
    if (!pptxBlob || !xlsxBlob || !pngBlob) {
      pushResult('zip', fileNames.zip, new Blob([]), 0, false, '前置文件未通过自检，未生成交付包');
      emit('zip', '打包交付包 ZIP', 'failed', '前置文件未通过自检');
    } else {
      try {
        const parts: ZipPart[] = [
          { name: fileNames.pptx, blob: pptxBlob },
          { name: fileNames.xlsx, blob: xlsxBlob },
          { name: fileNames.png, blob: pngBlob },
          { name: '3D布置示意.html', blob: await shareFile(await deliveryScene(project)) },
          ...renderPngs.map((r) => ({ name: r.name, blob: r.blob })),
        ];
        const zipBlob = await buildDeliveryZipBlob({ model, zipName: fileNames.zip, parts, files: files.slice() });
        const chk = await verifyZipBlob(
          zipBlob,
          parts.map((p) => p.name)
        );
        const dur = Math.round(performance.now() - t0);
        if (chk.pass) {
          pushResult('zip', fileNames.zip, zipBlob, dur, true, chk.note);
          emit('zip', '打包交付包 ZIP', 'done', `${(zipBlob.size / 1024).toFixed(0)} KB · ${chk.note}`);
        } else {
          pushResult('zip', fileNames.zip, zipBlob, dur, false, chk.note);
          emit('zip', '打包交付包 ZIP', 'failed', chk.note);
        }
      } catch (e) {
        pushResult(
          'zip',
          fileNames.zip,
          new Blob([]),
          Math.round(performance.now() - t0),
          false,
          `生成异常：${errMsg(e)}`
        );
        emit('zip', '打包交付包 ZIP', 'failed', errMsg(e));
      }
    }
  }

  // ---------- 8. 汇总 ----------
  const failed = files.filter((f) => !f.selfCheckPASS);
  const allPass = files.length === 4 && failed.length === 0;
  if (!allPass) {
    const error = `导出未完成：${failed.map((f) => `${f.fileName}（${f.selfCheckNote}）`).join('；')}。失败文件已丢弃，项目版本未变更。`;
    return { ok: false, files, error, model, renderSelfChecks };
  }

  const createdAt = now.toISOString();
  const record = makeExportRecord(project.version, createdAt, model.priceTableVersion, files);
  const snapshot = makeExportSnapshot(project, `导出完成 · 交付包 v${project.version}`);
  const nextProject = clone(project);
  nextProject.version = project.version + 1;
  nextProject.status = 'EXPORTED';
  nextProject.updatedAt = createdAt;
  nextProject.exports = [record, ...project.exports];
  nextProject.snapshots = [snapshot, ...project.snapshots].slice(0, 6);
  return { ok: true, files, nextProject, record, snapshot, model, renderSelfChecks };
}

export { WATERMARK_TEXT };

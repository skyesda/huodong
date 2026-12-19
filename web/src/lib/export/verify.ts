// 导出物自检：PPTX 标识复核、PNG 结构复核
import JSZip from 'jszip';
import { WATERMARK_TEXT } from '../constants';

export interface CheckResult {
  pass: boolean;
  note: string;
}

/** 复核 PPTX：文件可解包、页数合理、封面/效果图/结尾页均带“示意 · AI 生成效果图”标识 */
export async function verifyPptxBlob(blob: Blob, renderCount: number): Promise<CheckResult> {
  try {
    const zip = await JSZip.loadAsync(blob);
    const names = Object.keys(zip.files);
    if (!names.includes('ppt/presentation.xml') || !names.includes('[Content_Types].xml')) {
      return { pass: false, note: 'PPTX 结构不完整：缺少 presentation.xml 或 [Content_Types].xml' };
    }
    const slideNames = names
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => {
        const na = Number(a.replace(/\D/g, ''));
        const nb = Number(b.replace(/\D/g, ''));
        return na - nb;
      });
    if (slideNames.length < 8) return { pass: false, note: `PPTX 页数异常：仅 ${slideNames.length} 页` };
    let hit = 0;
    let firstHas = false;
    let captionCount = 0;
    for (const n of slideNames) {
      const xml = await zip.file(n)!.async('string');
      const hasMark = xml.includes('示意') && xml.includes('AI 生成');
      if (hasMark) hit += 1;
      if (n.endsWith('slide1.xml')) firstHas = xml.includes(WATERMARK_TEXT);
      if (xml.includes('效果示意图（AI 生成），非实景')) captionCount += 1;
    }
    const need = 2 + renderCount;
    if (!firstHas) return { pass: false, note: '封面缺少“示意 · AI 生成效果图”标识或标题字段异常' };
    if (hit < need) return { pass: false, note: `带 AI 标识的页面不足：${hit} 页（至少需要 ${need} 页）` };
    if (captionCount < renderCount)
      return { pass: false, note: `效果图说明页不足：${captionCount} 页（需要 ${renderCount} 页）` };
    return {
      pass: true,
      note: `自检通过：共 ${slideNames.length} 页，带“示意 · AI 生成效果图”标识 ${hit} 页，含效果图说明 ${captionCount} 页`,
    };
  } catch (e) {
    return { pass: false, note: `PPTX 自检异常：${e instanceof Error ? e.message : String(e)}` };
  }
}

/** 校验 PNG dataURL 头与最小体积 */
export function verifyPngDataUrl(dataUrl: string, minBytes = 2048): CheckResult {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { pass: false, note: '不是合法的 PNG dataURL' };
  const b64 = m[1];
  const bytes = Math.floor((b64.length * 3) / 4);
  if (bytes < minBytes) return { pass: false, note: `PNG 体积异常（${bytes} 字节）` };
  if (!dataUrl.includes('iVBORw0KGgo')) return { pass: false, note: 'PNG 文件头签名缺失' };
  return { pass: true, note: `PNG 结构完整（约 ${(bytes / 1024).toFixed(1)} KB）` };
}

export function dataUrlSizeBytes(dataUrl: string): number {
  const m = /^data:[^;]+;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return new Blob([dataUrl]).size;
  return Math.floor((m[1].length * 3) / 4);
}

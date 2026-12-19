// 新建向导：图片素材读取与示例底图生成
import type { AssetMeta, FeeRow } from '../../types';
import { nowISO, uid } from '../../lib/constants';
import type { LayoutTemplate } from '../../lib/layoutTemplates';
import { buildDemoPlanSvg } from '../../lib/presetRender';
import { rasterizeSvgToPng } from '../../lib/watermark';
import { idbPutAsset } from '../../lib/assets';
import { primeAsset } from '../../hooks/useAsset';

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('文件读取失败'));
    fr.readAsDataURL(file);
  });
}

export function loadImageSize(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 1600, h: img.naturalHeight || 900 });
    img.onerror = () => reject(new Error('图片无法解码，请换一张 PNG / JPG 图片'));
    img.src = dataUrl;
  });
}

function approxBytes(dataUrl: string): number {
  return Math.round((dataUrl.length * 3) / 4);
}

export async function createAssetFromFile(file: File, kind: 'plan' | 'photo'): Promise<AssetMeta> {
  if (!file.type.startsWith('image/')) throw new Error('仅支持 PNG / JPG / WebP 等图片文件');
  const dataUrl = await readFileAsDataUrl(file);
  const { w, h } = await loadImageSize(dataUrl);
  const id = uid(kind === 'plan' ? 'asset_plan' : 'asset_photo');
  await idbPutAsset(id, dataUrl);
  primeAsset(id, dataUrl);
  return {
    id,
    kind,
    name: file.name,
    mime: file.type || 'image/png',
    size: file.size || approxBytes(dataUrl),
    width: w,
    height: h,
    sourceType: kind === 'plan' ? 'self_drawn' : 'self_shot',
    sourceNote: kind === 'plan' ? '用户上传的场地平面图' : '',
    createdAt: nowISO(),
  };
}

export async function createAutoPlan(tpl: LayoutTemplate): Promise<AssetMeta> {
  const svg = buildDemoPlanSvg(tpl);
  const W = 1600;
  const H = Math.round((W * tpl.refH) / tpl.refW);
  const dataUrl = await rasterizeSvgToPng(svg, W, H);
  const id = uid('asset_plan');
  await idbPutAsset(id, dataUrl);
  primeAsset(id, dataUrl);
  return {
    id,
    kind: 'plan',
    name: `示例底图_${tpl.key}.png`,
    mime: 'image/png',
    size: approxBytes(dataUrl),
    width: W,
    height: H,
    sourceType: 'sample',
    sourceNote: `系统按模板「${tpl.label}」自绘的示例底图（${tpl.refW}×${tpl.refH} m）`,
    createdAt: nowISO(),
  };
}

export function defaultFeeRows(): FeeRow[] {
  return [
    {
      id: uid('fee'),
      category: 'labor',
      name: '现场搭建人工',
      spec: '布场与撤场人工（含现场执行）',
      unit: '项',
      qty: '1',
      unitPrice: '1800.00',
      remark: '含搭建、看场与撤场',
    },
    {
      id: uid('fee'),
      category: 'transport',
      name: '物料运输',
      spec: '市区往返厢式货车',
      unit: '项',
      qty: '1',
      unitPrice: '600.00',
      remark: '含装卸与往返运输',
    },
  ];
}

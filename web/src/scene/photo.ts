import type { Project } from '../types';
import { idbGetAsset } from '../lib/assets';
import { sceneData, type SceneData } from './layout';

// 原图只留在素材库。用于分享时重编码为无原始文件名、EXIF 和 GPS 的有限尺寸像素图。
export async function photoData(project: Project, local = false): Promise<SceneData['photo']> {
  const match = project.venue.photoFit;
  if (!match || (!local && !match.share)) return;
  const source = await idbGetAsset(match.assetId);
  if (!source) throw Error('找不到现场照片，请在场地还原中重新上传或取消配准。');
  const img = new Image();
  img.src = source;
  await img.decode();
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 2560 / Math.max(img.naturalWidth, img.naturalHeight));
  canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const { plan, image, fov, vertical } = match;
  return { fit: { plan, image, fov, vertical }, url: canvas.toDataURL('image/jpeg', 0.94) };
}
export async function deliveryScene(project: Project) {
  const data = sceneData(project);
  const keys = Array.from(new Set(project.points.flatMap((p) => (p.modelId ? [p.modelId] : []))));
  if (keys.length) {
    const { readOne } = await import('../lib/businessDb');
    const models: Record<string, string> = {};
    for (const key of keys) {
      const entry = await readOne<{ bytes: string }>('assets', key);
      if (!entry) throw Error('模型文件缺失，请先恢复素材再交付。');
      models[key] = entry.bytes;
    }
    data.models = models;
  }
  const photo = await photoData(project);
  if (photo) data.photo = photo;
  return data;
}

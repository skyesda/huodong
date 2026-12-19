import type { ExportRenderItem } from '../lib/export/model';
import type { Project } from '../types';
import { RENDER_CAPTION } from '../lib/constants';
import { selfCheckRenderPng, stampAigcMeta } from '../lib/watermark';
import { sceneData } from './layout';
import { deliveryScene } from './photo';
import type { View } from './engine';

// 导出时从当前点位重新构图，避免已修改过的方案引用过期截图。
export async function proposalViews(project: Project, review = false): Promise<ExportRenderItem[]> {
  if (!project.points.length) return [];
  const data = review ? sceneData(project) : await deliveryScene(project);
  const start = performance.now();
  const canvas = document.createElement('canvas');
  canvas.width = review ? 1024 : 1600;
  canvas.height = review ? 576 : 900;
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!context) {
    if (data.photo) throw new Error('当前设备未启用 WebGL 2，无法交付照片合成效果。');
    return [];
  }
  const { Engine } = await import('./engine');
  const scene = new Engine(canvas, data);
  try {
    const result: ExportRenderItem[] = [];
    const list: [View, string][] = [
      ['全景', '3D 布置全景示意'],
      ['观众席', '3D 观众视角示意'],
    ];
    if (data.points.filter((p) => p.materialSku === 'M-BOOTH-01').length >= 3) list.push(['逛展', '3D 逛展视角示意']);
    if (data.photo) list.push(['实景', '3D 现场照片合成示意']);
    scene.preview = true;
    await scene.ready();
    for (const [view, regionLabel] of list) {
      scene.look(view);
      const pngDataUrl = stampAigcMeta(scene.screenshot(review ? 1024 : 1600), 'threejs');
      const check = await selfCheckRenderPng(pngDataUrl);
      if (!check.pass) throw new Error(regionLabel + '标识检查未通过，' + check.note);
      result.push({
        id: 'scene' + result.length,
        region: 'scene',
        regionLabel,
        caption: RENDER_CAPTION,
        providerLabel: '本地 3D 渲染',
        promptDigest: '按已标定场地与 ' + project.points.length + ' 个点位生成',
        createdAt: new Date().toISOString(),
        durationMs: Math.round(performance.now() - start),
        pngDataUrl,
      });
    }
    return result;
  } finally {
    scene.dispose();
    context.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

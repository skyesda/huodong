import { Engine, sceneViews, customerView } from './engine';
import type { SceneData } from './layout';

const data: SceneData = JSON.parse(document.querySelector('#scene')!.textContent!);
document.querySelector('h1')!.textContent = data.title;
document.body.classList.toggle('night', data.night);
try {
  const engine = new Engine(document.querySelector('canvas')!, data);
  engine.preview = true;
  engine.ready().catch(() => {
    document.querySelector('p')!.textContent = '部分素材未能载入，请联系设计方重新导出。';
  });
  engine.look(customerView(data));
  if (data.photo) {
    document.querySelector('p')!.textContent = '照片合成示意 · 固定机位';
  }
  for (const view of sceneViews(data)) {
    const button = document.createElement('button');
    button.textContent = view;
    button.onclick = () => {
      engine.look(view);
      document.querySelector('p')!.textContent =
        view === '实景' ? '照片合成示意 · 固定机位' : '拖动环视　滚轮缩放　右键平移';
    };
    document.querySelector('nav')!.append(button);
  }
} catch {
  document.querySelector('p')!.textContent = '请使用支持 WebGL 2 的浏览器并开启硬件加速，重新打开此文件。';
}

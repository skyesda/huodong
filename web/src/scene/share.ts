import type { SceneData } from './layout';

export async function shareFile(data: SceneData) {
  const { default: source } = await import('virtual:scene-viewer');
  const safe = JSON.stringify(data).replace(/</g, '\\u003c');
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>3D 布置示意 · EventDraft</title><link rel="icon" href="data:,">
<style>
body{margin:0;color:#18304d;font:14px "Microsoft YaHei",sans-serif;background:linear-gradient(#f3f6fa,#c9d7e4)}
body.night{color:white;background:linear-gradient(#10182b,#293b57)}
canvas{display:block;width:100vw;height:100dvh;touch-action:none}
header,footer{position:fixed;left:4%;right:4%;display:flex;align-items:center;gap:14px;flex-wrap:wrap;pointer-events:none}
header{top:4%}footer{bottom:4%;justify-content:space-between}
h1,p{background:#101a29b8;color:white;padding:7px 14px;border-radius:8px}
h1{font-size:clamp(16px,2vw,26px);margin:0}b{background:#e0642a;color:white;padding:7px 12px;border-radius:6px}
nav{pointer-events:auto}button{border:none;padding:10px 15px;margin:2px;border-radius:6px;color:#203b5c;background:white;cursor:pointer}
button:hover{background:#1f4e8c;color:white}p{margin:0}
</style><body><canvas></canvas><header><h1></h1><b>3D 布置示意 · 非实景</b></header>
<footer><nav></nav><p>拖动环视　滚轮缩放　右键平移</p></footer>
<script id="scene" type="application/json">${safe}</script><script>${source.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}

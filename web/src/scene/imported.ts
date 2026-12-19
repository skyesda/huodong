import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PointItem } from '../types';
import { footprint, unitOffset } from '../lib/footprint';
import { readOne } from '../lib/businessDb';
import { disposeTree } from './models';

export type Asset = {
  id: string;
  name: string;
  spec: PointItem['spec'];
  sku: string;
  thumbnail: string;
  bytes: string;
  triangles: number;
};
export async function sourceBytes(id: string) {
  const saved = await readOne<Asset>('assets', id);
  if (!saved) throw Error('模型文件缺失，请重新导入。');
  return saved.bytes;
}
export function checkGlb(buf: ArrayBuffer) {
  if (buf.byteLength < 32 || buf.byteLength > 8 * 1024 * 1024) throw Error('仅支持 8 MB 以内的 GLB 文件。');
  const v = new DataView(buf),
    u = (n: number) => v.getUint32(n, true);
  if (
    u(0) !== 0x46546c67 ||
    u(4) !== 2 ||
    u(8) !== buf.byteLength ||
    u(16) !== 0x4e4f534a ||
    u(12) > buf.byteLength - 28
  )
    throw Error('请导出 glTF 2.0 二进制 GLB 文件。');
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, u(12))));
  if (
    doc.buffers?.length !== 1 ||
    doc.buffers[0].uri !== undefined ||
    doc.buffers[0].byteLength > buf.byteLength ||
    doc.images?.some(
      (i: any) =>
        i.uri !== undefined || !Number.isInteger(i.bufferView) || !['image/jpeg', 'image/png'].includes(i.mimeType)
    )
  )
    throw Error('模型必须自包含，贴图请嵌入 PNG 或 JPEG，不能引用外部文件。');
  const supported = [
    'KHR_materials_unlit',
    'KHR_texture_transform',
    'KHR_materials_emissive_strength',
    'KHR_mesh_quantization',
  ];
  if (
    doc.animations?.length ||
    doc.skins?.length ||
    doc.extensionsUsed?.some((n: string) => !supported.includes(n)) ||
    doc.meshes?.some((m: any) => m.primitives.some((p: any) => p.targets || (p.mode != null && p.mode !== 4))) ||
    JSON.stringify(doc).includes('"EXT_mesh_gpu_instancing"')
  )
    throw Error('请导出普通静态三角网格，关闭动画、压缩、灯光和实例扩展。');
  if (
    !doc.nodes?.length ||
    doc.nodes.length > 300 ||
    !doc.meshes?.length ||
    doc.meshes.length > 80 ||
    doc.images?.length > 8 ||
    doc.accessors?.some((a: any) => !Number.isSafeInteger(a.count) || a.count < 1 || a.count > 300000 || a.sparse)
  )
    throw Error('模型结构过大，请先合并网格并精简贴图。');
  const visited = new Set<number>();
  let triangles = 0,
    parts = 0;
  const walk = (id: number, depth: number) => {
    if (visited.has(id) || depth > 40 || !doc.nodes[id]) throw Error('场景层级重复或过深。');
    visited.add(id);
    const node = doc.nodes[id];
    if (node.mesh != null)
      for (const p of doc.meshes[node.mesh].primitives) {
        parts++;
        triangles += doc.accessors[p.indices ?? p.attributes.POSITION].count / 3;
      }
    for (const child of node.children || []) walk(child, depth + 1);
  };
  for (const i of doc.scenes[doc.scene ?? 0].nodes) walk(i, 0);
  if (!triangles || triangles > 60000 || parts > 100 || !Number.isInteger(triangles))
    throw Error('请精简至 6 万三角面、100 个材质分组内。');
  return triangles;
}
export async function inspectFile(file: File) {
  if (!/\.glb$/i.test(file.name) || file.size > 8388608) throw Error('请选择 8 MB 以内的 .glb 文件。');
  const buf = await file.arrayBuffer();
  const triangles = checkGlb(buf);
  const root = await parse(buf);
  try {
    const s = bounds(root).getSize(new T.Vector3());
    const bytes = await new Promise<string>((ok, fail) => {
      const reader = new FileReader();
      reader.onload = () => ok(String(reader.result).split(',')[1]);
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(file);
    });
    const renderer = new T.WebGLRenderer({ antialias: true });
    let thumbnail = '';
    try {
      renderer.setSize(440, 290);
      const scene = new T.Scene();
      scene.background = new T.Color('#dfe5ec');
      const mid = bounds(root).getCenter(new T.Vector3()),
        dist = s.length() * 1.68;
      const camera = new T.PerspectiveCamera(38, 440 / 290, dist / 100, dist * 10);
      camera.position.copy(mid).add(new T.Vector3(0.53, 0.42, 0.82).normalize().multiplyScalar(dist));
      camera.lookAt(mid);
      const sun = new T.DirectionalLight(0xfff4de, 2.2);
      sun.position.set(2, 5, 3);
      scene.add(root, sun, new T.HemisphereLight(0xffffff, 0xb9c5e2, 2));
      renderer.render(scene, camera);
      thumbnail = renderer.domElement.toDataURL('image/jpeg', 0.84);
    } finally {
      renderer.dispose();
      renderer.forceContextLoss();
    }
    const size = (n: number) => Math.min(50, Math.max(0.05, +n.toFixed(3)));
    return { bytes, triangles, thumbnail, spec: { w: size(s.x), h: size(s.y), d: size(s.z) } };
  } finally {
    disposeTree(root);
  }
}
function bounds(root: T.Object3D) {
  const box = new T.Box3().setFromObject(root, true);
  if (
    box
      .getSize(new T.Vector3())
      .toArray()
      .some((n) => !Number.isFinite(n) || n <= 0.00001)
  )
    throw Error('模型没有有效的三维尺寸。');
  return box;
}
async function parse(buf: ArrayBuffer) {
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:')) throw Error('禁止外部资源');
    return url;
  });
  return (await new GLTFLoader(manager).parseAsync(buf, '')).scene;
}
export async function fillImported(group: T.Group, p: PointItem, embedded?: string) {
  const raw = embedded ?? (await sourceBytes(p.modelId!));
  const buf = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)).buffer;
  const triangles = checkGlb(buf);
  const layout = footprint(p);
  if (triangles * layout.n > 500000) throw Error('模型阵列过大，请减少数量或简化网格。');
  const root = await parse(buf);
  const box = bounds(root),
    center = box.getCenter(new T.Vector3()),
    s = box.getSize(new T.Vector3());
  const fit = new T.Matrix4()
    .makeScale(p.spec.w / s.x, p.spec.h / s.y, p.spec.d / s.z)
    .multiply(new T.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
  root.traverse((child) => {
    if (!(child instanceof T.Mesh)) return;
    const mat = child.material;
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      if (p.color) m.color?.set(p.color);
      if (p.finish) {
        m.metalness = p.finish === '金属' ? 0.82 : 0.01;
        m.roughness = p.finish === '亮漆' ? 0.18 : p.finish === '金属' ? 0.32 : 0.81;
      }
      m.userData = {};
    }
    const part = new T.InstancedMesh(child.geometry, mat, layout.n);
    part.castShadow = part.receiveShadow = true;
    const matrix = fit.clone().multiply(child.matrixWorld);
    for (let i = 0; i < layout.n; i++) {
      const { x, z } = unitOffset(layout, i);
      part.setMatrixAt(i, new T.Matrix4().makeTranslation(x, 0, z).multiply(matrix));
    }
    group.add(part);
  });
  if (!group.children.length) throw Error('未找到可渲染网格。');
}

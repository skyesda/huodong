import * as T from 'three';
import type { GroundPoint, PhotoFit, RoomSettings, Venue, WallRect } from '../types';
import { polygonBounds } from '../lib/geometry';

export type Fit = Omit<PhotoFit, 'assetId' | 'share'>;

export function defaultRoom(outdoor: boolean): RoomSettings {
  return outdoor
    ? { height: 6.8, floor: 'paving', color: '#c7bdae', shell: false }
    : { height: 7.2, floor: 'stone', color: '#d4c5b3', shell: true };
}
export function referencePlan(venue: Pick<Venue, 'boundary'>): GroundPoint[] {
  const { minX, minY, maxX, maxY } = polygonBounds(venue.boundary);
  return [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
}
export const referenceImage: GroundPoint[] = [
  [0.24, 0.49],
  [0.76, 0.49],
  [0.96, 0.92],
  [0.04, 0.92],
];

function checkCorners(points: GroundPoint[], minArea: number) {
  if (
    points.length !== 4 ||
    points.some(([x, y], i) => {
      const [a, b] = points[(i + 1) % 4],
        [c, d] = points[(i + 2) % 4];
      return !Number.isFinite(x + y) || (a - x) * (d - y) - (b - y) * (c - x) < minArea;
    })
  )
    throw Error('请按顺时针标四个对应点，避免共线、重叠或交叉。');
}
function quad(points: GroundPoint[]) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = points;
  const a = x1 - x2,
    b = x3 - x2,
    c = x0 - x1 + x2 - x3;
  const d = y1 - y2,
    e = y3 - y2,
    f = y0 - y1 + y2 - y3;
  const det = a * e - b * d;
  const g = (c * e - b * f) / det,
    h = (a * f - c * d) / det;
  return new T.Matrix3().set(
    x1 * (g + 1) - x0,
    x3 * (h + 1) - x0,
    x0,
    y1 * (g + 1) - y0,
    y3 * (h + 1) - y0,
    y0,
    g,
    h,
    1
  );
}

// 单平面配准。四点确定地面单应矩阵，使用相机焦距和地面两条基向量估计竖直轴。
// 图像坐标向下为正，Three.js 以 Y 为高度，平面图纵坐标对应世界 Z。
export function cameraFor(fit: Fit, aspect: number) {
  checkCorners(fit.plan, 0.01);
  checkCorners(fit.image, 0.0004);
  const { plan, image, vertical, fov } = fit;
  const focal = 1 / Math.tan(T.MathUtils.degToRad(fov * 0.5));
  const m = quad(image).multiply(quad(plan).invert());
  const toRay = (index: number) => {
    const [u, v, z] = m.elements.slice(index * 3, index * 3 + 3);
    return new T.Vector3(((2 * u - z) * aspect) / focal, (z - 2 * v) / focal, -z);
  };
  const x = toRay(0),
    z = toRay(1),
    origin = toRay(2);
  const scale = Math.sqrt(x.length() * z.length());
  if (!scale || !Number.isFinite(scale)) throw Error('无法确定地面比例，请重新标注。');
  for (const v of [x, z, origin]) v.divideScalar(scale);
  if (origin.z + x.z * plan[0][0] + z.z * plan[0][1] > 0) for (const v of [x, z, origin]) v.negate();
  const y = z.clone().cross(x).normalize().multiplyScalar(vertical);
  const basis = new T.Matrix4().makeBasis(x, y, z).setPosition(origin);
  const position = new T.Vector3().setFromMatrixPosition(basis.clone().invert());
  if (!Number.isFinite(position.y) || position.y <= 0 || plan.some(([a, b]) => origin.z + x.z * a + z.z * b >= -0.01))
    throw Error('地面朝向异常，请核对照片和平面图的四点顺序。');
  const camera = new T.PerspectiveCamera(fov, aspect, 0.025, 3000);
  camera.position.copy(position);
  camera.updateMatrixWorld();
  // 以配准结果作为不对称投影，保持真实世界位置，供灯光和鼠标射线共用。
  camera.projectionMatrix.multiply(basis).multiply(camera.matrixWorld);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return camera;
}

// 黑白建筑平面图上连续深色笔画的矩形候选。仅返回候选，应用前允许逐个排除标注线。
export function findStructures(rgba: Uint8ClampedArray, width: number, height: number, venue: Venue): WallRect[] {
  const result: Array<{ x: number; y: number; w: number; d: number }> = [];
  const dark = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i++) {
    const j = i * 4;
    dark[i] = Number(rgba[j + 3] > 155 && rgba[j] * 0.299 + rgba[j + 1] * 0.587 + rgba[j + 2] * 0.114 < 100);
  }
  const limit = Math.min(width, height);
  for (const transposed of [false, true]) {
    const w = transposed ? height : width,
      h = transposed ? width : height;
    const ink = (x: number, y: number) => dark[transposed ? x * width + y : y * width + x];
    const lines: typeof result = [];
    for (let y = 0; y < h; y++) {
      let start = -1;
      for (let x = 0; x <= w; x++) {
        if (x < w && ink(x, y)) {
          if (start === -1) start = x;
          continue;
        }
        if (start === -1) continue;
        const len = x - start;
        if (len >= Math.max(4, limit * 0.016)) {
          const line = lines.find((l) => l.y + l.d === y && Math.abs(l.x - start) <= 2 && Math.abs(l.w - len) <= 3);
          if (line) line.d++;
          else lines.push({ x: start, y, w: len, d: 1 });
        }
        start = -1;
      }
    }
    for (const b of lines) {
      if (b.d < Math.max(2, 0.004 * limit) || b.d > limit * 0.12 || b.w < b.d * 0.95) continue;
      if (b.w < limit * 0.09 && (b.w / b.d > 2 || b.d < limit * 0.015)) continue;
      const box = transposed ? { x: b.y, y: b.x, w: b.d, d: b.w } : b;
      if (box.x <= 1 || box.y <= 1 || box.x + box.w >= width - 1 || box.y + box.d >= height - 1) continue;
      if (
        !result.some(
          (p) => Math.abs(p.x - box.x) + Math.abs(p.y - box.y) + Math.abs(p.w - box.w) + Math.abs(p.d - box.d) < 6
        )
      )
        result.push(box);
    }
  }
  const { minX, minY, maxX, maxY } = polygonBounds(venue.boundary);
  const xs = (maxX - minX) / width,
    ys = (maxY - minY) / height;
  return result
    .sort((a, b) => b.w * b.d - a.w * a.d)
    .slice(0, 48)
    .map((p, i) => ({
      id: 'trace_' + i,
      x: +(p.x * xs + minX).toFixed(3),
      y: +(p.y * ys + minY).toFixed(3),
      w: +(p.w * xs).toFixed(3),
      d: +(p.d * ys).toFixed(3),
    }));
}

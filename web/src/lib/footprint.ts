import type { PointItem } from '../types';

/** 米制阵列，中心锚点和间距在编辑、校验、点位图和交付模型中共用。 */
export function footprint(p: PointItem) {
  const n = Math.min(200, Math.max(1, Math.floor(p.qty)));
  const cols = Math.min(n, Math.ceil(Math.sqrt(n * 1.5)));
  const rows = Math.ceil(n / cols);
  const dx = p.spec.w * 1.22;
  const dz = p.spec.d * 1.5;
  return {
    w: p.spec.w + (cols - 1) * dx,
    d: p.spec.d + (rows - 1) * dz,
    n,
    cols,
    rows,
    dx,
    dz,
  };
}

/** 阵列的最后一排也以点位中心对齐。 */
export function unitOffset({ n, cols, rows, dx, dz }: ReturnType<typeof footprint>, i: number) {
  const row = Math.floor(i / cols);
  const count = Math.min(cols, n - row * cols);
  return { x: ((i % cols) - (count - 1) / 2) * dx, z: (row - (rows - 1) / 2) * dz };
}

export function elevation(p: PointItem) {
  return p.elevation ?? (p.materialSku.startsWith('M-TRUSS-') && p.icon !== 'upright' ? 8 * p.spec.h : 0);
}

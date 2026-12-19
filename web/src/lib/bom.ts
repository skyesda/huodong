import type { BomRow, PointItem, PriceTableVersion, Unit } from '../types';
import { UNIT_MEASURE } from './constants';
import { centsToStr, roundHalfUpDiv, toCents } from './money';

export function trimNum(n: number): string {
  return Number(n.toFixed(3)).toString();
}

export function specTextOf(p: Pick<PointItem, 'spec'>): string {
  return `${trimNum(p.spec.w)}×${trimNum(p.spec.d)}×${trimNum(p.spec.h)}m`;
}

/** 单点位派生数量（返回以 0.01 为单位的 BigInt）：㎡=W×(D 或 H)×qty；m=杆件长度×qty；计数=qty */
export function qtyHundredthsOfPoint(p: PointItem, unit: Unit, basis = 'floor'): bigint {
  const wc = toCents(p.spec.w); // w×100
  const dc = toCents(basis === 'front' ? p.spec.h : p.spec.d);
  const qc = toCents(p.qty);
  const measure = UNIT_MEASURE[unit];
  if (measure === 'area') {
    return roundHalfUpDiv(wc * dc * qc, 10000n);
  }
  if (measure === 'length') {
    const length = p.materialSku === 'M-TRUSS-01' && p.icon === 'upright' ? toCents(p.spec.h) : wc;
    return roundHalfUpDiv(length * qc, 100n);
  }
  return qc;
}

export function qtyStrOfPoint(p: PointItem, unit: Unit, basis = 'floor'): string {
  return centsToStr(qtyHundredthsOfPoint(p, unit, basis));
}

/** 由点位 + 价格表版本派生 BOM（物料清单）；合并同 SKU 同规格点位，数量按单位口径求和 */
export function buildBom(
  points: PointItem[],
  version: PriceTableVersion | undefined,
  remarks: Record<string, string> = {}
): BomRow[] {
  interface Group {
    sku: string;
    specText: string;
    name: string;
    material: string;
    unit: Unit;
    qtyH: bigint;
    pointIds: string[];
    zones: string[];
    firstIdx: number;
    remark: string;
  }
  const groups = new Map<string, Group>();
  const items = version?.items ?? [];
  points.forEach((p, idx) => {
    const priceItem = items.find((it) => it.sku === p.materialSku);
    const unit: Unit = priceItem?.unit ?? '项';
    // 饰面和色号参与合并，保留原有单价、计量单位与对账键。
    const specText = [
      specTextOf(p),
      p.modelId && p.name,
      p.materialSku === 'M-TRUSS-01' && p.icon === 'upright' && '立柱按高',
      p.finish,
      p.color,
    ]
      .filter(Boolean)
      .join(' · ');
    const mergeKey = `${p.materialSku}||${specText}||${unit}`;
    const qtyH = qtyHundredthsOfPoint(p, unit, priceItem?.ext?.areaBasis);
    const existing = groups.get(mergeKey);
    if (existing) {
      existing.qtyH += qtyH;
      existing.pointIds.push(p.id);
      if (!existing.zones.includes(p.zone)) existing.zones.push(p.zone);
      if (idx < existing.firstIdx) existing.firstIdx = idx;
    } else {
      groups.set(mergeKey, {
        sku: p.materialSku,
        specText,
        name: p.modelId ? p.name : (priceItem?.name ?? `未匹配物料 ${p.materialSku}`),
        material:
          [
            priceItem?.ext?.material || priceItem?.spec,
            p.finish,
            unit === '㎡' && (priceItem?.ext?.areaBasis === 'front' ? '宽×高' : '宽×深'),
          ]
            .filter(Boolean)
            .join(' · ') || '待确认',
        unit,
        qtyH,
        pointIds: [p.id],
        zones: [p.zone],
        firstIdx: idx,
        remark: '',
      });
    }
  });

  const rows: BomRow[] = Array.from(groups.values())
    .sort((a, b) => a.firstIdx - b.firstIdx)
    .map((g, i) => {
      const remarkKey = `${g.sku}|${g.specText}`;
      return {
        no: `B-${String(i + 1).padStart(2, '0')}`,
        sku: g.sku,
        name: g.name,
        specText: g.specText,
        material: g.material,
        unit: g.unit,
        qty: centsToStr(g.qtyH),
        pointIds: g.pointIds,
        zone: g.zones.join('、'),
        remark: remarks[remarkKey] ?? '—',
      };
    });
  return rows;
}

export function bomTotalsByUnit(rows: BomRow[]): Array<{ unit: string; total: string }> {
  const map = new Map<string, bigint>();
  for (const r of rows) {
    map.set(r.unit, (map.get(r.unit) ?? 0n) + toCents(r.qty));
  }
  return Array.from(map.entries()).map(([unit, total]) => ({ unit, total: centsToStr(total) }));
}

export function emptyBomRowCount(rows: BomRow[]): number {
  return rows.length;
}

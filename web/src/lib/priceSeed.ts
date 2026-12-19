import type { Category, PriceItem, PriceTable, PriceTableVersion, Unit } from '../types';
import { nowISO, uid } from './constants';

// 示例材质可在价格表中按供应商实际规格修改。
const materials: Record<string, string> = {
  'M-STAGE-01': '钢桁架、木台板、地毯',
  'M-STAGE-02': '雷亚架、木台板、防滑面层',
  'M-STAGE-03': '钢架、木板、防滑条',
  'M-PODIUM-01': '烤漆木作、金属饰条、四位话筒支架',
  'M-BACK-01': '桁架、黑底喷绘布',
  'M-BACK-02': '户外喷绘布、金属框架',
  'M-BACK-03': 'LED 模组、铝箱体',
  'M-TRUSS-01': '铝合金',
  'M-CARPET-01': '阻燃涤纶地毯',
  'M-FLOOR-01': '防滑覆膜背胶',
  'M-ARCH-01': '钢框架、喷绘布',
  'M-DESK-01': '折叠桌、涤纶桌布',
  'M-DESK-02': '木作、烤漆面板',
  'M-SIGN-01': '铁艺支架、写真板',
  'M-SIGN-02': '铝框、写真画面',
  'M-SIGN-03': 'PVC 雕刻、烤漆',
  'M-FLOWER-01': '鲜花、绿叶、花器',
  'M-FLOWER-02': '鲜花、陶瓷花器',
  'M-FLOWER-03': '乳胶气球、立杆',
  'M-CHAIR-01': '金属框架、软垫、椅套',
  'M-TABLE-01': '木质桌面、涤纶桌布',
  'M-BOOTH-01': '金属骨架、牛津布篷顶、木柜',
  'M-TENT-01': '金属骨架、遮阳篷布',
  'M-LIGHT-01': '铝合金灯体、LED',
  'M-LIGHT-02': '金属灯架、光学镜头',
  'M-TEXT-01': '亚克力、LED',
  'M-FENCE-01': '镀锌钢管',
  'M-PRINT-01': 'KT 板、写真覆膜',
  'M-SOFA-01': '木架、软包面料',
};
function item(
  sku: string,
  name: string,
  spec: string,
  unit: Unit,
  category: Category,
  unitPriceExclTax: string,
  region = '武汉'
): PriceItem {
  return {
    sku,
    name,
    spec,
    unit,
    category,
    unitPriceExclTax,
    enabled: true,
    region,
    ext: {
      ...(materials[sku] ? { material: materials[sku] } : {}),
      ...(unit === '㎡' ? { areaBasis: sku.startsWith('M-BACK-') ? 'front' : 'floor' } : {}),
    },
  };
}

const MATERIAL_ITEMS: PriceItem[] = [
  item('M-STAGE-01', '桁架舞台', '1.0m×1.0m×0.4m', '㎡', 'material', '120.00'),
  item('M-STAGE-02', '雷亚架舞台', '1.0m×1.0m×0.6m', '㎡', 'material', '160.00'),
  item('M-STAGE-03', '舞台台阶', '1.0m×0.4m×0.4m', '个', 'material', '150.00'),
  item('M-PODIUM-01', '致辞台（含 4 个话筒位）', '0.85m×0.55m×1.45m', '套', 'material', '320.00'),
  item('M-BACK-01', '主背景板（桁架+黑底布）', '1.0m×4.5m', '㎡', 'material', '85.00'),
  item('M-BACK-02', '户外高清喷绘背景板', '1.0m×1.0m', '㎡', 'material', '45.00'),
  item('M-BACK-03', 'LED 主屏租赁 P2.5', '1.0m×1.0m', '㎡', 'material', '380.00'),
  item('M-TRUSS-01', '灯光桁架 300×300', '铝合金', 'm', 'material', '38.00'),
  item('M-CARPET-01', '舞台地毯（阻燃）', '1.0m×1.0m', '㎡', 'material', '18.00'),
  item('M-FLOOR-01', '引导地贴', '1.0m×0.8m', '个', 'material', '45.00'),
  item('M-ARCH-01', '迎宾拱门', '4.0m×2.6m', '套', 'material', '680.00'),
  item('M-DESK-01', '签到台（含桌布）', '1.8m×0.6m×0.75m', '个', 'material', '280.00'),
  item('M-DESK-02', '贵宾签到台', '2.4m×0.7m×0.8m', '个', 'material', '460.00'),
  item('M-SIGN-01', '指引立牌（铁艺）', '0.6m×0.35m×1.8m', '个', 'material', '120.00'),
  item('M-SIGN-02', '迎宾水牌', '0.6m×0.35m×1.6m', '个', 'material', '80.00'),
  item('M-SIGN-03', '端景造型（PVC 雕刻+烤漆）', '2.4m×0.4m×2.2m', '个', 'material', '650.00'),
  item('M-FLOWER-01', '主舞台花艺台', '1.5m×0.6m×1.0m', '个', 'material', '480.00'),
  item('M-FLOWER-02', '签到花艺', '0.8m×0.5m×1.1m', '个', 'material', '260.00'),
  item('M-FLOWER-03', '气球花柱', '0.5m×0.5m×2.4m', '个', 'material', '160.00'),
  item('M-CHAIR-01', '贵宾椅（含椅套）', '0.5m×0.5m×0.8m', '个', 'material', '25.00'),
  item('M-TABLE-01', '长条桌（含桌布）', '1.8m×0.6m×0.75m', '个', 'material', '90.00'),
  item('M-BOOTH-01', '市集摊位帐篷', '3.0m×3.0m', '套', 'material', '320.00'),
  item('M-TENT-01', '户外遮阳篷', '3.0m×3.0m', '套', 'material', '420.00'),
  item('M-LIGHT-01', '帕灯（含灯架）', 'LED 54×3W', '台', 'material', '90.00'),
  item('M-LIGHT-02', '光束灯', '230W', '台', 'material', '220.00'),
  item('M-TEXT-01', '主题立体字（发光）', '0.6m×0.6m', '个', 'material', '180.00'),
  item('M-FENCE-01', '铁马护栏', '2.0m×1.0m', 'm', 'material', '28.00'),
  item('M-PRINT-01', '导视 KT 板', '0.6m×0.9m', '个', 'material', '55.00'),
  item('M-SOFA-01', '嘉宾沙发', '0.9m×0.8m×0.75m', '个', 'material', '480.00'),
];

const LABOR_ITEMS: PriceItem[] = [
  item('L-LABOR-01', '搭建人工（含进场）', '4 人 × 6 小时', '项', 'labor', '1800.00'),
  item('L-LABOR-02', '拆除与清场', '2 人 × 3 小时', '项', 'labor', '800.00'),
  item('L-SUPERVISE-01', '现场督导与执行', '全程 1 人', '项', 'labor', '1200.00'),
];

const TRANSPORT_ITEMS: PriceItem[] = [
  item('T-TRANS-01', '厢式货车（同城往返）', '4.2m 厢货', '项', 'transport', '600.00'),
  item('T-TRANS-02', '搬运与吊装增项', '楼层/无电梯', '项', 'transport', '500.00'),
  item('T-TRANS-03', '异地运输', '单程 100km', '项', 'transport', '1200.00'),
];

export const SEED_ITEMS: PriceItem[] = [...MATERIAL_ITEMS, ...LABOR_ITEMS, ...TRANSPORT_ITEMS];

export function createSeedPriceTable(): PriceTable {
  const now = nowISO();
  const v1: PriceTableVersion = {
    version: 1,
    taxRate: '0.0600',
    defaultDiscount: 'none',
    items: SEED_ITEMS.map((x) => ({ ...x, ext: { ...(x.ext ?? {}) } })),
    createdAt: now,
    note: '初始版本（系统预置）',
    changeSummary: '系统预置 34 条 SKU，覆盖物料 / 人工 / 运输',
  };
  return {
    id: uid('pt'),
    name: '2026 示例价目表',
    isDefault: true,
    currentVersion: 1,
    versions: [v1],
    updatedAt: now,
  };
}

export function cloneItems(items: PriceItem[]): PriceItem[] {
  return items.map((x) => ({ ...x, ext: { ...(x.ext ?? {}) } }));
}

export function cloneVersion(v: PriceTableVersion): PriceTableVersion {
  return {
    ...v,
    items: cloneItems(v.items),
  };
}

export function currentVersionOf(priceTable: PriceTable | undefined): PriceTableVersion | undefined {
  if (!priceTable) return undefined;
  return (
    priceTable.versions.find((v) => v.version === priceTable.currentVersion) ??
    priceTable.versions[priceTable.versions.length - 1]
  );
}

export function versionOf(priceTable: PriceTable | undefined, version?: number): PriceTableVersion | undefined {
  if (!priceTable) return undefined;
  if (!version) return currentVersionOf(priceTable);
  return priceTable.versions.find((v) => v.version === version) ?? currentVersionOf(priceTable);
}

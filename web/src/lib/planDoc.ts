import type { Brief, PlanDoc, PointItem, StyleKey } from '../types';
import { ZONES_DEFAULT, eventTypeLabel, nowISO, styleMeta } from './constants';
import { formatMoney } from './money';
import { elevation, footprint } from './footprint';
import { specTextOf } from './bom';

export interface ThemeMeta {
  name: string;
  slogan: string;
  keywords: string[];
  materialText: string;
  lightText: string;
}

export const THEMES: Record<StyleKey, ThemeMeta> = {
  grand: {
    name: '鎏金启幕',
    slogan: '以仪典之序，启时代新章',
    keywords: ['对称仪典', '红金主调', '鎏金线条', '庄重留白'],
    materialText:
      '主背景采用哑光红绒布叠加金色烤漆文字，舞台围边以香槟金包边收口，花艺选用红掌、鹤望兰与金色叶材做点睛。',
    lightText: '面光均匀铺亮主舞台，背景板两侧设置暖白洗墙灯，桁架配置 4 台光束灯在仪式环节做对称扫场。',
  },
  festive: {
    name: '红运当头',
    slogan: '红金相映，热闹开场',
    keywords: ['高饱和红金', '中国红', '暖金灯光', '热烈氛围'],
    materialText:
      '主背景以中国红为主色，搭配金色立体字与祥云纹样，入口拱门与气球花柱呼应红金配色，签到台铺设红色丝绒桌布。',
    lightText: '整体采用 3000K 暖光，桁架配置暖色帕灯与光束灯，签到区补充柔和面光保证合影与签到画面通透。',
  },
  tech: {
    name: '光序未来',
    slogan: '以光为序，向新而生',
    keywords: ['科技蓝白', '线性灯带', '冷蓝光束', '数字矩阵'],
    materialText:
      '主背景采用深蓝哑光板搭配白色发光字与线性灯带，舞台边缘嵌入冷蓝洗墙灯槽，签到台以白色亚克力与金属支脚呈现简洁未来感。',
    lightText:
      '桁架配置冷蓝与白色光束灯，按 45° 对称交叉扫场；背景板内嵌 LED 线性灯带勾勒轮廓，整体色温控制在 5500K 左右。',
  },
  fresh: {
    name: '风行草上',
    slogan: '自然入席，清风作伴',
    keywords: ['木质花艺', '自然留白', '森系绿意', '暖白点缀'],
    materialText:
      '主背景采用原木色格栅与米白布幔，搭配尤加利、洋桔梗与芦苇等自然花材，签到台以原木台面与陶罐花器营造松弛氛围。',
    lightText: '以暖白面光为主，避免生硬冷光；舞台两侧花艺内藏暖色灯串，签到区可增加一盏柔光落地灯作为氛围点缀。',
  },
  minimal: {
    name: '留白之境',
    slogan: '少即是多，克制而有力',
    keywords: ['黑白灰', '几何构成', '大面积留白', '金属细线'],
    materialText:
      '主背景采用米白艺术涂料肌理板，搭配黑色细边框与银灰金属字，舞台以深灰地台压住重心，花艺仅保留单色枝叶做线性点缀。',
    lightText: '面光克制均匀，以 4000K 中性光为主；背景板侧上方设置一道窄角度洗墙灯形成轻微明暗过渡，突出几何体块。',
  },
  custom: {
    name: '专属定制',
    slogan: '按需而设，风格自述',
    keywords: ['品牌主色', '模块组合', '灵活搭配', '场景适配'],
    materialText: '主背景以品牌主色与中性色搭配，重点信息采用高对比字体；舞台、签到与合影区保持统一的圆角与线条语言。',
    lightText: '采用中性白面光保证拍摄还原度，在舞台与背景板交界处增加轮廓光，入口与签到区以暖光提升亲和力。',
  },
};

export function themeOf(style: StyleKey): ThemeMeta {
  return THEMES[style] ?? THEMES.grand;
}

function pickShades(style: StyleKey): [string, string, string] {
  const p = styleMeta(style).palette;
  return [p[0], p[1], p[2]];
}

// Use the stage axis, not template array order, to describe the walk from the entrance.
export function marketRoute(points: PointItem[]) {
  const stage = points.find((p) => p.icon === 'stage');
  const stalls = points.filter((p) => p.materialSku === 'M-BOOTH-01');
  if (!stage || !stalls.length) return '';
  const a = (stage.rotation * Math.PI) / 180;
  const rows = stalls
    .map((s) => ({
      name: s.name,
      x: (s.x - stage.x) * Math.cos(a) + (s.y - stage.y) * Math.sin(a),
      y: (s.y - stage.y) * Math.cos(a) - (s.x - stage.x) * Math.sin(a),
    }))
    .sort((a, b) => b.y - a.y);
  const left = rows.filter((r) => r.x < 0),
    right = rows.filter((r) => r.x >= 0);
  const order = [left, right]
    .map((items, i) => (items.length ? (i ? '右侧' : '左侧') + items.map((t) => t.name).join(' → ') : ''))
    .filter(Boolean)
    .join('。');
  return (
    '面向主舞台，从近到远游览。' +
    order +
    '。' +
    (points.some((p) => p.zone === '手作体验区') ? '手作体验分批入座，等候区设在摊位一侧。' : '')
  );
}

/** 组合方案文案（确定性模板；界面中可逐段编辑） */
export function composePlan(brief: Brief, points: PointItem[], _templateLabel?: string): PlanDoc {
  const theme = { ...themeOf(brief.style) };
  if (points.some((p) => p.zone === '手作体验区')) {
    theme.name = '街巷拾趣';
    theme.slogan = '手作市集与街头展演';
    theme.keywords = ['沿街展售', '手作体验', '集章游线', '小型展演'];
    theme.materialText = '摊位用统一的篷顶和分区招牌。手作台配易清洁桌布，问询台提供游览地图与集章指引。';
    theme.lightText = '摊位檐下布置暖色灯串，主舞台集中打光。夜场先核对体验桌照度与巡游通道的连续照明。';
  } else if (points.some((p) => p.zone === '主题展陈区')) {
    theme.name = '新品初见';
    theme.slogan = '品牌发布与互动体验';
    theme.keywords = ['产品发布', '品牌故事', '样品陈列', '互动试用'];
    theme.materialText = '统一舞台背板和故事展板的主视觉。左右展台分别陈列样品与试用品，在体验台留出操作空间。';
    theme.lightText = '舞台面光覆盖演示位置。展台建议补充柔光，并从观众席复核产品和展板上的反光。';
  }
  if (!points.some((p) => p.zone === '手作体验区' || p.zone === '主题展陈区')) {
    const brand = brief.projectName
      .split(/\s*[·｜|]\s*/)[0]
      .replace(/(?:布置方案|布置|活动方案)$/, '')
      .trim();
    if (brand.length >= 3 && brand.length <= 15 && !/^(开幕式|户外开业|年会)$/.test(brand)) {
      theme.name = brand;
      theme.slogan = (brief.projectName.split(/\s*[·｜|]\s*/)[1] || eventTypeLabel(brief.eventType)).replace(
        /布置(方案)?$/,
        ''
      );
      if (!theme.slogan || theme.name.endsWith(theme.slogan))
        theme.slogan = brief.date?.replace(/-/g, ' . ') || themeOf(brief.style).name;
    }
  }
  const ai = brief.creative;
  if (ai?.title) theme.name = ai.title;
  if (ai?.subtitle) theme.slogan = ai.subtitle;
  const [fallback, accent, c3] = pickShades(brief.style);
  const c2 = points.find((p) => p.icon === 'light')?.color || accent;
  const c1 = points.find((x) => x.icon === 'backdrop')?.color || fallback;
  const et = eventTypeLabel(brief.eventType);
  const budgetText = brief.budget ? `预算上限 ${formatMoney(brief.budget)}` : '暂未设定预算上限';
  const dateText = brief.date || '日期待定';
  const venueText = brief.venueType === 'indoor' ? '室内会场' : '户外场地';
  const client = brief.clientName ? `客户「${brief.clientName}」` : '客户';

  const floorArea = (sum: number, p: PointItem) => {
    if (elevation(p) > 0) return sum;
    const { w, d } = footprint(p);
    return sum + w * d;
  };
  const totalArea = points.reduce(floorArea, 0);
  const chairs = points.filter((p) => p.materialSku.startsWith('M-CHAIR-')).reduce((n, p) => n + p.qty, 0);
  const market = points.some((p) => p.materialSku === 'M-BOOTH-01');
  const seating = market
    ? `预计分批到访 ${brief.headcount} 人，现场设 ${chairs} 把单椅。体验区按空位轮换，等候队伍沿摊位侧边排布。`
    : `预计到场 ${brief.headcount} 人，当前布置单椅 ${chairs} 把。` +
      (chairs < brief.headcount
        ? '如需全员就座，请先核对可用面积、其他座席及通道，再调整数量。'
        : '入场前请复核座次及通行空间。');
  const has = (icon: string) => points.some((p) => p.icon === icon);

  const understanding = [
    `${client}计划于 ${dateText} 在${venueText}举办${et}，预计到场约 ${brief.headcount} 人，${budgetText}。`,
    ai?.concept ||
      `以「${theme.name}」为主视觉，${theme.slogan}。入口与舞台沿用同一套色彩和字体，便于来宾识别活动区域。`,
    brief.special
      ? brief.special
          .split(/[。，；\n]/)
          .filter(
            (s) =>
              s.trim() &&
              !/预算|报价|成本|费用/.test(s) &&
              !(ai && /色|主视觉|灯光|亮灯|金|蓝|青|绿|红|橙|紫|粉|白|黑/.test(s))
          )
          .join('，')
      : '',
  ].join('\n');

  const themeText = [
    `主题名称：${theme.name} —— ${theme.slogan}`,
    market
      ? '互动内容　' +
        points
          .filter((p) => p.materialSku === 'M-BOOTH-01')
          .map((p) => p.name)
          .join(' / ')
      : ai?.color
        ? '视觉重点　主舞台识别 / 导视连贯 / 观众视线'
        : `视觉关键词：${theme.keywords.join(' / ')}`,
    `色彩体系：主色 ${c1}，辅助色 ${c2}，底色 ${c3}；以主色压住主舞台，辅助色用于线条、花艺与导视点缀，底色保证签到与留白区域通透。`,
    ai?.color && !market
      ? '材质与工艺　主屏按确认稿制作，迎宾与导视采用低反光表面。细部收口与地面色彩协调。'
      : `材质与工艺：${theme.materialText}`,
    ai?.lightColor
      ? '灯光氛围　以 ' + c2 + ' 作为灯光基调。按现场亮度调节面光，保持人物和主屏文字清晰。'
      : theme.lightText,
    `应用原则：从入口到主舞台保持同一套色系与字体语言，导视信息层级不超过两级，确保现场拍照与传播画面统一。`,
  ].join('\n');

  const zones: Record<string, PointItem[]> = {};
  for (const p of points) {
    if (!zones[p.zone]) zones[p.zone] = [];
    zones[p.zone].push(p);
  }
  const zoneNames = Object.keys(zones).sort((a, b) => {
    const ia = ZONES_DEFAULT.indexOf(a);
    const ib = ZONES_DEFAULT.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const zoneLines = zoneNames.map((z) => {
    const ps = zones[z];
    const area = ps.reduce(floorArea, 0);
    const names = ps.map((p) => `${p.name}${p.qty > 1 ? `×${p.qty}` : ''}`).join('、');
    return `- ${z}（${ps.length} 个点位，占地约 ${area.toFixed(1)}㎡）：${names}`;
  });
  const flowOrder = [
    '入口区',
    '签到区',
    '动线指引区',
    '市集摊位区',
    '嘉宾席区',
    '主舞台区',
    '合影区',
    '展示区',
    '花艺区',
  ];
  const flow = flowOrder.filter((z) => zones[z]);
  const flowText = zoneNames.includes('手作体验区')
    ? '建议从问询集章台出发，沿两侧摊位游逛，在手作体验区停留，再前往舞台与合影区。中央通道供通行和巡游，排队区设在摊位一侧。'
    : zoneNames.includes('主题展陈区')
      ? '签到后沿中轴入座，发布结束后分流至两翼展台，安排产品体验与交流。展品陈列与试用排队应避开中央通道。'
      : flow.length
        ? `人流主序列为 ${flow.join(' → ')}。请按现场条件复核入口、主通道及各区等候空间。`
        : '按现场条件组织单向环形动线。';
  const zoneText = [
    `共 ${zoneNames.length} 个功能区、${points.length} 个点位。落地组件占地合计约 ${totalArea.toFixed(1)}㎡，按阵列外框相加，含组内间距，未扣重叠。`,
    seating,
    marketRoute(points) || ai?.route || flowText,
    ...zoneLines,
  ].join('\n');

  const pointLines = points
    .slice()
    .sort((a, b) => a.zOrder - b.zOrder)
    .map(
      (p, i) =>
        `${i + 1}. ${p.name} ｜ ${p.zone} ｜ 规格 ${specTextOf(p)} ｜ 数量 ${p.qty} ｜ 物料编码 ${p.materialSku}`
    );
  const pointText = [...pointLines, `合计 ${points.length} 个点位，规格按宽×深×高排列，单位为米。`].join('\n');

  const craftParts: string[] = ai?.execution ? [ai.execution] : [];
  craftParts.push(
    '【材质与安全】所有木质结构做防火阻燃处理，布幔与地毯选用阻燃等级达标产品；地毯接缝使用布基胶带固定，舞台边缘做防滑收边。'
  );
  if (brief.venueType === 'outdoor') {
    craftParts.push('【户外专项】请场地和搭建负责人在进场前核定抗风配重、停工条件和防雨供电要求。');
  } else {
    craftParts.push(
      '【室内专项】进场前确认会场限高、承重与电源点位，背景板与桁架不得遮挡消防栓与安全出口；电缆沿墙走线并加盖过线板，避免绊倒风险。'
    );
  }
  craftParts.push('【搭建与撤场】提前与场地方确认进场、调试、撤场时间及装卸路线，撤场后共同核对物料与场地恢复情况。');
  craftParts.push(
    '【内容合规】主背景与导视文字须经客户确认后输出，不使用广告法禁用极限词；效果图为 AI 生成示意，不构成对实物材质与现场效果的承诺。'
  );

  void has;
  return {
    themeTitle: `${theme.name} · ${theme.slogan}`,
    sections: {
      understanding,
      theme: themeText,
      zones: zoneText,
      points: pointText,
      craft: craftParts.join('\n'),
    },
    updatedAt: nowISO(),
  };
}

/** 只刷新预算/人数等文字而不覆盖用户手工改过的段落时使用：重算"需求理解"段 */
export function refreshUnderstanding(pd: PlanDoc, brief: Brief): PlanDoc {
  const theme = themeOf(brief.style);
  const et = eventTypeLabel(brief.eventType);
  const budgetText = brief.budget ? `预算上限 ${formatMoney(brief.budget)}` : '暂未设定预算上限';
  const dateText = brief.date || '日期待定';
  const venueText = brief.venueType === 'indoor' ? '室内会场' : '户外场地';
  const client = brief.clientName ? `客户「${brief.clientName}」` : '客户';
  const understanding = [
    `${client}计划于 ${dateText} 在${venueText}举办${et}，预计到场约 ${brief.headcount} 人，${budgetText}。`,
    `整体风格倾向「${styleMeta(brief.style).label}」（${styleMeta(brief.style).desc}）。${brief.special ? `需重点回应：${brief.special}` : '无额外特殊要求，按标准化流程执行。'}`,
    `本方案围绕"${theme.name}"主题，从空间动线、主视觉、点位配置与报价四个层面给出可落地的布置建议。`,
  ].join('\n');
  return { ...pd, sections: { ...pd.sections, understanding }, updatedAt: nowISO() };
}

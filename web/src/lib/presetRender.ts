// 预置示意效果图（纯 SVG 生成，未调用任何图像模型）+ 示例平面底图生成
import type { Brief, RenderRegion, StyleKey } from '../types';
import type { LayoutTemplate } from './layoutTemplates';
import { RENDER_CAPTION, RENDER_REGIONS, WATERMARK_TEXT, eventTypeLabel, styleMeta } from './constants';
import { escapeXml } from './watermark';
import { themeOf } from './planDoc';

type RGB = [number, number, number];

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const v =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  const n = parseInt(v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbHex([r, g, b]: RGB): string {
  const f = (x: number) =>
    Math.max(0, Math.min(255, Math.round(x)))
      .toString(16)
      .padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`;
}

function mix(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbHex([ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t]);
}

const lighten = (c: string, t: number) => mix(c, '#ffffff', t);
const darken = (c: string, t: number) => mix(c, '#0b0b0b', t);

const FF = `'Noto Sans SC','Microsoft YaHei','PingFang SC',system-ui,sans-serif`;

export interface RenderPalette {
  main: string;
  accent: string;
  base: string;
  deep: string;
  glow: string;
  floor: string;
  metal: string;
  bloom: string[];
}

export function paletteForRender(style: StyleKey): RenderPalette {
  const [main, accent, base] = styleMeta(style).palette;
  if (style === 'tech') {
    return {
      main,
      accent,
      base,
      deep: '#081A2E',
      glow: '#7FD3FF',
      floor: '#0D2439',
      metal: '#8FA6BC',
      bloom: ['#E8F1F8', '#7FD3FF', '#2E86C1'],
    };
  }
  if (style === 'fresh') {
    return {
      main,
      accent,
      base,
      deep: '#1F3529',
      glow: '#F6E7B8',
      floor: '#D9D2BF',
      metal: '#6B6B5E',
      bloom: ['#F7F4EA', '#E4B95B', '#7BA883'],
    };
  }
  if (style === 'minimal') {
    return {
      main,
      accent,
      base,
      deep: '#141414',
      glow: '#F4F1EA',
      floor: '#CFCBC2',
      metal: '#8B8B8B',
      bloom: ['#FAF8F3', '#C9C3B6', '#6E6A63'],
    };
  }
  if (style === 'festive') {
    return {
      main,
      accent,
      base,
      deep: '#4A0F0C',
      glow: '#FFD9A0',
      floor: '#7A1A14',
      metal: '#D9B36C',
      bloom: ['#FFE9B8', '#FFB347', '#E7A33E'],
    };
  }
  if (style === 'custom') {
    return {
      main,
      accent,
      base,
      deep: '#10233B',
      glow: '#BFE0FF',
      floor: '#DCE5EF',
      metal: '#9AA7B5',
      bloom: ['#F5F7FA', '#E0642A', '#1F4E8C'],
    };
  }
  // grand
  return {
    main,
    accent,
    base,
    deep: '#2B0C0C',
    glow: '#FFE2B0',
    floor: '#5A2A23',
    metal: '#E2C27E',
    bloom: ['#F5EBDC', '#C9A227', '#B33A32'],
  };
}

/** 右下角烧录徽章（橙色 #E0642A）+ 底部说明文字 */
function badgeAndCaption(themeName: string): string {
  const bx = 1600 - 40 - 372;
  const by = 900 - 40 - 56;
  return `
  <g data-caption="1">
    <rect x="40" y="838" width="620" height="34" rx="8" fill="rgba(8,12,18,0.55)"/>
    <text x="58" y="861" font-family="${FF}" font-size="18" fill="#FFFFFF" opacity="0.92">${escapeXml(RENDER_CAPTION)}</text>
  </g>
  <g data-watermark="1">
    <rect x="${bx}" y="${by}" width="372" height="56" rx="12" fill="#E0642A"/>
    <circle cx="${bx + 30}" cy="${by + 28}" r="6" fill="#FFFFFF" opacity="0.95"/>
    <text x="${bx + 50}" y="${by + 37}" font-family="${FF}" font-size="25" font-weight="700" fill="#FFFFFF" letter-spacing="1">${escapeXml(WATERMARK_TEXT)}</text>
    <title>${escapeXml(themeName)} · AIGC 示意标识</title>
  </g>`;
}

function defsCommon(p: RenderPalette, idp: string): string {
  return `
  <defs>
    <linearGradient id="${idp}ceiling" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${darken(p.deep, 0.35)}"/><stop offset="1" stop-color="${p.deep}"/>
    </linearGradient>
    <linearGradient id="${idp}floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${darken(p.floor, 0.45)}"/><stop offset="0.55" stop-color="${darken(p.floor, 0.2)}"/><stop offset="1" stop-color="${darken(p.floor, 0.55)}"/>
    </linearGradient>
    <linearGradient id="${idp}panel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${lighten(p.main, 0.12)}"/><stop offset="0.55" stop-color="${p.main}"/><stop offset="1" stop-color="${darken(p.main, 0.28)}"/>
    </linearGradient>
    <linearGradient id="${idp}accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${darken(p.accent, 0.2)}"/><stop offset="0.5" stop-color="${lighten(p.accent, 0.35)}"/><stop offset="1" stop-color="${darken(p.accent, 0.2)}"/>
    </linearGradient>
    <linearGradient id="${idp}stage" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${lighten(p.main, 0.18)}"/><stop offset="1" stop-color="${darken(p.main, 0.35)}"/>
    </linearGradient>
    <linearGradient id="${idp}beam" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.glow}" stop-opacity="0.55"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${idp}beam2" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.accent}" stop-opacity="0.5"/><stop offset="1" stop-color="${p.accent}" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="${idp}glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${p.glow}" stop-opacity="0.9"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${idp}carpet" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${darken(p.main, 0.15)}"/><stop offset="1" stop-color="${darken(p.main, 0.4)}"/>
    </linearGradient>
    <linearGradient id="${idp}sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${lighten(p.base, 0.35)}"/><stop offset="1" stop-color="${darken(p.base, 0.25)}"/>
    </linearGradient>
    <filter id="${idp}blur"><feGaussianBlur stdDeviation="16"/></filter>
    <filter id="${idp}blur2"><feGaussianBlur stdDeviation="6"/></filter>
    <filter id="${idp}soft"><feGaussianBlur stdDeviation="2"/></filter>
  </defs>`;
}

function trussRig(p: RenderPalette, idp: string, x1: number, x2: number, y: number, h: number): string {
  const n = 8;
  const step = (x2 - x1) / n;
  let braces = '';
  for (let i = 0; i < n; i++) {
    const a = x1 + i * step;
    braces += `<path d="M${a} ${y} L${a + step / 2} ${y + h} L${a + step} ${y} M${a + step} ${y + h} L${a + step / 2} ${y} L${a} ${y + h}" stroke="${p.metal}" stroke-width="2" fill="none" opacity="0.55"/>`;
  }
  let lamps = '';
  for (let i = 0; i < 7; i++) {
    const lx = x1 + ((i + 0.5) / 7) * (x2 - x1);
    lamps += `<g><rect x="${lx - 15}" y="${y + h}" width="30" height="22" rx="5" fill="#1b1f24" stroke="${p.metal}" stroke-width="1.5"/><circle cx="${lx}" cy="${y + h + 24}" r="9" fill="${p.glow}" opacity="0.95"/><circle cx="${lx}" cy="${y + h + 24}" r="20" fill="${p.glow}" opacity="0.25"/></g>`;
  }
  return `
  <g>
    <rect x="${x1 - 14}" y="${y - 6}" width="${x2 - x1 + 28}" height="10" rx="3" fill="${darken(p.metal, 0.55)}"/>
    <rect x="${x1 - 14}" y="${y + h - 4}" width="${x2 - x1 + 28}" height="10" rx="3" fill="${darken(p.metal, 0.55)}"/>
    <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${p.metal}" stroke-width="6"/>
    <line x1="${x1}" y1="${y + h}" x2="${x2}" y2="${y + h}" stroke="${p.metal}" stroke-width="6"/>
    ${braces}
    ${lamps}
  </g>`;
}

function beams(idp: string, targets: Array<[number, number, number, number]>): string {
  // 每束光：从 (x1,y1) 向下打向 (x2,y2)，上窄下宽
  return targets
    .map(([x1, y1, x2, y2], i) => {
      const spread = 130 + (i % 3) * 34;
      return `<polygon points="${x1 - 10},${y1} ${x1 + 10},${y1} ${x2 + spread},${y2} ${x2 - spread},${y2}" fill="url(#${idp}beam${i % 2 ? '2' : ''})" opacity="${0.55 + (i % 2) * 0.15}" style="mix-blend-mode:screen"/>`;
    })
    .join('');
}

function floral(p: RenderPalette, cx: number, cy: number, s: number, variant = 0): string {
  const blooms = p.bloom;
  const pts: Array<[number, number, number, string]> = [
    [-34, -10, 22, blooms[0]],
    [0, -34, 26, blooms[1]],
    [34, -12, 21, blooms[0]],
    [-14, 8, 18, blooms[2]],
    [22, 12, 17, blooms[1]],
  ];
  const leaves = `<ellipse cx="${cx - 52 * s}" cy="${cy + 6 * s}" rx="${30 * s}" ry="${14 * s}" fill="${darken('#3E7A4E', 0.1)}" transform="rotate(-28 ${cx} ${cy})"/>
    <ellipse cx="${cx + 54 * s}" cy="${cy + 4 * s}" rx="${32 * s}" ry="${13 * s}" fill="#4C8A5B" transform="rotate(24 ${cx} ${cy})"/>
    <ellipse cx="${cx}" cy="${cy - 6 * s}" rx="${18 * s}" ry="${40 * s}" fill="#3E7A4E" opacity="0.85"/>`;
  const flowers = pts
    .map(
      ([dx, dy, r, c]) =>
        `<circle cx="${cx + dx * s}" cy="${cy + dy * s + (variant % 2) * 6 * s}" r="${r * s}" fill="${c}" stroke="${darken(c, 0.15)}" stroke-width="1.5"/><circle cx="${cx + dx * s - r * 0.25 * s}" cy="${cy + dy * s - r * 0.25 * s + (variant % 2) * 6 * s}" r="${r * 0.32 * s}" fill="#ffffff" opacity="0.35"/>`
    )
    .join('');
  return `<g>${leaves}${flowers}</g>`;
}

/** 观众剪影（营造比例感） */
function audienceRow(y: number, color: string, opacity: number, from = 120, to = 1480, n = 11): string {
  let out = '';
  for (let i = 0; i < n; i++) {
    const x = from + ((to - from) * (i + 0.5)) / n + (i % 2 ? 14 : -8);
    const r = 24 + (i % 3) * 4;
    out += `<g opacity="${opacity}" fill="${color}"><circle cx="${x}" cy="${y - r * 1.15}" r="${r}"/><path d="M${x - r * 1.9} ${y + 70} Q${x - r * 1.8} ${y - r * 0.45} ${x} ${y - r * 0.45} Q${x + r * 1.8} ${y - r * 0.45} ${x + r * 1.9} ${y + 70} Z"/></g>`;
  }
  return out;
}

function headerBlock(brief: Brief, p: RenderPalette): string {
  const theme = themeOf(brief.style);
  const sm = styleMeta(brief.style);
  return `
  <g>
    <rect x="48" y="40" width="6" height="86" fill="${p.accent}"/>
    <text x="72" y="76" font-family="${FF}" font-size="34" font-weight="700" fill="#FFFFFF" letter-spacing="2">${escapeXml(theme.name)}</text>
    <text x="72" y="110" font-family="${FF}" font-size="19" fill="#FFFFFF" opacity="0.82">${escapeXml(eventTypeLabel(brief.eventType))} · ${escapeXml(sm.label)} · ${escapeXml(brief.venueType === 'indoor' ? '室内' : '户外')}</text>
  </g>`;
}

function stageTitleTexts(brief: Brief, p: RenderPalette, cx: number, ty: number, big: number, small: number): string {
  const theme = themeOf(brief.style);
  const line2 = brief.clientName
    ? `${brief.clientName}${brief.date ? ' · ' + brief.date.slice(0, 4) + '.' + brief.date.slice(5, 7) : ''}`
    : eventTypeLabel(brief.eventType);
  return `
    <text x="${cx}" y="${ty}" text-anchor="middle" font-family="${FF}" font-size="${big}" font-weight="800" fill="${p.accent}" letter-spacing="${big * 0.12}" filter="url(#__ID__textshadow)">${escapeXml(theme.name)}</text>
    <text x="${cx}" y="${ty + big * 0.72}" text-anchor="middle" font-family="${FF}" font-size="${small}" fill="${lighten(p.base, 0.3)}" letter-spacing="${small * 0.28}" opacity="0.95">${escapeXml(theme.slogan)}</text>
    <text x="${cx}" y="${ty + big * 0.72 + small * 1.5}" text-anchor="middle" font-family="${FF}" font-size="${Math.round(small * 0.72)}" fill="${p.base}" opacity="0.78" letter-spacing="3">${escapeXml(line2)}</text>`;
}

// ---------------- 场景一：主舞台 ----------------
export function renderStageSvg(brief: Brief): string {
  const p = paletteForRender(brief.style);
  const idp = 'st';
  const targets: Array<[number, number, number, number]> = [
    [360, 190, 430, 640],
    [540, 190, 600, 670],
    [740, 190, 760, 680],
    [940, 190, 930, 670],
    [1180, 190, 1150, 640],
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900" font-family="${FF}">
  ${defsCommon(p, idp)}
  <defs>
    <filter id="__ID__textshadow" x="-10%" y="-20%" width="120%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="${darken(p.main, 0.5)}" flood-opacity="0.55"/></filter>
  </defs>
  <rect width="1600" height="900" fill="url(#${idp}ceiling)"/>
  <rect y="560" width="1600" height="340" fill="url(#${idp}floor)"/>
  <!-- 远景光晕 -->
  <ellipse cx="800" cy="360" rx="620" ry="300" fill="url(#${idp}glow)" opacity="0.5"/>
  <!-- 背景板 -->
  <rect x="262" y="150" width="1076" height="420" rx="10" fill="${darken(p.main, 0.5)}" opacity="0.55" filter="url(#${idp}blur2)"/>
  <rect x="270" y="146" width="1060" height="418" rx="8" fill="url(#${idp}panel)" stroke="${p.accent}" stroke-width="4"/>
  <rect x="292" y="168" width="1016" height="374" rx="4" fill="none" stroke="${p.accent}" stroke-width="1.5" opacity="0.75"/>
  <rect x="306" y="182" width="988" height="346" rx="2" fill="none" stroke="${p.base}" stroke-width="1" opacity="0.3"/>
  <!-- 背景板装饰条 -->
  <rect x="360" y="212" width="880" height="3" fill="url(#${idp}accent)" opacity="0.85"/>
  <rect x="360" y="500" width="880" height="3" fill="url(#${idp}accent)" opacity="0.85"/>
  <circle cx="330" cy="360" r="56" fill="none" stroke="${p.accent}" stroke-width="2" opacity="0.5"/>
  <circle cx="330" cy="360" r="38" fill="none" stroke="${p.accent}" stroke-width="1" opacity="0.4"/>
  <circle cx="1270" cy="360" r="56" fill="none" stroke="${p.accent}" stroke-width="2" opacity="0.5"/>
  <circle cx="1270" cy="360" r="38" fill="none" stroke="${p.accent}" stroke-width="1" opacity="0.4"/>
  <path d="M580 490 L620 470 L660 490 L700 470 L740 490 L780 470 L820 490 L860 470 L900 490 L940 470 L980 490" fill="none" stroke="${p.accent}" stroke-width="2" opacity="0.35"/>
  ${stageTitleTexts(brief, p, 800, 372, 104, 30)}
  <!-- 桁架与光束 -->
  ${beams(idp, targets)}
  ${trussRig(p, idp, 150, 1450, 62, 46)}
  <!-- 舞台花艺台 -->
  <g>
    <rect x="176" y="566" width="136" height="92" rx="4" fill="${darken(p.base, 0.15)}" stroke="${p.accent}" stroke-width="2"/>
    <rect x="176" y="566" width="136" height="14" fill="${p.accent}"/>
    ${floral(p, 244, 548, 0.92, 0)}
    <rect x="1288" y="566" width="136" height="92" rx="4" fill="${darken(p.base, 0.15)}" stroke="${p.accent}" stroke-width="2"/>
    <rect x="1288" y="566" width="136" height="14" fill="${p.accent}"/>
    ${floral(p, 1356, 548, 0.92, 1)}
  </g>
  <!-- 舞台台面（透视） -->
  <polygon points="250,566 1350,566 1444,676 156,676" fill="url(#${idp}stage)" stroke="${p.accent}" stroke-width="2"/>
  <polygon points="250,566 1350,566 1362,580 238,580" fill="${lighten(p.main, 0.36)}" opacity="0.4"/>
  <!-- 舞台立面 -->
  <rect x="156" y="676" width="1288" height="82" rx="3" fill="${darken(p.main, 0.42)}"/>
  <rect x="156" y="676" width="1288" height="10" fill="url(#${idp}accent)"/>
  <rect x="156" y="748" width="1288" height="8" fill="${p.accent}" opacity="0.55"/>
  <text x="800" y="732" text-anchor="middle" font-family="${FF}" font-size="26" font-weight="700" fill="${p.base}" opacity="0.85" letter-spacing="10">${escapeXml(themeOf(brief.style).slogan)}</text>
  <!-- 台阶 -->
  <g>
    <polygon points="704,758 896,758 926,790 674,790" fill="${darken(p.main, 0.28)}" stroke="${p.accent}" stroke-width="1.5"/>
    <rect x="674" y="790" width="252" height="18" fill="${darken(p.main, 0.45)}" stroke="${p.accent}" stroke-width="1.2"/>
    <polygon points="656,808 944,808 980,846 620,846" fill="${darken(p.main, 0.34)}" stroke="${p.accent}" stroke-width="1.5"/>
    <rect x="620" y="846" width="360" height="20" fill="${darken(p.main, 0.5)}" stroke="${p.accent}" stroke-width="1.2"/>
  </g>
  <!-- 中央通道地毯 -->
  <polygon points="716,866 884,866 930,900 670,900" fill="url(#${idp}carpet)"/>
  <polygon points="700,900 716,866 732,900" fill="${p.accent}" opacity="0.7"/>
  <polygon points="868,900 884,866 900,900" fill="${p.accent}" opacity="0.7"/>
  <!-- 两侧观众剪影 -->
  ${audienceRow(884, '#07090c', 0.78, 40, 620, 5)}
  ${audienceRow(884, '#07090c', 0.78, 980, 1560, 5)}
  ${headerBlock(brief, p)}
  ${badgeAndCaption(themeOf(brief.style).name)}
</svg>`;
}

// ---------------- 场景二：入口与签到区 ----------------
export function renderEntranceSvg(brief: Brief): string {
  const p = paletteForRender(brief.style);
  const idp = 'en';
  const theme = themeOf(brief.style);
  const venueLabel = brief.venueType === 'indoor' ? '室内会场入口' : '户外广场入口';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900" font-family="${FF}">
  ${defsCommon(p, idp)}
  <defs>
    <filter id="__ID__textshadow" x="-10%" y="-20%" width="120%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="${darken(p.main, 0.5)}" flood-opacity="0.5"/></filter>
    <linearGradient id="${idp}wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${darken(p.base, 0.18)}"/><stop offset="1" stop-color="${darken(p.base, 0.42)}"/></linearGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#${idp}wall)"/>
  <!-- 墙面分割线 -->
  <g stroke="${darken(p.base, 0.5)}" stroke-width="2" opacity="0.45">
    <line x1="0" y1="90" x2="1600" y2="90"/><line x1="0" y1="300" x2="1600" y2="300"/>
    <line x1="200" y1="0" x2="200" y2="620"/><line x1="1400" y1="0" x2="1400" y2="620"/>
    <line x1="520" y1="0" x2="520" y2="620"/><line x1="1080" y1="0" x2="1080" y2="620"/>
  </g>
  <!-- 地面 -->
  <rect y="620" width="1600" height="280" fill="url(#${idp}floor)"/>
  <polygon points="800,620 80,900 1520,900 800,620" fill="url(#${idp}carpet)" opacity="0.92"/>
  <polygon points="800,620 108,900 172,900 800,620" fill="${p.accent}" opacity="0.65"/>
  <polygon points="800,620 1492,900 1428,900 800,620" fill="${p.accent}" opacity="0.65"/>
  <!-- 拱门后的光 -->
  <ellipse cx="800" cy="430" rx="300" ry="280" fill="url(#${idp}glow)" opacity="0.55"/>
  <!-- 迎宾拱门 -->
  <g>
    <path d="M500 640 L500 360 A300 300 0 0 1 1100 360 L1100 640 Z" fill="url(#${idp}panel)" stroke="${p.accent}" stroke-width="6"/>
    <path d="M572 640 L572 366 A228 228 0 0 1 1028 366 L1028 640 Z" fill="${darken(p.deep, 0.25)}" stroke="${p.accent}" stroke-width="3"/>
    <path d="M572 640 L572 366 A228 228 0 0 1 1028 366 L1028 640 Z" fill="url(#${idp}glow)" opacity="0.35"/>
    <path d="M600 640 L600 380 A200 200 0 0 1 1000 380 L1000 640" fill="none" stroke="${p.base}" stroke-width="1.5" opacity="0.45" stroke-dasharray="4 8"/>
    <!-- 拱门顶部标题 -->
    <text x="800" y="236" text-anchor="middle" font-family="${FF}" font-size="58" font-weight="800" fill="${p.accent}" letter-spacing="8" filter="url(#__ID__textshadow)">${escapeXml(theme.name)}</text>
    <text x="800" y="286" text-anchor="middle" font-family="${FF}" font-size="22" fill="${p.base}" letter-spacing="6" opacity="0.92">${escapeXml(brief.clientName ? brief.clientName : eventTypeLabel(brief.eventType))}</text>
    <!-- 拱门立柱装饰 -->
    <circle cx="536" cy="520" r="26" fill="none" stroke="${p.accent}" stroke-width="3" opacity="0.7"/>
    <circle cx="536" cy="520" r="12" fill="${p.accent}" opacity="0.8"/>
    <circle cx="1064" cy="520" r="26" fill="none" stroke="${p.accent}" stroke-width="3" opacity="0.7"/>
    <circle cx="1064" cy="520" r="12" fill="${p.accent}" opacity="0.8"/>
  </g>
  <!-- 签到台 -->
  <g>
    <rect x="170" y="596" width="340" height="20" rx="4" fill="${lighten(p.base, 0.25)}"/>
    <rect x="190" y="612" width="300" height="176" rx="6" fill="${p.main}" stroke="${p.accent}" stroke-width="3"/>
    <rect x="190" y="612" width="300" height="26" fill="${p.accent}"/>
    <rect x="214" y="662" width="252" height="76" rx="4" fill="${darken(p.main, 0.22)}" stroke="${p.accent}" stroke-width="1.5"/>
    <text x="340" y="696" text-anchor="middle" font-family="${FF}" font-size="25" font-weight="700" fill="${p.base}" letter-spacing="3">签到处</text>
    <text x="340" y="725" text-anchor="middle" font-family="${FF}" font-size="16" fill="${p.accent}" letter-spacing="2">SIGN IN</text>
    <rect x="286" y="752" width="108" height="4" fill="${p.accent}" opacity="0.7"/>
    ${floral(p, 440, 562, 0.86, 0)}
    <!-- 签到台上的物料 -->
    <rect x="214" y="578" width="66" height="18" rx="3" fill="${lighten(p.base, 0.4)}" stroke="${darken(p.base, 0.3)}" stroke-width="1"/>
    <rect x="300" y="580" width="44" height="16" rx="2" fill="${darken(p.accent, 0.15)}"/>
    <polygon points="362,596 388,566 414,596" fill="${p.accent}" opacity="0.85"/>
  </g>
  <!-- 指引立牌 -->
  <g>
    <rect x="1156" y="356" width="176" height="292" rx="8" fill="url(#${idp}panel)" stroke="${p.accent}" stroke-width="4"/>
    <rect x="1174" y="376" width="140" height="252" rx="4" fill="none" stroke="${p.base}" stroke-width="1.5" opacity="0.5"/>
    <text x="1244" y="438" text-anchor="middle" font-family="${FF}" font-size="36" font-weight="800" fill="${p.accent}">欢迎</text>
    <text x="1244" y="482" text-anchor="middle" font-family="${FF}" font-size="30" font-weight="800" fill="${p.accent}">莅临</text>
    <text x="1244" y="528" text-anchor="middle" font-family="${FF}" font-size="16" fill="${p.base}" letter-spacing="3">WELCOME</text>
    <line x1="1196" y1="552" x2="1292" y2="552" stroke="${p.accent}" stroke-width="2" opacity="0.7"/>
    <text x="1244" y="592" text-anchor="middle" font-family="${FF}" font-size="17" fill="${p.base}" opacity="0.85">${escapeXml(eventTypeLabel(brief.eventType))}</text>
    <rect x="1224" y="648" width="40" height="92" rx="4" fill="${darken(p.metal, 0.35)}"/>
    <rect x="1190" y="736" width="108" height="14" rx="5" fill="${darken(p.metal, 0.5)}"/>
  </g>
  <!-- 气球花柱（右） -->
  <g>
    <rect x="1448" y="640" width="10" height="150" fill="${darken(p.metal, 0.4)}"/>
    ${[0, 1, 2, 3, 4, 5, 6, 7, 8]
      .map((i) => {
        const cols = [p.main, p.accent, lighten(p.main, 0.25), p.base];
        const px = 1453 + Math.sin(i * 1.9) * 42;
        const py = 640 - i * 38 + Math.cos(i * 1.3) * 8;
        return `<circle cx="${px.toFixed(1)}" cy="${py}" r="34" fill="${cols[i % 4]}" stroke="${darken(cols[i % 4], 0.2)}" stroke-width="1.5"/><ellipse cx="${(px - 10).toFixed(1)}" cy="${py - 12}" rx="10" ry="6" fill="#ffffff" opacity="0.35"/>`;
      })
      .join('')}
  </g>
  <!-- 顶部落款 -->
  <g opacity="0.9">
    <rect x="1120" y="52" width="4" height="64" fill="${p.accent}"/>
    <text x="1140" y="80" font-family="${FF}" font-size="24" font-weight="700" fill="${p.deep}">${escapeXml(brief.clientName || theme.name)}</text>
    <text x="1140" y="108" font-family="${FF}" font-size="16" fill="${p.deep}" opacity="0.75">${escapeXml(venueLabel)} · 入口与签到区</text>
  </g>
  ${headerBlockDark(brief, p, venueLabel)}
  ${badgeAndCaption(theme.name)}
</svg>`;
}

function headerBlockDark(brief: Brief, p: RenderPalette, venueLabel: string): string {
  const theme = themeOf(brief.style);
  const sm = styleMeta(brief.style);
  return `
  <g>
    <rect x="48" y="40" width="6" height="86" fill="${p.accent}"/>
    <text x="72" y="76" font-family="${FF}" font-size="34" font-weight="700" fill="${p.deep}" letter-spacing="2">${escapeXml(theme.name)}</text>
    <text x="72" y="110" font-family="${FF}" font-size="19" fill="${p.deep}" opacity="0.78">${escapeXml(eventTypeLabel(brief.eventType))} · ${escapeXml(sm.label)} · ${escapeXml(venueLabel)} · 入口区</text>
  </g>`;
}

// ---------------- 场景三：合影与整体 ----------------
export function renderGroupSvg(brief: Brief): string {
  const p = paletteForRender(brief.style);
  const idp = 'gp';
  const theme = themeOf(brief.style);
  const targets: Array<[number, number, number, number]> = [
    [420, 168, 470, 520],
    [600, 168, 650, 540],
    [800, 168, 800, 548],
    [1000, 168, 950, 540],
    [1180, 168, 1130, 520],
  ];
  const chairRow = (y: number, n: number, x1: number, x2: number, size: number, col: string) => {
    let out = '';
    for (let i = 0; i < n; i++) {
      const x = x1 + ((x2 - x1) * i) / Math.max(1, n - 1);
      out += `<g><rect x="${x - size}" y="${y - size * 0.7}" width="${size * 2}" height="${size * 1.2}" rx="${size * 0.35}" fill="${col}" stroke="${p.accent}" stroke-width="1.2"/><rect x="${x - size}" y="${y + size * 0.45}" width="${size * 2}" height="${size * 0.35}" rx="2" fill="${darken(col, 0.3)}"/></g>`;
    }
    return out;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900" font-family="${FF}">
  ${defsCommon(p, idp)}
  <defs>
    <linearGradient id="${idp}wall2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${darken(p.deep, 0.15)}"/><stop offset="1" stop-color="${lighten(p.deep, 0.18)}"/></linearGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#${idp}wall2)"/>
  <!-- 地面（俯视透视） -->
  <rect y="300" width="1600" height="600" fill="url(#${idp}floor)"/>
  <g stroke="${lighten(p.floor, 0.25)}" stroke-width="1.2" opacity="0.35">
    <line x1="0" y1="380" x2="1600" y2="380"/><line x1="0" y1="480" x2="1600" y2="480"/><line x1="0" y1="600" x2="1600" y2="600"/><line x1="0" y1="740" x2="1600" y2="740"/><line x1="0" y1="900" x2="1600" y2="900" stroke-width="2"/>
  </g>
  <!-- 主舞台区（远景） -->
  <rect x="250" y="112" width="1100" height="10" rx="3" fill="${darken(p.metal, 0.5)}"/>
  <rect x="268" y="118" width="1064" height="170" rx="6" fill="url(#${idp}panel)" stroke="${p.accent}" stroke-width="3"/>
  <rect x="286" y="136" width="1028" height="134" rx="3" fill="none" stroke="${p.accent}" stroke-width="1.2" opacity="0.7"/>
  <text x="800" y="205" text-anchor="middle" font-family="${FF}" font-size="58" font-weight="800" fill="${p.accent}" letter-spacing="8">${escapeXml(theme.name)}</text>
  <text x="800" y="250" text-anchor="middle" font-family="${FF}" font-size="19" fill="${p.base}" letter-spacing="5" opacity="0.9">${escapeXml(theme.slogan)}</text>
  ${beams(idp, targets)}
  ${trussRig(p, idp, 180, 1420, 56, 38)}
  <polygon points="240,292 1360,292 1432,356 168,356" fill="url(#${idp}stage)" stroke="${p.accent}" stroke-width="1.5"/>
  <rect x="168" y="356" width="1264" height="34" fill="${darken(p.main, 0.45)}"/>
  <rect x="168" y="356" width="1264" height="5" fill="${p.accent}" opacity="0.8"/>
  <!-- 舞台台阶与通道地毯 -->
  <polygon points="716,390 884,390 918,420 682,420" fill="${darken(p.main, 0.3)}" stroke="${p.accent}" stroke-width="1"/>
  <polygon points="744,420 856,420 1040,900 560,900" fill="url(#${idp}carpet)" opacity="0.9"/>
  <polygon points="744,420 560,900 590,900 752,420" fill="${p.accent}" opacity="0.55"/>
  <polygon points="856,420 1040,900 1010,900 848,420" fill="${p.accent}" opacity="0.55"/>
  <!-- 两侧花艺 -->
  ${floral(p, 180, 330, 0.8, 0)}
  ${floral(p, 1420, 330, 0.8, 1)}
  <!-- 嘉宾席阵列（左右两区） -->
  <g>
    ${[476, 536, 600, 672].map((y, ri) => chairRow(y, 4, 330 - ri * 8, 10, 19, p.base)).join('')}
    ${[476, 536, 600, 672].map((y, ri) => chairRow(y, 4, 1590, 1270 + ri * 8, 19, p.base)).join('')}
  </g>
  <!-- 左侧签到区 -->
  <g>
    <rect x="58" y="724" width="204" height="24" rx="4" fill="${p.main}" stroke="${p.accent}" stroke-width="2"/>
    <rect x="70" y="748" width="180" height="86" rx="4" fill="${darken(p.main, 0.2)}" stroke="${p.accent}" stroke-width="2"/>
    <text x="160" y="800" text-anchor="middle" font-family="${FF}" font-size="24" font-weight="700" fill="${p.base}" letter-spacing="2">签到处</text>
    ${floral(p, 250, 700, 0.62, 0)}
  </g>
  <!-- 右侧合影区 -->
  <g>
    <rect x="1252" y="560" width="290" height="250" rx="8" fill="url(#${idp}panel)" stroke="${p.accent}" stroke-width="4"/>
    <rect x="1270" y="578" width="254" height="214" rx="4" fill="${darken(p.main, 0.18)}" stroke="${p.accent}" stroke-width="1.5" opacity="0.85"/>
    <text x="1397" y="668" text-anchor="middle" font-family="${FF}" font-size="40" font-weight="800" fill="${p.accent}" letter-spacing="6">合影区</text>
    <text x="1397" y="708" text-anchor="middle" font-family="${FF}" font-size="16" fill="${p.base}" letter-spacing="4" opacity="0.9">PHOTO AREA</text>
    <rect x="1340" y="742" width="114" height="4" fill="${p.accent}" opacity="0.7"/>
    <line x1="1308" y1="760" x2="1490" y2="760" stroke="${p.base}" stroke-width="1.5" opacity="0.35"/>
    ${floral(p, 1536, 820, 0.7, 1)}
    <ellipse cx="1397" cy="856" rx="170" ry="22" fill="#000" opacity="0.25"/>
  </g>
  <!-- 入口气球柱 -->
  ${[0, 1]
    .map((side) => {
      const cx = side ? 1188 : 470;
      let s = '';
      for (let i = 0; i < 7; i++) {
        const cols = [p.main, p.accent, lighten(p.main, 0.28), p.base];
        const px = cx + Math.sin(i * 2.1 + side) * 20;
        const py = 800 - i * 26;
        s += `<circle cx="${px.toFixed(1)}" cy="${py}" r="22" fill="${cols[i % 4]}" stroke="${darken(cols[i % 4], 0.2)}" stroke-width="1"/><ellipse cx="${(px - 7).toFixed(1)}" cy="${py - 8}" rx="6" ry="4" fill="#fff" opacity="0.35"/>`;
      }
      return `<g>${s}<rect x="${cx - 4}" y="798" width="8" height="86" fill="${darken(p.metal, 0.44)}"/></g>`;
    })
    .join('')}
  <!-- 观众剪影 前景 -->
  ${audienceRow(884, '#07090c', 0.82, 620, 760, 2)}
  ${audienceRow(884, '#07090c', 0.82, 1010, 1150, 2)}
  ${headerBlock(brief, p)}
  ${badgeAndCaption(theme.name)}
</svg>`;
}

export function generateRenderSvg(brief: Brief, region: RenderRegion): string {
  const svg =
    region === 'stage'
      ? renderStageSvg(brief)
      : region === 'entrance'
        ? renderEntranceSvg(brief)
        : renderGroupSvg(brief);
  // 统一 textshadow 滤镜 id（避免各场景里硬编码不一致）
  return svg.replace(/__ID__/g, 'fx');
}

export function regionLabelOf(region: RenderRegion): string {
  return RENDER_REGIONS.find((r) => r.value === region)?.label ?? region;
}

export function regionPromptOf(region: RenderRegion): string {
  return RENDER_REGIONS.find((r) => r.value === region)?.prompt ?? '';
}

/** 构建提示词摘要（预置示意不真正外发，仅用于记录与可追溯） */
export function buildPromptDigest(brief: Brief, region: RenderRegion): string {
  const sm = styleMeta(brief.style);
  const theme = themeOf(brief.style);
  const txt = `[${sm.label}] ${regionPromptOf(region)}；主题「${theme.name}」；${eventTypeLabel(brief.eventType)}；${brief.venueType === 'indoor' ? '室内' : '户外'}；人数 ${brief.headcount}；输出需含右下角"示意 · AI 生成效果图"标识。`;
  return txt.slice(0, 240);
}

export { RENDER_CAPTION };

// ---------------- 示例平面底图（用于演示项目，纯 SVG 蓝图） ----------------
export function buildDemoPlanSvg(tpl: LayoutTemplate): string {
  const W = 1600;
  const H = Math.round((W * tpl.refH) / tpl.refW);
  const ppm = W / tpl.refW;
  const ink = '#1F2B3A';
  const grid = '#D8D3C6';
  const paper = '#F4F1E8';
  const accentBlue = '#1F4E8C';
  const line = (x1: number, y1: number, x2: number, y2: number, extra = '') =>
    `<line x1="${(x1 * ppm).toFixed(1)}" y1="${(y1 * ppm).toFixed(1)}" x2="${(x2 * ppm).toFixed(1)}" y2="${(y2 * ppm).toFixed(1)}" ${extra}/>`;
  let gridSvg = '';
  for (let i = 1; i < tpl.refW; i++) gridSvg += line(i, 0, i, tpl.refH, `stroke="${grid}" stroke-width="1"`);
  for (let j = 1; j < tpl.refH; j++) gridSvg += line(0, j, tpl.refW, j, `stroke="${grid}" stroke-width="1"`);
  // 门洞跟随墙体方向。标签沿场地内侧排版，避开尺寸线。
  const doorsSvg = tpl.doors
    .map((d) => {
      const cx = d.x * ppm,
        cy = d.y * ppm;
      const half = (d.w * ppm) / 2;
      const horizontal = Math.abs(d.angleDeg) < 45;
      const offset = horizontal ? (cy > H / 2 ? -54 : 68) : cx < W / 2 ? -54 : 68;
      return `<g transform="translate(${cx},${cy}) rotate(${d.angleDeg})">
      <rect x="${-half}" y="-32" width="${half * 2}" height="64" fill="${paper}"/>
      <path d="M${-half} -25V25 M${half} -25V25" stroke="${ink}" stroke-width="3"/>
      <text x="0" y="${offset}" text-anchor="middle" font-size="16" fill="${accentBlue}" font-weight="600">门洞 ${d.w}m</text>
    </g>`;
    })
    .join('');
  const wallsSvg = tpl.walls
    .map(
      (w) =>
        `<rect x="${(w.x * ppm).toFixed(1)}" y="${(w.y * ppm).toFixed(1)}" width="${(w.w * ppm).toFixed(1)}" height="${(w.d * ppm).toFixed(1)}" fill="${ink}" opacity="0.82"/><rect x="${(w.x * ppm + 5).toFixed(1)}" y="${(w.y * ppm + 5).toFixed(1)}" width="${(w.w * ppm - 10).toFixed(1)}" height="${(w.d * ppm - 10).toFixed(1)}" fill="none" stroke="${paper}" stroke-width="1.5" opacity="0.6"/>`
    )
    .join('');
  const scaleY = H - 74;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FF}">
  <defs>
    <pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="10" stroke="${ink}" stroke-width="2" opacity="0.18"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="${paper}"/>
  <rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="url(#hatch)" opacity="0.35"/>
  <rect x="26" y="26" width="${W - 52}" height="${H - 52}" fill="${paper}"/>
  ${gridSvg}
  <!-- 会场外轮廓（双线墙） -->
  <rect x="${(0.16 * ppm).toFixed(1)}" y="${(0.16 * ppm).toFixed(1)}" width="${(W - 0.32 * ppm).toFixed(1)}" height="${(H - 0.32 * ppm).toFixed(1)}" fill="none" stroke="${ink}" stroke-width="16" opacity="0.9"/>
  <rect x="${(0.32 * ppm).toFixed(1)}" y="${(0.32 * ppm).toFixed(1)}" width="${(W - 0.64 * ppm).toFixed(1)}" height="${(H - 0.64 * ppm).toFixed(1)}" fill="none" stroke="${ink}" stroke-width="2"/>
  <!-- 轴网与尺寸 -->
  <g stroke="${accentBlue}" stroke-width="2" fill="none" opacity="0.85">
    <line x1="0" y1="${H - 40}" x2="${W}" y2="${H - 40}"/>
    <line x1="0" y1="${H - 50}" x2="0" y2="${H - 30}"/><line x1="${W}" y1="${H - 50}" x2="${W}" y2="${H - 30}"/>
    <polygon points="0,${H - 40} 16,${H - 46} 16,${H - 34}" fill="${accentBlue}"/><polygon points="${W},${H - 40} ${W - 16},${H - 46} ${W - 16},${H - 34}" fill="${accentBlue}"/>
    <text x="${W * 0.68}" y="${H - 52}" text-anchor="middle" font-size="24" font-weight="700" fill="${accentBlue}" stroke="none">${tpl.refW.toFixed(1)} m</text>
    <line x1="${W - 40}" y1="0" x2="${W - 40}" y2="${H}"/>
    <line x1="${W - 50}" y1="0" x2="${W - 30}" y2="0"/><line x1="${W - 50}" y1="${H}" x2="${W - 30}" y2="${H}"/>
    <text x="${W - 54}" y="${H * 0.35}" text-anchor="middle" font-size="24" font-weight="700" fill="${accentBlue}" stroke="none" transform="rotate(-90 ${W - 54} ${H * 0.35})">${tpl.refH.toFixed(1)} m</text>
  </g>
  <!-- 柱网/障碍物与门洞 -->
  ${wallsSvg}
  ${doorsSvg}
  <!-- 图签 -->
  <g>
    <rect x="50" y="50" width="245" height="75" rx="6" fill="${paper}" stroke="${ink}" stroke-width="2"/>
    <rect x="50" y="50" width="7" height="75" fill="${accentBlue}"/>
    <text x="72" y="81" font-size="20" font-weight="700" fill="${ink}">示例平面图 · 非实测</text>
    <text x="72" y="108" font-size="16" fill="${ink}">${tpl.refW} × ${tpl.refH} m　每格 1 m</text>
  </g>
  <!-- 指北针 & 比例尺 -->
  <g transform="translate(${W - 112}, 86)">
    <circle cx="0" cy="0" r="40" fill="${paper}" stroke="${ink}" stroke-width="2"/>
    <polygon points="0,-34 9,4 0,-4 -9,4" fill="${accentBlue}"/>
    <text x="0" y="26" text-anchor="middle" font-size="16" font-weight="700" fill="${ink}">N</text>
  </g>
  <g transform="translate(60, ${scaleY})" opacity="0.9">
    <rect x="0" y="0" width="${ppm}" height="10" fill="${ink}"/><rect x="${ppm}" y="0" width="${ppm}" height="10" fill="none" stroke="${ink}" stroke-width="2"/>
    <text x="0" y="-8" font-size="14" fill="${ink}">0</text><text x="${ppm}" y="-8" font-size="14" fill="${ink}">1</text><text x="${ppm * 2}" y="-8" font-size="14" fill="${ink}">2 m</text>
  </g>
</svg>`;
}

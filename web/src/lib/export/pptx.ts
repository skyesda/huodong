// PPTX 方案书导出（PptxGenJS，纯浏览器生成）
import PptxGenJS from 'pptxgenjs';
import type { ProposalModel } from './model';
import { loadImage } from '../watermark';
import { buildBom, trimNum } from '../bom';
import { versionOf } from '../priceSeed';
import { CATEGORY_LABEL } from '../constants';

const FONT = 'Microsoft YaHei';
const C = {
  navy: '0F1C2E',
  ink: '1F2B3A',
  blue: '1F4E8C',
  orange: 'E0642A',
  paper: 'F7F5EF',
  muted: '6B7789',
  line: 'D9DEE7',
  soft: 'F1F4F8',
  green: '1E7B4D',
  red: 'C6362C',
  gold: 'B7791F',
  white: 'FFFFFF',
};

function imgData(dataUrl: string): string {
  return dataUrl.replace(/^data:image\/[a-zA-Z+]+;base64,/, 'image/png;base64,');
}

async function fitBox(
  dataUrl: string,
  bx: number,
  by: number,
  bw: number,
  bh: number
): Promise<{ x: number; y: number; w: number; h: number }> {
  try {
    const img = await loadImage(dataUrl);
    const iw = img.naturalWidth || img.width || 16;
    const ih = img.naturalHeight || img.height || 9;
    const r = Math.min(bw / iw, bh / ih);
    const w = iw * r;
    const h = ih * r;
    return { x: bx + (bw - w) / 2, y: by + (bh - h) / 2, w, h };
  } catch {
    return { x: bx, y: by, w: bw, h: bh };
  }
}

/** 自动换行：按字符数粗略切分中文长段落 */
function wrapText(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const p = para.trim();
    if (!p) continue;
    if (p.length <= maxChars) {
      out.push(p);
      continue;
    }
    let cur = '';
    for (const ch of p) {
      cur += ch;
      if (cur.length >= maxChars) {
        out.push(cur);
        cur = '';
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}

interface Ctx {
  pptx: any;
  model: ProposalModel;
  page: number;
}

function addLightSlide(ctx: Ctx, title: string, kicker?: string): any {
  const { pptx, model } = ctx;
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.12,
    fill: { color: C.blue },
    line: { color: C.blue, width: 0 },
  });
  slide.addShape(pptx.ShapeType.rect, {
    x: 0.6,
    y: 0.46,
    w: 0.09,
    h: 0.42,
    fill: { color: C.orange },
    line: { color: C.orange, width: 0 },
  });
  slide.addText(title, {
    x: 0.8,
    y: 0.36,
    w: 9.6,
    h: 0.62,
    fontSize: 22,
    bold: true,
    color: C.ink,
    fontFace: FONT,
    align: 'left',
    valign: 'middle',
    margin: 0,
  });
  if (kicker) {
    slide.addText(kicker, {
      x: 8.6,
      y: 0.44,
      w: 4.13,
      h: 0.46,
      fontSize: 9.5,
      color: C.muted,
      fontFace: FONT,
      align: 'right',
      valign: 'middle',
      margin: 0,
    });
  }
  slide.addShape(pptx.ShapeType.line, { x: 0.6, y: 1.08, w: 12.13, h: 0, line: { color: C.line, width: 1 } });
  ctx.page += 1;
  slide.addText(`${model.projectName}    /    活动布置方案    ·    v${model.version}`, {
    x: 0.6,
    y: 7.06,
    w: 9.5,
    h: 0.3,
    fontSize: 8,
    color: C.muted,
    fontFace: FONT,
    align: 'left',
    valign: 'middle',
    margin: 0,
  });
  slide.addText(`示意文件 · 第 ${ctx.page} 页`, {
    x: 11.0,
    y: 7.06,
    w: 1.73,
    h: 0.3,
    fontSize: 8,
    color: C.muted,
    fontFace: FONT,
    align: 'right',
    valign: 'middle',
    margin: 0,
  });
  return slide;
}

function addParagraphSlides(ctx: Ctx, title: string, text: string, kicker: string, maxChars = 44, perSlide = 13): void {
  const lines = wrapText(text, maxChars);
  perSlide = Math.max(1, Math.ceil(lines.length / Math.max(1, Math.ceil(lines.length / perSlide))));
  if (!lines.length) lines.push('—');
  for (let i = 0; i < lines.length; i += perSlide) {
    const chunk = lines.slice(i, i + perSlide);
    const slide = addLightSlide(ctx, i === 0 ? title : `${title}（续）`, kicker);
    slide.addText(
      chunk.map((l) => ({ text: l, options: { breakLine: true } })),
      {
        x: 0.72,
        y: 1.3,
        w: 11.9,
        h: 5.55,
        fontSize: 12.5,
        color: C.ink,
        fontFace: FONT,
        align: 'left',
        valign: 'top',
        lineSpacingMultiple: 1.28,
        margin: 0,
        paraSpaceAfter: 6,
      }
    );
  }
}

function tableSlide(
  ctx: Ctx,
  title: string,
  kicker: string,
  headers: string[],
  rows: string[][],
  colW: number[],
  opts: { fontSize?: number; rightCols?: number[]; note?: string } = {}
): void {
  const fs = opts.fontSize ?? 9;
  const rightCols = opts.rightCols ?? [];
  const totalW = colW.reduce((a, b) => a + b, 0);
  const limit = headers.includes('材质/说明') ? 8 : headers.includes('物料编码') ? 12 : 10;
  const capacity = Math.max(1, Math.ceil(rows.length / Math.max(1, Math.ceil(rows.length / limit))));
  for (let start = 0; start < rows.length; start += capacity) {
    const chunk = rows.slice(start, start + capacity);
    const slide = addLightSlide(ctx, start === 0 ? title : `${title}（续）`, kicker);
    const head = headers.map((h, i) => ({
      text: h,
      options: { bold: true, color: C.white, fill: { color: C.blue }, align: rightCols.includes(i) ? 'right' : 'left' },
    }));
    const body = chunk.map((r, ri) =>
      r.map((c, ci) => ({
        text: c,
        options: {
          color: C.ink,
          fill: { color: ri % 2 ? C.soft : C.white },
          align: rightCols.includes(ci) ? 'right' : 'left',
        },
      }))
    );
    slide.addTable([head, ...body], {
      x: 0.6,
      y: 1.26,
      w: totalW,
      colW,
      fontFace: FONT,
      fontSize: fs,
      border: { type: 'solid', pt: 0.6, color: C.line },
      rowH: Math.min(0.52, 4.92 / (capacity + 1)),
      valign: 'middle',
      margin: [2, 4, 2, 4],
      autoPage: false,
    });
    if (opts.note) {
      slide.addText(opts.note, {
        x: 0.6,
        y: 6.72,
        w: 12.13,
        h: 0.26,
        fontSize: 8,
        color: C.muted,
        fontFace: FONT,
        align: 'left',
        valign: 'middle',
        margin: 0,
      });
    }
  }
}

export async function buildProposalPptx(model: ProposalModel): Promise<Blob> {
  const pptx: any = new PptxGenJS();
  pptx.defineLayout({ name: 'ED_16X9', width: 13.333, height: 7.5 });
  pptx.layout = 'ED_16X9';
  pptx.author = '布置快案 EventDraft';
  pptx.company = '布置快案';
  pptx.title = `方案书_${model.projectName}_${model.fileDate}_v${model.version}`;
  pptx.subject = '活动布置方案书（AI 示意，含标识）';
  const ctx: Ctx = { pptx, model, page: 0 };

  // ---------- 封面 ----------
  const cover = pptx.addSlide();
  cover.background = { color: C.navy };
  const hero =
    model.renders.find((v) => v.regionLabel.includes('逛展')) ??
    model.renders.find((v) => v.regionLabel.includes('观众')) ??
    model.renders.find((v) => v.region === 'scene');
  if (hero) {
    const gold = 'F3CA91';
    cover.background = { color: '13232E' };
    const label = (
      s: string,
      x: number,
      y: number,
      w: number,
      h: number,
      size: number,
      color = C.white,
      bold = false
    ) => {
      cover.addText(s, {
        x,
        y,
        w,
        h,
        fontSize: size,
        fontFace: FONT,
        color,
        bold,
        margin: 0,
        fit: 'shrink',
        valign: 'middle',
        align: 'left',
      });
    };
    label('活动布置方案', 0.62, 0.58, 4.0, 0.37, 14, gold, true);
    label([model.venueLabel, model.eventLabel].join('   /   '), 0.62, 1.07, 4, 0.34, 11, 'B7C6CA');
    cover.addShape(pptx.ShapeType.rect, {
      x: 0.62,
      y: 1.89,
      w: 0.62,
      h: 0.04,
      fill: { color: gold },
      line: { transparency: 100 },
    });
    const [heading, ...tagline] = model.themeTitle.split(' · ');
    label(heading, 0.62, 2.22, 3.85, 1.7, heading.length > 13 ? 24 : 31, C.white, true);
    label(tagline.join(' · '), 0.64, 4.02, 3.85, 0.78, 14, gold);
    label(
      [model.dateText !== '待定' ? model.dateText : '', '约 ' + model.headcount + ' 人']
        .filter(Boolean)
        .join('    /    '),
      0.64,
      5.57,
      3.95,
      0.4,
      12,
      'D7E3E8'
    );
    cover.addImage({ data: imgData(hero.pngDataUrl), x: 4.73, y: 1.23, w: 8.32, h: 4.68 });
    label(model.projectName, 0.62, 6.57, 9.16, 0.36, 10, 'A3BBC4');
    label('示意 · AI 生成效果图', 10.67, 6.57, 2.45, 0.36, 10, 'CCDFE6');
  } else {
    cover.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 0.22,
      h: 7.5,
      fill: { color: C.orange },
      line: { color: C.orange, width: 0 },
    });
    cover.addShape(pptx.ShapeType.rect, {
      x: 9.6,
      y: -1.4,
      w: 5.4,
      h: 5.4,
      fill: { color: C.blue, transparency: 55 },
      line: { color: C.blue, width: 0 },
      rotate: 18,
    });
    cover.addShape(pptx.ShapeType.rect, {
      x: 10.6,
      y: 3.6,
      w: 4.4,
      h: 4.4,
      fill: { color: C.orange, transparency: 82 },
      line: { color: C.orange, width: 0 },
      rotate: -12,
    });
    cover.addText('布置快案 EventDraft ｜ 活动布置方案书', {
      x: 0.9,
      y: 0.72,
      w: 8.4,
      h: 0.4,
      fontSize: 13,
      color: '9FB3CC',
      fontFace: FONT,
      align: 'left',
      margin: 0,
      charSpacing: 1,
    });
    cover.addShape(pptx.ShapeType.rect, {
      x: 0.92,
      y: 1.9,
      w: 1.1,
      h: 0.08,
      fill: { color: C.orange },
      line: { color: C.orange, width: 0 },
    });
    cover.addText(model.projectName, {
      x: 0.9,
      y: 2.12,
      w: 11.6,
      h: 1.1,
      fontSize: 36,
      bold: true,
      color: C.white,
      fontFace: FONT,
      align: 'left',
      valign: 'middle',
      margin: 0,
    });
    cover.addText(model.themeTitle, {
      x: 0.9,
      y: 3.28,
      w: 11.6,
      h: 0.55,
      fontSize: 18,
      color: 'FFB38A',
      fontFace: FONT,
      align: 'left',
      valign: 'middle',
      margin: 0,
    });
    cover.addText(
      [
        {
          text: `客户：${model.clientName}　｜　活动：${model.eventLabel}（${model.venueLabel}）　｜　日期：${model.dateText}`,
          options: { breakLine: true },
        },
        {
          text: `规模：约 ${model.headcount} 人　｜　风格：${model.styleLabel}　｜　预算：${model.budgetText}`,
          options: { breakLine: true },
        },
        {
          text: `版本：v${model.version}　｜　导出日期：${model.fileDate}　｜　价格表：${model.priceTable.name} V${model.priceTableVersion}　｜　对账：${model.quote.reconcile.status === 'PASS' ? '通过' : '待修正'}`,
          options: { breakLine: true },
        },
      ],
      {
        x: 0.9,
        y: 4.15,
        w: 11.4,
        h: 1.25,
        fontSize: 11.5,
        color: 'D5DEEA',
        fontFace: FONT,
        align: 'left',
        valign: 'top',
        lineSpacingMultiple: 1.35,
        margin: 0,
      }
    );
    cover.addShape(pptx.ShapeType.roundRect, {
      x: 0.9,
      y: 5.72,
      w: 4.55,
      h: 0.56,
      rectRadius: 0.1,
      fill: { color: C.orange },
      line: { color: C.orange, width: 0 },
    });
    cover.addText('示意 · AI 生成效果图', {
      x: 0.9,
      y: 5.72,
      w: 4.55,
      h: 0.56,
      fontSize: 14,
      bold: true,
      color: C.white,
      fontFace: FONT,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });
    cover.addText('本方案书中的效果图均为 AI 生成示意，不构成对实物材质与现场效果的承诺。', {
      x: 0.9,
      y: 6.45,
      w: 11.5,
      h: 0.36,
      fontSize: 9.5,
      color: '9FB3CC',
      fontFace: FONT,
      align: 'left',
      margin: 0,
    });
  }
  // ---------- 需求理解 ----------
  const overview = model.renders.find((v) => v.regionLabel.includes('全景'));
  if (overview && model.sections.understanding.length <= 320) {
    const slide = addLightSlide(ctx, '01 活动概览', model.eventLabel + ' · ' + model.venueLabel);
    slide.addImage({ data: imgData(overview.pngDataUrl), x: 0.6, y: 1.58, w: 7.12, h: 4.005 });
    slide.addText('全景示意    /    按当前场地与布置点位绘制', {
      x: 0.6,
      y: 5.73,
      w: 7.0,
      h: 0.36,
      fontFace: FONT,
      fontSize: 10,
      margin: 0,
      color: C.muted,
    });
    const summary = [
      ['预计到场', model.headcount + ' 人'],
      ['功能分区', new Set(model.project.points.map((p) => p.zone)).size + ' 个'],
      ['布置点位', model.project.points.length + ' 处'],
    ];
    summary.forEach(([name, v], i) => {
      const x = 8.14 + i * 1.58;
      slide.addText(name, { x, y: 1.61, w: 1.5, h: 0.36, color: C.muted, fontSize: 10, margin: 0, fontFace: FONT });
      slide.addText(v, {
        x,
        y: 2.06,
        w: 1.5,
        h: 0.53,
        color: C.blue,
        fontSize: 19,
        bold: true,
        margin: 0,
        fontFace: FONT,
        fit: 'shrink',
      });
    });
    slide.addShape(pptx.ShapeType.line, { x: 8.14, y: 2.81, w: 4.55, h: 0, line: { color: C.line, width: 1 } });
    slide.addText(model.sections.understanding.trim(), {
      x: 8.14,
      y: 3.08,
      w: 4.48,
      h: 3.6,
      fontFace: FONT,
      fontSize: 12,
      color: C.ink,
      margin: 0,
      paraSpaceAfter: 10,
      fit: 'shrink',
      valign: 'top',
    });
  } else
    addParagraphSlides(
      ctx,
      '01 需求理解',
      model.sections.understanding,
      `${model.eventLabel} · ${model.venueLabel}`,
      46,
      12
    );

  // ---------- 创意主题 + 色板 ----------
  {
    const slide = addLightSlide(ctx, '02 创意主题与视觉调性', `${model.styleLabel} · ${model.themeName}`);
    slide.addText(model.themeTitle, {
      x: 0.72,
      y: 1.24,
      w: 11.8,
      h: 0.6,
      fontSize: 20,
      bold: true,
      color: C.blue,
      fontFace: FONT,
      align: 'left',
      valign: 'middle',
      margin: 0,
    });
    const lines = wrapText(model.sections.theme, 46).slice(0, 11);
    slide.addText(
      lines.map((l) => ({ text: l, options: { breakLine: true } })),
      {
        x: 0.72,
        y: 1.95,
        w: 8.4,
        h: 4.6,
        fontSize: 12,
        color: C.ink,
        fontFace: FONT,
        align: 'left',
        valign: 'top',
        lineSpacingMultiple: 1.3,
        margin: 0,
        paraSpaceAfter: 5,
      }
    );
    // 右侧色板
    const sw = [model.palette[0], model.palette[1], model.palette[2]];
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 9.45,
      y: 1.95,
      w: 3.28,
      h: 4.5,
      rectRadius: 0.08,
      fill: { color: C.paper },
      line: { color: C.line, width: 1 },
    });
    slide.addText('色彩体系', {
      x: 9.7,
      y: 2.12,
      w: 2.8,
      h: 0.36,
      fontSize: 13,
      bold: true,
      color: C.ink,
      fontFace: FONT,
      margin: 0,
    });
    sw.forEach((c, i) => {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 9.7,
        y: 2.62 + i * 1.06,
        w: 0.82,
        h: 0.82,
        rectRadius: 0.08,
        fill: { color: c.replace('#', '') },
        line: { color: C.line, width: 0.5 },
      });
      slide.addText([`主色 / 辅助色 / 底色`.split(' / ')[i], `#${c.replace('#', '').toUpperCase()}`].join('  '), {
        x: 10.66,
        y: 2.62 + i * 1.06,
        w: 1.95,
        h: 0.82,
        fontSize: 10.5,
        color: C.ink,
        fontFace: FONT,
        valign: 'middle',
        margin: 0,
      });
    });
    slide.addText(`AI 效果图标识：右下角 "${model.watermarkText}"`, {
      x: 9.7,
      y: 5.86,
      w: 2.85,
      h: 0.42,
      fontSize: 8.5,
      color: C.muted,
      fontFace: FONT,
      valign: 'middle',
      margin: 0,
    });
  }

  // ---------- 空间规划与动线 ----------
  addParagraphSlides(ctx, '03 空间规划与人流动线', model.sections.zones, '区域 / 动线', 46, 13);

  // ---------- 点位清单 ----------
  {
    const rows = model.project.points
      .slice()
      .sort((a, b) => a.zOrder - b.zOrder)
      .map((p, i) => [
        String(i + 1),
        p.name,
        p.zone,
        `${trimNum(p.spec.w)}×${trimNum(p.spec.d)}×${trimNum(p.spec.h)}m`,
        String(p.qty),
        p.materialSku,
        `${trimNum(p.x)}, ${trimNum(p.y)}`,
      ]);
    tableSlide(
      ctx,
      '04 点位清单',
      `${rows.length} 个点位`,
      ['序号', '点位名称', '所属区域', '规格 W×D×H', '数量', '物料编码', '中心 X, Y（米）'],
      rows,
      [0.55, 2.5, 1.75, 2.0, 0.7, 2.1, 2.53],
      { fontSize: 9, rightCols: [0, 4] }
    );
  }

  // ---------- 点位图 ----------
  {
    const slide = addLightSlide(ctx, '05 点位图 · 空间落位', `共 ${model.project.points.length} 个点位 · 示意`);
    const box = await fitBox(model.layoutPng, 0.6, 1.26, 12.13, 5.55);
    slide.addShape(pptx.ShapeType.rect, {
      x: box.x - 0.03,
      y: box.y - 0.03,
      w: box.w + 0.06,
      h: box.h + 0.06,
      fill: { color: C.paper },
      line: { color: C.line, width: 1 },
    });
    slide.addImage({ data: imgData(model.layoutPng), x: box.x, y: box.y, w: box.w, h: box.h });
    slide.addText('点位图为示意，尺寸以现场复核为准；图中标注"门洞缓冲 / 通道净宽 / 墙体"为校验约束。', {
      x: 0.6,
      y: 6.82,
      w: 12.1,
      h: 0.22,
      fontSize: 8,
      color: C.muted,
      fontFace: FONT,
      margin: 0,
    });
  }

  // ---------- 效果图 ----------
  const renderTitles: Record<string, string> = {
    stage: '主舞台效果示意',
    entrance: '入口与签到区效果示意',
    group: '合影与整体效果示意',
  };
  for (let i = 0; i < model.renders.length; i++) {
    const r = model.renders[i];
    const slide = addLightSlide(
      ctx,
      `${String(6 + i).padStart(2, '0')} ${r.region === 'scene' ? r.regionLabel : '风格参考 · ' + (renderTitles[r.region] ?? r.regionLabel)}`,
      '示意 · AI 生成效果图'
    );
    const box = await fitBox(r.pngDataUrl, 0.6, 1.24, 12.13, 5.42);
    slide.addShape(pptx.ShapeType.rect, {
      x: box.x - 0.03,
      y: box.y - 0.03,
      w: box.w + 0.06,
      h: box.h + 0.06,
      fill: { color: C.paper },
      line: { color: C.line, width: 1 },
    });
    slide.addImage({ data: imgData(r.pngDataUrl), x: box.x, y: box.y, w: box.w, h: box.h });
    slide.addText(
      [
        {
          text:
            r.region === 'scene'
              ? '按本方案点位渲染，尺寸和材质以现场复核为准。'
              : '配色和造型参考，实际布局以点位图为准。',
          options: { breakLine: true, bold: true, color: C.orange },
        },
        { text: r.caption, options: { breakLine: true } },
      ],
      { x: 0.6, y: 6.72, w: 12.1, h: 0.42, fontSize: 8.5, color: C.muted, fontFace: FONT, margin: 0, valign: 'middle' }
    );
  }
  if (!model.renders.length) {
    const slide = addLightSlide(ctx, '06 效果图', '示意 · AI 生成效果图');
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 1.6,
      y: 2.1,
      w: 10.1,
      h: 3.4,
      rectRadius: 0.12,
      fill: { color: C.paper },
      line: { color: C.line, width: 1 },
    });
    slide.addText('本版本尚未生成效果图。\n', {
      x: 1.9,
      y: 2.4,
      w: 9.5,
      h: 2.8,
      fontSize: 14,
      color: C.muted,
      fontFace: FONT,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });
  }

  // ---------- 物料清单 BOM ----------
  {
    const ver = versionOf(model.priceTable, model.priceTableVersion);
    const bomRows = buildBom(model.project.points, ver, model.project.bomRemarks);
    const rows = bomRows.map((b) => [b.no, b.sku, b.name, b.specText, b.material, b.unit, b.qty, b.remark || '—']);
    tableSlide(
      ctx,
      '物料清单',
      `共 ${rows.length} 项`,
      ['序号', '物料编码', '名称', '规格', '材质/说明', '单位', '数量', '备注'],
      rows,
      [0.6, 1.55, 2.1, 1.65, 2.35, 0.75, 0.95, 2.18],
      { fontSize: 8.5, rightCols: [0, 6] }
    );
    const slide = addLightSlide(ctx, '物料清单 · 汇总说明', `共 ${model.quote.reconcile.bomCount} 项`);
    slide.addText(
      [
        {
          text: `物料 ${model.quote.reconcile.materialLineCount} 项，人工 ${model.quote.reconcile.laborCount} 项，运输 ${model.quote.reconcile.transportCount} 项。`,
          options: { breakLine: true },
        },
        {
          text: '面积按清单标明的宽×深或宽×高计算。桁架立柱取高，其他杆件取宽。以上均乘以件数。',
          options: { breakLine: true },
        },
        {
          text:
            model.quote.reconcile.status === 'PASS'
              ? '物料数量及金额已与报价单核对。'
              : `对账结果：未通过（${model.quote.reconcile.diffs.length} 处差异），请先在报价单中修正后再对外发送。`,
          options: { breakLine: true, color: model.quote.reconcile.status === 'PASS' ? C.green : C.red },
        },
      ],
      {
        x: 0.72,
        y: 1.4,
        w: 11.9,
        h: 4.6,
        fontSize: 13,
        color: C.ink,
        fontFace: FONT,
        lineSpacingMultiple: 1.35,
        margin: 0,
        paraSpaceAfter: 8,
      }
    );
  }

  // ---------- 报价单 ----------
  {
    const q = model.quote;
    const rows = q.lines.map((l) => [
      String(l.no),
      CATEGORY_LABEL[l.group],
      l.sku,
      l.name,
      l.specText,
      `${l.unit}`,
      l.qty,
      l.unitPrice,
      l.subtotal,
    ]);
    tableSlide(
      ctx,
      '报价单 · 明细',
      `人民币（元） · 税率 ${model.taxRatePct}`,
      ['序号', '分组', '编码', '名称', '规格', '单位', '数量', '未税单价', '小计'],
      rows,
      [0.6, 0.9, 1.58, 2.28, 1.88, 0.7, 0.94, 1.55, 1.7],
      { fontSize: 8.5, rightCols: [0, 6, 7, 8] }
    );
    const slide = addLightSlide(ctx, '报价单 · 汇总', `含税报价 · 税率 ${model.taxRatePct}`);
    const sumRows: string[][] = [
      ['未税小计', `¥${q.summary.subtotalExcl}`],
      [`折扣（${model.discountText}）`, `- ¥${q.summary.discountAmt}`],
      ['折后未税', `¥${q.summary.netExcl}`],
      [`税额（${model.taxRatePct}）`, `¥${q.summary.taxAmt}`],
      ['价税合计', `¥${q.summary.total}`],
    ];
    slide.addTable(
      [
        [
          { text: '项目', options: { bold: true, color: C.white, fill: { color: C.blue } } },
          { text: '金额（人民币）', options: { bold: true, color: C.white, fill: { color: C.blue }, align: 'right' } },
        ],
        ...sumRows.map((r, i) => [
          {
            text: r[0],
            options: { color: C.ink, fill: { color: i === 4 ? 'FDEFE7' : i % 2 ? C.soft : C.white }, bold: i === 4 },
          },
          {
            text: r[1],
            options: {
              color: i === 4 ? C.orange : C.ink,
              fill: { color: i === 4 ? 'FDEFE7' : i % 2 ? C.soft : C.white },
              bold: i === 4,
              align: 'right',
            },
          },
        ]),
      ],
      {
        x: 0.72,
        y: 1.4,
        w: 6.35,
        colW: [3.55, 2.8],
        fontFace: FONT,
        fontSize: 12,
        border: { type: 'solid', pt: 0.6, color: C.line },
        rowH: 0.42,
        margin: [3, 6, 3, 6],
        valign: 'middle',
      }
    );
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 7.3,
      y: 1.4,
      w: 5.43,
      h: 2.62,
      rectRadius: 0.08,
      fill: { color: C.paper },
      line: { color: C.line, width: 1 },
    });
    slide.addText('价税合计（大写）', {
      x: 7.52,
      y: 1.56,
      w: 4.9,
      h: 0.32,
      fontSize: 10.5,
      color: C.muted,
      fontFace: FONT,
      margin: 0,
    });
    slide.addText(q.summary.totalUpper, {
      x: 7.52,
      y: 1.92,
      w: 5.02,
      h: 0.9,
      fontSize: 19,
      bold: true,
      color: C.ink,
      fontFace: FONT,
      margin: 0,
      valign: 'middle',
    });
    slide.addText(`小写：¥${q.summary.total}`, {
      x: 7.52,
      y: 2.9,
      w: 4.95,
      h: 0.38,
      fontSize: 14,
      bold: true,
      color: C.orange,
      fontFace: FONT,
      margin: 0,
    });
    if (!model.clientCopy)
      slide.addText(
        `预算上限：${model.budgetText}${model.budget.hasBudget ? (model.budget.over ? ` ｜ 超支 ¥${model.budget.overAmount}（超出 ${model.budget.overPct}%）` : ' ｜ 未超支') : ''}`,
        {
          x: 7.52,
          y: 3.36,
          w: 4.95,
          h: 0.5,
          fontSize: 9.5,
          color: model.budget.over ? C.red : C.muted,
          fontFace: FONT,
          margin: 0,
        }
      );
    slide.addText(
      [
        { text: '分组小计：', options: { bold: true, color: C.ink, breakLine: true } },
        ...Object.entries(q.summary.groupSubtotals).map(([g, v]) => ({
          text: `${CATEGORY_LABEL[g as keyof typeof CATEGORY_LABEL]}  ¥${v}`,
          options: { breakLine: true, color: C.ink },
        })),
      ],
      { x: 0.72, y: 4.28, w: 5.6, h: 1.9, fontSize: 11.5, fontFace: FONT, margin: 0, lineSpacingMultiple: 1.3 }
    );
    slide.addText(
      [
        { text: '报价说明：', options: { bold: true, color: C.ink, breakLine: true } },
        { text: `1）明细单价为未税价，按 ${model.taxRatePct} 计算税额。`, options: { breakLine: true } },
        { text: '2）费用包含物料、人工和运输。折扣按未税合计计算，金额四舍五入至分。', options: { breakLine: true } },
        {
          text: '3）本报价为布置执行估算，不含场地租金、审批报备及超时进场费用；最终以双方确认的物料与现场复核尺寸为准。',
          options: { breakLine: true },
        },
      ],
      {
        x: 7.3,
        y: 4.28,
        w: 5.43,
        h: 2.2,
        fontSize: 9,
        color: C.muted,
        fontFace: FONT,
        margin: 0,
        lineSpacingMultiple: 1.25,
        paraSpaceAfter: 3,
      }
    );
  }

  // ---------- 计算过程与对账 ----------
  if (!model.clientCopy) {
    const slide = addLightSlide(
      ctx,
      '计算过程与对账校验',
      `对账状态：${model.quote.reconcile.status === 'PASS' ? '通过' : '未通过'}`
    );
    slide.addText(
      model.calcSteps.map((s) => ({
        text: `${s.no}. ${s.label}：${s.formula} = ${s.result}${s.note ? `（${s.note}）` : ''}`,
        options: { breakLine: true },
      })),
      {
        x: 0.72,
        y: 1.32,
        w: 11.9,
        h: 3.2,
        fontSize: 11,
        color: C.ink,
        fontFace: FONT,
        lineSpacingMultiple: 1.3,
        margin: 0,
        paraSpaceAfter: 4,
      }
    );
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.72,
      y: 4.62,
      w: 11.9,
      h: 2.05,
      rectRadius: 0.08,
      fill: { color: model.quote.reconcile.status === 'PASS' ? 'EAF5EE' : 'FBEAE8' },
      line: { color: model.quote.reconcile.status === 'PASS' ? C.green : C.red, width: 1 },
    });
    slide.addText(
      model.quote.reconcile.status === 'PASS'
        ? `已核对 ${model.quote.reconcile.bomCount} 项物料、${model.quote.reconcile.laborCount} 项人工和 ${model.quote.reconcile.transportCount} 项运输费用。`
        : `对账未通过（${model.quote.reconcile.diffs.length} 处差异）：\n` +
            model.quote.reconcile.diffs.map((d) => `[${d.code}] ${d.message}`).join('\n'),
      {
        x: 0.95,
        y: 4.78,
        w: 11.45,
        h: 1.75,
        fontSize: 10.5,
        color: C.ink,
        fontFace: FONT,
        margin: 0,
        valign: 'middle',
        lineSpacingMultiple: 1.25,
      }
    );
  }

  // ---------- 搭建与合规说明 ----------
  addParagraphSlides(ctx, '搭建执行与合规说明', model.sections.craft, '工艺 / 安全 / 合规', 46, 12);

  // ---------- 结尾页 ----------
  {
    const slide = pptx.addSlide();
    slide.background = { color: C.navy };
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 0.22,
      h: 7.5,
      fill: { color: C.orange },
      line: { color: C.orange, width: 0 },
    });
    slide.addText('下一步确认', {
      x: 0.9,
      y: 1.0,
      w: 11.5,
      h: 0.45,
      fontSize: 14,
      color: 'FFB38A',
      fontFace: FONT,
      margin: 0,
      charSpacing: 2,
    });
    slide.addText(model.themeTitle, {
      x: 0.9,
      y: 1.62,
      w: 11.6,
      h: 1.0,
      fontSize: 32,
      bold: true,
      color: C.white,
      fontFace: FONT,
      valign: 'middle',
      margin: 0,
    });
    slide.addText(
      model.clientCopy
        ? [
            { text: '请确认主视觉文字、功能分区和物料数量。', options: { breakLine: true } },
            { text: '进场前，由双方复核现场尺寸、用电条件及装卸时间。', options: { breakLine: true } },
          ]
        : [
            {
              text: `方案版本：v${model.version}　｜　导出时间：${new Date(model.exportedAt).toLocaleString('zh-CN')}`,
              options: { breakLine: true },
            },
            {
              text: `价格表：${model.priceTable.name} V${model.priceTableVersion}（税率 ${model.taxRatePct} 跟随价格表）　｜　对账：${model.quote.reconcile.status === 'PASS' ? '通过' : '待确认'}`,
              options: { breakLine: true },
            },
          ],
      {
        x: 0.9,
        y: 2.95,
        w: 11.5,
        h: 1.35,
        fontSize: 11.5,
        color: 'D5DEEA',
        fontFace: FONT,
        margin: 0,
        lineSpacingMultiple: 1.35,
        paraSpaceAfter: 4,
      }
    );
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.9,
      y: 4.72,
      w: 5.0,
      h: 0.56,
      rectRadius: 0.1,
      fill: { color: C.orange },
      line: { color: C.orange, width: 0 },
    });
    slide.addText('示意 · AI 生成效果图', {
      x: 0.9,
      y: 4.72,
      w: 5.0,
      h: 0.56,
      fontSize: 14,
      bold: true,
      color: C.white,
      fontFace: FONT,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });
    slide.addText('效果图用于确认空间布局、配色与氛围。尺寸、材料和实际照明效果以现场复核为准。', {
      x: 0.9,
      y: 5.5,
      w: 11.5,
      h: 0.72,
      fontSize: 9.5,
      color: '9FB3CC',
      fontFace: FONT,
      margin: 0,
      lineSpacingMultiple: 1.3,
    });
  }

  const out = await pptx.write({ outputType: 'blob' });
  if (out instanceof Blob) return out;
  if (out instanceof ArrayBuffer)
    return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  throw new Error('PPTX 生成失败：未返回二进制数据');
}

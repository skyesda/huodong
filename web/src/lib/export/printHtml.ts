// 浏览器打印视图（方案书 PDF 回退：打开打印对话框 → 另存为 PDF）
import type { ProposalModel } from './model';
import { exportedAtText, reconcileSummaryText } from './model';
import { buildBom } from '../bom';
import { versionOf } from '../priceSeed';
import { CATEGORY_LABEL } from '../constants';

function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function paraHtml(text: string): string {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `<p>${esc(l)}</p>`)
    .join('');
}

function trimNum(n: number): string {
  return Number(n.toFixed(3)).toString();
}

export function buildPrintHtml(model: ProposalModel): string {
  const q = model.quote;
  const ver = versionOf(model.priceTable, model.priceTableVersion);
  const bom = buildBom(model.project.points, ver, model.project.bomRemarks);
  const sortedPoints = model.project.points.slice().sort((a, b) => a.zOrder - b.zOrder);
  const renderTitles: Record<string, string> = {
    stage: '主舞台效果示意',
    entrance: '入口与签到区效果示意',
    group: '合影与整体效果示意',
  };

  const renderPages = model.renders
    .map(
      (r, i) => `
  <section class="sheet">
    <header class="ph"><div><span class="kick">${String(6 + i).padStart(2, '0')}</span><h2>${r.region === 'scene' ? '' : '风格参考 · '}${esc(renderTitles[r.region] ?? r.regionLabel)}</h2></div><span class="tag">示意 · AI 生成效果图</span></header>
    <div class="figure"><img src="${r.pngDataUrl}" alt="${esc(r.regionLabel)} 效果示意（AI 生成）" /></div>
    <p class="cap"><b>${esc(r.regionLabel)} ｜ ${esc(r.caption)}</b></p>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>`
    )
    .join('');

  const noRenderPage = model.renders.length
    ? ''
    : `
  <section class="sheet">
    <header class="ph"><div><span class="kick">06</span><h2>效果图</h2></div><span class="tag">示意 · AI 生成效果图</span></header>
    <div class="empty">当前方案暂无效果图。</div>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>`;

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" /><title>方案书_${esc(model.projectName)}_${model.fileDate}_v${model.version}</title>
<style>
  :root{--ink:#1F2B3A;--navy:#0F1C2E;--blue:#1F4E8C;--orange:#E0642A;--muted:#6B7789;--line:#D9DEE7;--paper:#F7F5EF;--soft:#F1F4F8;}
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;background:#E9EDF2;color:var(--ink);font-family:"Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif;font-size:10.5pt;line-height:1.7;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .toolbar{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:12px;padding:12px 22px;background:var(--navy);color:#fff;}
  .toolbar b{font-size:13px;letter-spacing:.04em}
  .toolbar span{font-size:12px;color:#9FB3CC;flex:1}
  .toolbar button{border:0;border-radius:8px;padding:8px 16px;font-size:13px;cursor:pointer;font-family:inherit}
  .toolbar .primary{background:var(--orange);color:#fff;font-weight:700}
  .toolbar .ghost{background:rgba(255,255,255,.14);color:#fff}
  .tip{margin:14px auto 0;max-width:210mm;padding:10px 14px;border:1px dashed #C9A227;background:#FFF9E8;color:#7A5B00;font-size:9pt;border-radius:6px}
  .sheet{width:210mm;min-height:297mm;margin:14px auto;padding:16mm 15mm 14mm;background:#fff;position:relative;box-shadow:0 6px 24px rgba(15,28,46,.12);display:flex;flex-direction:column;}
  .ph{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1.5px solid var(--ink);padding-bottom:8px;margin-bottom:12px}
  .ph .kick{display:inline-block;background:var(--blue);color:#fff;font-size:8pt;padding:1px 7px;border-radius:3px;letter-spacing:.08em;margin-right:8px}
  .ph h2{display:inline;margin:0;font-family:"Noto Serif SC","SimSun",serif;font-size:19pt;font-weight:800;letter-spacing:.02em}
  .tag{background:var(--orange);color:#fff;font-size:8.5pt;font-weight:700;padding:3px 10px;border-radius:4px;white-space:nowrap}
  .pf{display:flex;justify-content:space-between;margin-top:auto;padding-top:8px;border-top:1px solid var(--line);font-size:7.5pt;color:var(--muted)}
  h3{font-family:"Noto Serif SC","SimSun",serif;font-size:12pt;margin:12px 0 4px}
  p{margin:0 0 6px}
  .body{flex:1;font-size:10.5pt}
  .body p{margin:0 0 7px;text-align:justify}
  .tiny{font-size:7.5pt;color:var(--muted);line-height:1.55}
  .cap{font-size:8.5pt;color:var(--ink);margin-top:8px}
  table{width:100%;border-collapse:collapse;font-size:8.5pt}
  th{background:var(--blue);color:#fff;font-weight:700;text-align:left;padding:5px 6px;border:1px solid var(--blue)}
  td{padding:4px 6px;border:1px solid var(--line);vertical-align:top}
  tr:nth-child(even) td{background:var(--soft)}
  .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .cover{background:var(--navy);color:#fff;justify-content:center;overflow:hidden}
  .cover .bar{position:absolute;left:0;top:0;bottom:0;width:9px;background:var(--orange)}
  .cover .ring{position:absolute;right:-90px;top:-70px;width:360px;height:360px;border-radius:50%;background:rgba(31,78,140,.55)}
  .cover .ring2{position:absolute;right:-70px;bottom:-90px;width:280px;height:280px;border-radius:50%;background:rgba(224,100,42,.16)}
  .cover .brand{font-size:10pt;letter-spacing:.14em;color:#9FB3CC;margin-bottom:26px;position:relative}
  .cover h1{font-family:"Noto Serif SC","SimSun",serif;font-size:31pt;line-height:1.28;margin:0 0 12px;position:relative;letter-spacing:.02em}
  .cover .theme{font-size:14pt;color:#FFB38A;margin-bottom:30px;position:relative}
  .cover .meta{font-size:9.5pt;color:#D5DEEA;line-height:2;position:relative}
  .cover .badge{display:inline-block;margin-top:34px;background:var(--orange);color:#fff;font-weight:800;font-size:12pt;padding:9px 22px;border-radius:6px;position:relative}
  .cover .dis{font-size:8.5pt;color:#9FB3CC;margin-top:14px;position:relative}
  .figure{flex:1;display:flex;align-items:center;justify-content:center;background:var(--paper);border:1px solid var(--line);border-radius:4px;padding:6px;min-height:150mm}
  .figure img{max-width:100%;max-height:158mm;display:block}
  .empty{border:1px dashed var(--line);background:var(--paper);border-radius:8px;padding:50px 30px;text-align:center;color:var(--muted);margin-top:30px}
  .sum{display:flex;gap:14px;margin-top:10px}
  .sum .box{flex:1;border:1px solid var(--line);border-radius:6px;padding:10px 14px;background:var(--paper)}
  .sum .box .lb{font-size:8pt;color:var(--muted)}
  .sum .box .val{font-size:15pt;font-weight:800;font-variant-numeric:tabular-nums}
  .sum .box.hot{border-color:var(--orange);background:#FDEFE7}
  .sum .box.hot .val{color:var(--orange)}
  .rec{border-radius:6px;padding:10px 14px;font-size:9pt;margin-top:12px}
  .rec.pass{background:#EAF5EE;border:1px solid #1E7B4D;color:#14532d}
  .rec.fail{background:#FBEAE8;border:1px solid #C6362C;color:#7f1d1d}
  .upper{margin-top:10px;font-size:12pt;font-weight:800;border:1px solid var(--line);border-left:4px solid var(--orange);padding:8px 12px;background:var(--paper)}
  .sw{display:flex;gap:10px;margin-top:12px}
  .sw div{flex:1;border:1px solid var(--line);border-radius:6px;overflow:hidden;font-size:8pt}
  .sw i{display:block;height:34px}
  .sw span{display:block;padding:4px 8px;color:var(--muted)}
  .cols{display:flex;gap:16px;align-items:flex-start}
  .cols .main{flex:1.35}.cols .side{flex:1}
  @page{size:A4;margin:0}
  @media print{
    html,body{background:#fff}
    .toolbar,.tip{display:none!important}
    .sheet{width:210mm;min-height:auto;height:297mm;margin:0;box-shadow:none;page-break-after:always;break-after:page}
    .sheet:last-of-type{page-break-after:auto;break-after:auto}
  }
</style></head>
<body>
  <div class="toolbar no-print">
    <b>方案书 PDF · 浏览器打印视图</b>
    <span>在打印对话框中选择“目标：另存为 PDF”即可保存为 方案书_${esc(model.projectName)}_${model.fileDate}_v${model.version}.pdf（PDF 由浏览器打印生成，不参与自动自检）</span>
    <button class="primary" onclick="window.print()">打印 / 另存为 PDF</button>
    <button class="ghost" onclick="window.close()">关闭</button>
  </div>
  <div class="tip no-print">提示：PDF 为浏览器打印回退方案（TD-07），不计入自动自检格式；如需交付带自检的源文件请使用导出中心的 PPTX / XLSX / PNG / ZIP。</div>

  <section class="sheet cover">
    <div class="bar"></div><div class="ring"></div><div class="ring2"></div>
    <div class="brand">布置快案 EventDraft ｜ 活动布置方案书</div>
    <h1>${esc(model.projectName)}</h1>
    <div class="theme">${esc(model.themeTitle)}</div>
    <div class="meta">
      客户：${esc(model.clientName)}　｜　活动：${esc(model.eventLabel)}（${esc(model.venueLabel)}）　｜　日期：${esc(model.dateText)}<br/>
      规模：约 ${model.headcount} 人　｜　风格：${esc(model.styleLabel)}　｜　预算：${esc(model.budgetText)}<br/>
      版本：v${model.version}　｜　导出日期：${model.fileDate}　｜　价格表：${esc(model.priceTable.name)} V${model.priceTableVersion}　｜　对账：${q.reconcile.status === 'PASS' ? '通过' : '待修正'}
    </div>
    <div><span class="badge">示意 · AI 生成效果图</span></div>
    <div class="dis">本方案书中的效果图均为 AI 生成示意，不构成对实物材质与现场效果的承诺。</div>
  </section>

  <section class="sheet">
    <header class="ph"><div><span class="kick">01</span><h2>需求理解</h2></div><span class="tiny">${esc(model.eventLabel)} · ${esc(model.venueLabel)}</span></header>
    <div class="body">${paraHtml(model.sections.understanding)}</div>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>

  <section class="sheet">
    <header class="ph"><div><span class="kick">02</span><h2>创意主题与视觉调性</h2></div><span class="tiny">${esc(model.styleLabel)} · ${esc(model.themeName)}</span></header>
    <div class="body">
      <h3>${esc(model.themeTitle)}</h3>
      ${paraHtml(model.sections.theme)}
      <div class="sw">
        ${model.palette.map((c, i) => `<div><i style="background:${esc(c)}"></i><span>${['主色', '辅助色', '底色'][i]} · ${esc(c.toUpperCase())}</span></div>`).join('')}
      </div>
    </div>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>

  <section class="sheet">
    <header class="ph"><div><span class="kick">03</span><h2>空间规划与人流动线</h2></div><span class="tiny">区域 / 动线</span></header>
    <div class="body">${paraHtml(model.sections.zones)}</div>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>

  <section class="sheet">
    <header class="ph"><div><span class="kick">04</span><h2>点位清单</h2></div><span class="tiny">共 ${sortedPoints.length} 个点位</span></header>
    <table>
      <thead><tr><th>序号</th><th>点位名称</th><th>所属区域</th><th>规格 W×D×H</th><th class="num">数量</th><th>物料编码</th><th>来源</th></tr></thead>
      <tbody>${sortedPoints.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${esc(p.zone)}</td><td>${trimNum(p.spec.w)}×${trimNum(p.spec.d)}×${trimNum(p.spec.h)}m</td><td class="num">${p.qty}</td><td>${esc(p.materialSku)}</td><td>${esc(p.source || '—')}</td></tr>`).join('')}</tbody>
    </table>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>

  <section class="sheet">
    <header class="ph"><div><span class="kick">05</span><h2>点位图 · 空间落位</h2></div><span class="tag">示意</span></header>
    <div class="figure"><img src="${model.layoutPng}" alt="点位图" /></div>
    <p class="tiny" style="margin-top:8px">点位图为示意，尺寸以现场复核为准；图中标注“门洞缓冲 / 通道净宽 / 墙体”为校验约束。共 ${sortedPoints.length} 个点位。</p>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>

  ${renderPages}
  ${noRenderPage}

  <section class="sheet">
    <header class="ph"><div><span class="kick">09</span><h2>物料清单</h2></div><span class="tiny">共 ${bom.length} 项</span></header>
    <table>
      <thead><tr><th>序号</th><th>编码</th><th>名称</th><th>规格</th><th>材质/说明</th><th>单位</th><th class="num">数量</th><th>备注</th></tr></thead>
      <tbody>${bom.map((b) => `<tr><td>${esc(b.no)}</td><td>${esc(b.sku)}</td><td>${esc(b.name)}</td><td>${esc(b.specText)}</td><td>${esc(b.material)}</td><td>${esc(b.unit)}</td><td class="num">${esc(b.qty)}</td><td>${esc(b.remark || '—')}</td></tr>`).join('')}</tbody>
    </table>
    <p class="tiny" style="margin-top:8px">面积取清单注明的宽×深或宽×高，桁架立柱取高，其他杆件取宽，均乘件数。</p>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>

  <section class="sheet">
    <header class="ph"><div><span class="kick">10</span><h2>报价单</h2></div><span class="tiny">价格表 ${esc(model.priceTable.name)} V${model.priceTableVersion} · 税率 ${esc(model.taxRatePct)}</span></header>
    <table>
      <thead><tr><th>序号</th><th>分组</th><th>编码</th><th>名称</th><th>规格</th><th>单位</th><th class="num">数量</th><th class="num">未税单价</th><th class="num">小计</th></tr></thead>
      <tbody>${q.lines.map((l) => `<tr><td>${l.no}</td><td>${esc(CATEGORY_LABEL[l.group] ?? l.group)}</td><td>${esc(l.sku)}</td><td>${esc(l.name)}</td><td>${esc(l.specText)}</td><td>${esc(l.unit)}</td><td class="num">${esc(l.qty)}</td><td class="num">¥${esc(l.unitPrice)}</td><td class="num">¥${esc(l.subtotal)}</td></tr>`).join('')}</tbody>
    </table>
    <div class="sum">
      <div class="box"><div class="lb">未税小计</div><div class="val">¥${esc(q.summary.subtotalExcl)}</div></div>
      <div class="box"><div class="lb">折扣（${esc(model.discountText)}）</div><div class="val">-¥${esc(q.summary.discountAmt)}</div></div>
      <div class="box"><div class="lb">税额（${esc(model.taxRatePct)}）</div><div class="val">¥${esc(q.summary.taxAmt)}</div></div>
      <div class="box hot"><div class="lb">价税合计</div><div class="val">¥${esc(q.summary.total)}</div></div>
    </div>
    <div class="upper">价税合计（大写）：${esc(q.summary.totalUpper)}</div>
    <p class="tiny" style="margin-top:8px">折后未税：¥${esc(q.summary.netExcl)}　｜　预算上限：${esc(model.budgetText)}${model.budget.hasBudget ? (model.budget.over ? `　｜　超支 ¥${esc(model.budget.overAmount)}（超出 ${esc(model.budget.overPct)}%）` : '　｜　未超支') : ''}</p>
    <p class="tiny">本报价为布置执行估算，不含场地租金、审批报备及超时进场费用；最终以双方确认的物料与现场复核尺寸为准。</p>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>

  <section class="sheet">
    <header class="ph"><div><span class="kick">11</span><h2>计算过程与对账校验</h2></div><span class="tiny">对账状态：${q.reconcile.status === 'PASS' ? '通过' : 'FAIL 未通过'}</span></header>
    <div class="body">
      ${model.calcSteps.map((s) => `<p><b>${esc(s.no)}. ${esc(s.label)}</b>　${esc(s.formula)} = <b>${esc(s.result)}</b>${s.note ? ` <span class="tiny">（${esc(s.note)}）</span>` : ''}</p>`).join('')}
      <div class="rec ${q.reconcile.status === 'PASS' ? 'pass' : 'fail'}">${esc(reconcileSummaryText(model))}</div>
    </div>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>

  <section class="sheet">
    <header class="ph"><div><span class="kick">12</span><h2>搭建执行与合规说明</h2></div><span class="tiny">工艺 / 安全 / 合规</span></header>
    <div class="body">${paraHtml(model.sections.craft)}</div>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>

  <section class="sheet">
    <header class="ph"><div><span class="kick">13</span><h2>导出与标识声明</h2></div><span class="tag">示意 · AI 生成效果图</span></header>
    <div class="body">
      <p>方案版本：v${model.version}　｜　导出时间：${esc(exportedAtText(model))}</p>
      <p>价格表：${esc(model.priceTable.name)} V${model.priceTableVersion}（税率 ${esc(model.taxRatePct)} 跟随价格表版本）　｜　对账：${q.reconcile.status === 'PASS' ? '通过' : '待确认'}</p>
      <p>效果图为 AI 生成示意，仅供方案沟通。具体尺寸和材质以现场确认为准。</p>
    </div>
    <footer class="pf"><span>布置快案 EventDraft ｜ ${esc(model.projectName)} · v${model.version}</span><span>示意文件</span></footer>
  </section>
</body></html>`;
}

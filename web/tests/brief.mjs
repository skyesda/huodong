import JSZip from 'jszip';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const images = [];
for (const [id, shot] of [
  ['demo1', '3D观众视角示意'],
  ['demo2', '3D布置全景示意'],
]) {
  const zip = await JSZip.loadAsync(await readFile('output/playwright/' + id + '.zip'));
  images.push('data:image/png;base64,' + (await zip.file('效果图/' + shot + '.png').async('base64')));
}
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<title>布置快案 · 活动布置方案智能体</title>
<style>
@page{size:A4;margin:0}
*{box-sizing:border-box;-webkit-print-color-adjust:exact; print-color-adjust:exact}
body{margin:0;color:#152e45;background:#dee5e9;font:10.1pt/1.55 "Microsoft YaHei","Noto Sans CJK SC",sans-serif}
article{width:210mm;margin:auto;min-height:296mm;background:white;padding:0 13mm 7mm}
header{margin:0 -13mm 6mm;padding:8mm 13mm 6mm;background:#122d45;color:white}
.top{display:flex;justify-content:space-between;color:#a8cede;font-size:9pt;letter-spacing:1px}
.top b{color:#ffb682}
h1{font-size:24pt;line-height:1.25;letter-spacing:1px;margin:4mm 0 2.5mm}
h1 span{font-size:15pt;letter-spacing:1px;margin-left:6mm;font-weight:500;color:#d9eaf0}
header p{color:#e8f3fa;margin:0}
section{display:flex;gap:4mm}
figure{flex:1;margin:0;min-width:0;}
img{width:100%;display:block;height:51mm;object-fit:contain;background:#e8edf1;}
figcaption{display:flex;justify-content:space-between;align-items:center;margin:2mm 0 0;font-size:11pt;font-weight:bold}
figcaption b{color:#116760;font:700 11pt Arial}
small{display:block;color:#465d72;font-size:9pt}
h2{margin:5mm 0 2mm;padding-left:3mm;font-size:13pt;border-left:3px solid #e37133;line-height:1.3}
table{border-collapse:collapse;width:100%;font-size:9.6pt}
td,th{padding:1.45mm 2.3mm;text-align:left;border-bottom:1px solid #d8e2e8}
th{background:#edf4f7;white-space:nowrap;width:37mm;color:#184765}
p{margin:1.2mm 0}p b{color:#175a67;margin-right:2mm}
.demo{display:grid;grid-template-columns:repeat(5,1fr);gap:3mm;background:#eff5f6;padding:3mm}
.demo div{line-height:1.6;font-size:9.5pt}
.demo b{display:block;color:#116760;font-size:9pt}
footer{margin-top:4mm;border-top:1px solid #b5cbd6;padding-top:2.3mm;color:#475f70;font-size:9pt}
</style>
<article>
<header><div class="top"><b>SAIG　/　订单 26</b><span>江岸区蜂鸟创意　·　T05 活动与空间布置</span></div>
<h1>布置快案<span>活动布置方案智能体</span></h1>
<p>AI 读需求、拟定主题和动线。设计师可让 AI 查看 3D 画面并改稿，对比费用后下载客户提案。</p></header>
<section>
<figure><img alt="室内开幕式观众视角示意" src="${images[0]}"><figcaption>室内开幕式 <b>¥16,376.36</b></figcaption><small>18 × 12 米　20 个点位　14 项物料　17 条报价</small></figure>
<figure><img alt="户外广场开业全景示意" src="${images[1]}"><figcaption>户外广场开业 <b>¥20,424.29</b></figcaption><small>24 × 16 米　23 个点位　15 项物料　19 条报价</small></figure>
</section>
<h2>验收项目与自测结果</h2>
<table>
<tr><th>四类成品　30 分</th><td>本机本地解析流程从点击生成到完整导出约 21.8 秒，含切页和截图，不含素材准备、标定及联网请求。交付包包含方案书和点位图、效果图、物料清单及报价单。</td></tr>
<tr><th>点位尺寸　25 分</th><td>平面与 3D 共用米制坐标。室内主舞台为 8 × 3 米，设四话筒位致辞台，左右各 24 把椅子。支持检查边界、门洞、墙柱和通道。施工前须现场复核。</td></tr>
<tr><th>报价准确　20 分</th><td>按可编辑价格表计算。室内背景板按宽 8 米、高 4.5 米计 36 平方米。独立回读两份 Excel，36 条报价的数量、金额和 6% 示例税率下的合计均吻合。</td></tr>
<tr><th>客户展示　15 分</th><td>纸艺市集实测改为靛蓝暖金，新增两台帕灯，含税增加 ¥190.80。可比较原稿、改稿和费用。效果图标注“示意”，客户可离线查看 3D。</td></tr>
<tr><th>使用说明　10 分</th><td>包内提供启动程序、源代码、两套完整成品、5 张关键截图、分步操作说明与演示提纲。分值为赛题权重。</td></tr>
</table>
<h2>五分钟现场演示</h2>
<div class="demo"><div><b>第 1 分钟</b>解析需求<br>标定场地图</div><div><b>第 2 分钟</b>核对通道<br>对齐照片四点</div><div><b>第 3 分钟</b>AI 看场改稿<br>对比舞台灯光</div><div><b>第 4 分钟</b>核对物料规格<br>检查改价联动</div><div><b>第 5 分钟</b>导出成品<br>离线展示市集</div></div>
<h2>运行与使用范围</h2>
<p><b>启动</b>完整解压，在已安装 Node.js 18 或更高版本的 Windows 电脑双击「启动布置快案.cmd」。编辑器需支持 WebGL 2。仅看效果可直接打开「离线预览」中的 HTML。</p>
<p><b>技术</b>可选 DeepSeek Flash。点击策划或改稿后才发送需求或点位与选定图像。包内无密钥，可离线使用本地解析和五类布局。依赖许可见随包目录。</p>
<p><b>数据</b>场地图为自绘，场景为程序建模，项目与价格为示例。照片测试使用合成空场图。四点对齐仅估算固定机位，遮挡、净高及隐蔽结构需人工确认。</p>
<footer>图中金额为示例含税价。5 张截图来自另一次新建流程，未添加室内示例的 800 元灯光音响值守费，含税少 848 元。</footer>
</article></html>`;
await mkdir('output/pdf', { recursive: true });
await writeFile('output/pdf/赛题26_一页说明.html', html);

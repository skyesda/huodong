// Reproduce a standalone, printable copy from the plain-text review.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const name = '商业化落地评估与路线图';
const md = readFileSync(name + '.md', 'utf8')
  .replace(/^\ufeff/, '')
  .trim();
const sections = md.split(/^# /m).slice(1);
function esc(s) {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
function inline(s) {
  return esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}
const pageTitles = [];
const issues = [];
const page = (s, index) => {
  const lines = s
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim());
  const [top, title] = lines.shift().split('｜');
  const [no, category] = top.split('　');
  pageTitles.push('<a href="#p' + no + '">' + no + '　' + esc(category) + '</a>');
  let content = '';
  while (lines.length) {
    const line = lines.shift();
    if (!line) continue;
    if (line.startsWith('|')) {
      const table = [line];
      while (lines[0]?.startsWith('|')) table.push(lines.shift());
      const rows = table.map((r) => r.split('|').slice(1, -1));
      rows.splice(1, 1);
      if (index === 1 || index === 2) issues.push(...rows.slice(1));
      content +=
        '<table class="cols' +
        rows[0].length +
        '">' +
        rows
          .map((row, i) => {
            const tag = i ? 'td' : 'th';
            return '<tr>' + row.map((c) => '<' + tag + '>' + inline(c) + '</' + tag + '>').join('') + '</tr>';
          })
          .join('') +
        '</table>';
    } else if (line.startsWith('![')) {
      const [, caption, file] = line.match(/^!\[(.+)\]\((.+)\)$/);
      const b64 = readFileSync(file).toString('base64');
      content +=
        '<figure><img alt="' +
        esc(caption) +
        '" src="data:image/png;base64,' +
        b64 +
        '"><figcaption>' +
        esc(caption) +
        '</figcaption></figure>';
    } else if (line.startsWith('## ')) content += '<h2>' + inline(line.slice(3)) + '</h2>';
    else if (line.startsWith('> ')) content += '<blockquote>' + inline(line.slice(2)) + '</blockquote>';
    else if (line.startsWith('- ')) content += '<p class="bullet">' + inline(line.slice(2)) + '</p>';
    else if (/^\d\. /.test(line)) content += '<p class="step"><b>' + line[0] + '</b>' + inline(line.slice(3)) + '</p>';
    else content += '<p>' + inline(line) + '</p>';
  }
  return (
    '<article id="p' +
    no +
    '"><header><span>布置快案　 /　商业化落地评估与路线图</span><strong>' +
    category +
    '</strong></header>' +
    '<div class="body"><div class="title"><em>' +
    no +
    '</em><h1>' +
    esc(title) +
    '</h1></div>' +
    content +
    '</div><footer><span>活动布置方案智能体　 · 　商业试点版</span><strong>' +
    no +
    '　/　' +
    sections.length +
    '</strong></footer></article>'
  );
};
const html = sections.map(page).join('\n');
const styles = String.raw`
@page{size:A4;margin:0}
*{box-sizing:border-box}
html{background:#e4ebe9;color:#23384a;font:14.5px/1.65 "Microsoft YaHei",sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0}
nav{position:fixed;top:24px;left:calc(50% - 600px);display:grid;gap:6px;padding:15px;font-size:13px}
nav a{color:#34485a;text-decoration:none;padding:5px 10px;border-radius:5px}
nav a:hover,nav a:focus{background:#fff;color:#007a70}
article{width:210mm;height:296.8mm;background:white;position:relative;margin:22px auto;break-after:page;padding:11mm 14mm 14mm;box-shadow:0 6px 19px #21404113}
article:last-child{break-after:auto}
header,footer{display:flex;justify-content:space-between;font-size:12px;font-weight:600;align-items:center;letter-spacing:1px}
header{border-top:4px solid #163044;padding-top:11px}
header strong{color:#00726a}
footer{position:absolute;left:14mm;right:14mm;bottom:8mm;border-top:1px solid #bfcfcf;padding-top:9px;color:#5d727e;font-size:11px}
footer strong{color:#17354a}
.body{display:flow-root}
.title{display:flex;align-items:center;gap:1em;margin:1.2em 0 1.1em}
em{display:block;font:700 2.5em/1 Arial;color:#be5326;letter-spacing:-.04em}
h1{font-size:1.82em;line-height:1.3;font-weight:700;color:#102f43;margin:0;letter-spacing:.02em}
h2{font-size:1.23em;margin:1.15em 0 .35em;color:#006960;line-height:1.45}
blockquote{padding:.85em 1.1em;margin:.4em 0 1em;color:#184848;border-left:4px solid #12837c;background:#ecf6f4;font-weight:600}
a{color:#006960;text-decoration:underline;text-underline-offset:.18em}
p{margin:.5em 0;overflow-wrap:anywhere}
.bullet,.step{padding-left:1.5em;position:relative}
.bullet:before,.step b{position:absolute;left:0;color:#ad4c20;font-weight:bold}
.step b{font:700 1.1em/1.6 Arial}
.bullet:before{content:'◆';font-size:.64em;top:.45em;left:.3em}
table{width:100%;border-spacing:0;table-layout:fixed;margin:1.05em 0;font-size:.91em;line-height:1.57}
th,td{text-align:left;vertical-align:top;padding:.72em .74em;border-bottom:1px solid #d9e3e3;overflow-wrap:anywhere}
td:first-child{font-weight:600;color:#133549}
th{font-weight:600;background:#1a3a4d;color:white;vertical-align:middle;letter-spacing:.04em}
tr:nth-child(even){background:#f2f6f6}
.cols3 th:first-child{width:20%}
.cols3 th:nth-child(2){width:36%}
.cols4 th:first-child{width:17%}
.cols4 th:nth-child(2){width:25%}
.cols4 th:nth-child(3){width:32%}
figure{margin:1em 0;text-align:center}
figure img{margin:auto;display:block;max-height:29em;max-width:100%;border-radius:.35em}
figcaption{font-size:.85em;color:#546a78;margin-top:.5em}
@media(max-width:1220px){nav{display:none}}
@media print{nav{display:none}article{margin:0;box-shadow:none}html{background:white}}
`;
const fit = `function fit(){
  for(const page of document.querySelectorAll('article')){
    const body=page.querySelector('.body'),stop=page.querySelector('footer').getBoundingClientRect().top-12;
    let px=15.5;
    body.style.fontSize=px+'px';
    while(body.getBoundingClientRect().bottom>stop&&px>10){px-=.125;body.style.fontSize=px+'px'}
  }
}
window.addEventListener('load',fit);window.addEventListener('beforeprint',fit);`;
mkdirSync('output', { recursive: true });
writeFileSync(
  'output/' + name + '.html',
  '<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=820"><title>布置快案 · ' +
    name +
    '</title><style>' +
    styles +
    '</style><body><nav aria-label="章节目录">' +
    pageTitles.join('') +
    '</nav><main>' +
    html +
    '</main><script>' +
    fit +
    '</script></body></html>'
);
console.log(sections.length, '个章节', issues.length, '个整改任务');
if (issues.length !== 15) throw Error('请核对整改项');
const csv = (file, lines) =>
  writeFileSync(
    'output/' + file + '.csv',
    '\ufeff' +
      lines.map((row) => row.map((c) => '"' + String(c).replaceAll('"', '""') + '"').join(',')).join('\r\n') +
      '\r\n'
  );
const owners = [
  '后端',
  '产品与后端',
  '报价负责人',
  '业务与法务',
  '空间设计师',
  '技术负责人',
  '3D 工程师',
  '前端',
  '产品经理',
  '实施与设计',
  '算法负责人',
  '3D 与测试',
  '交互设计',
  '运营与财务',
  '产品负责人',
];
const weeks = [
  '3–5',
  '3–10',
  '3–5',
  '3–10',
  '3–5',
  '6–10',
  '3–5',
  '1–5',
  '1–5',
  '1–14',
  '3–14',
  '3–14',
  '3–5',
  '11–14',
  '15–18 及后续',
];
const evidence = [
  '缺整库恢复',
  '已测改宽、重新确认、两版留存及费用差额',
  '合成数据分项复算通过',
  '合成照片授权与执行单分流通过',
  '摊位目标 10 实排 6，提示未完成',
  '本机存储，无多组织',
  '合成静态模型导入及导出通过',
  '业务和示例分开',
  '缺首次用户计时',
  '有五类模板，缺历史订单回放',
  '有虚构市集改稿样本',
  '有本机单次计时，无低配样本',
  '已支持浅色、深色与自动',
  '本机模拟返工和结清通过',
  '没有付费复购样本',
];
const work = issues.map(([label, problem, fix, condition], i) => {
  const [, id, priority, title] = label.match(/(\d+) · (P\d) (.+)/);
  return [
    '整改 ' + id,
    priority,
    title,
    owners[i],
    '第 ' + weeks[i] + ' 周',
    problem,
    fix,
    condition,
    evidence[i],
    '待实测',
    '',
    '',
    '',
    '',
  ];
});
const milestones = [
  ['业务取证', '1–2', '产品经理', '3 家团队，15 套历史单，5 次真实变更', '至少 2 家认可同一问题并愿意复测'],
  ['单机可靠', '3–5', '项目经理', '恢复、模型与报价复算', '20 套完整恢复，30 单金额一致，重大外发与错价为零'],
  [
    '团队试点',
    '6–10',
    '技术负责人',
    '权限、版本、并发及恢复演练',
    '5 家组织互相隔离，同版本同时提交仅一次成功，恢复及降级演练通过',
  ],
  [
    '履约验证',
    '11–14',
    '运营与财务',
    '现场任务、变更及资金凭据',
    '10 单交接无错版，返工、取消、改期、部分支付与退款可追溯',
  ],
  [
    '有限付费',
    '15–18 或延长',
    '业务负责人',
    '独立付费与续用凭据，服务监测',
    '5 家试用，3 家付费，次月 2 家续用，连续 30 天可用性至少 99.5%，重大事故为零',
  ],
  ['扩大推广', '19 起', '管理团队', '连续两批复验', '两批交付达标、复单工时下降至少 30%，贡献率均不低于 50%'],
].map(([title, week, role, sample, goal], i) => [
  '阶段 ' + i,
  '阶段评审',
  title,
  role,
  '第 ' + week + ' 周',
  '前一阶段通过才推进',
  sample,
  goal,
  '无正式评审',
  '待评审',
  '',
  '',
  '',
  '',
]);
csv('商业试点验收表', [
  [
    '编号',
    '优先级',
    '事项',
    '责任岗位',
    '计划',
    '风险或依赖',
    '交付动作',
    '通过条件',
    '已有证据（非生产验收）',
    '状态',
    '实际结果',
    '凭据位置',
    '责任人及复核人',
    '验收日期',
  ],
  ...work,
  ...milestones,
]);
csv('试点订单回放记录', [
  [
    '样本',
    '团队代号',
    '活动类型',
    '场地代号',
    '资料就绪时间',
    '首次出稿时间',
    '批准交付时间',
    '客户等待分钟',
    '交付用时分钟',
    '人工校对分钟',
    '重排主体',
    '30分钟达标',
    '设计师甲意见',
    '设计师乙意见',
    '微调可交付',
    '漏项数',
    '价差元',
    '最终确认版本',
    '现场执行版本',
    '是否错版',
    '原流程人时',
    '新流程人时',
    '本地版修正分钟',
    'AI版修正分钟',
    '未执行要求',
    '附件编号',
    '复核日期',
  ],
  ...Array.from({ length: 30 }, (_, i) => ['样本 ' + String(i + 1).padStart(2, '0'), ...Array(26).fill('')]),
]);

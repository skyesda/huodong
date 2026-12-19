// 只打包自动化测试输出的合成场景，禁止打包浏览器中的用户项目。
import JSZip from 'jszip';
import { createWriteStream } from 'node:fs';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import assert from 'node:assert/strict';
const dir = 'output/playwright/';
const folder = dir + 'premium/';
const pkg = new JSZip();
const business = process.argv.includes('--business');
const attach = async (to, from) => pkg.file(to, await readFile(from));
if (business) {
  const report = '商业化落地评估与路线图';
  await attach(report + '.md', report + '.md');
  for (const f of [report + '.html', report + '.pdf', '商业试点验收表.csv', '试点订单回放记录.csv'])
    await attach(f, 'output/' + f);
  for (const f of [
    '三环装置.glb',
    'ticket.txt',
    'change.txt',
    'sample.html',
    'sample.glb',
    'sample.zip',
    '01-home.png',
    '02-import.png',
    '03-model.png',
    '04-saved.png',
    '05-order.png',
    '06-closed.png',
    '07-list.png',
    '08-revision.png',
    '09-diff.png',
  ]) {
    await attach('output/business/' + f, 'output/business/' + f);
  }
}
for (const f of [
  '现场演示.md',
  '3D布置使用与验收.md',
  '蜂鸟创意调研与场景设计.md',
  'index.html',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'serve.mjs',
  '配置AI.ps1',
])
  await attach(f, f);
for (const ext of ['pdf', 'html']) {
  const name = '赛题26_一页说明.' + ext;
  await attach(name, 'output/pdf/' + name);
}
pkg.file('启动布置快案.cmd', (await readFile('启动布置快案.cmd', 'utf8')).replace(/\r?\n/g, '\r\n'));
for (const [name, label] of [
  ['01-brief', '01_客户需求'],
  ['02-map', '02_点位尺寸'],
  ['03-scene', '03_客户预览'],
  ['04-bom', '04_物料与费用'],
  ['05-quote', '05_报价与对账'],
]) {
  await attach('5张关键截图/' + label + '.png', folder + name + '.png');
}
await attach('AI看场示例/纸艺市集客户包.zip', folder + 'ai-client.zip');
await attach('AI看场示例/纸艺市集客户方案.pdf', 'output/AI看场示例/纸艺市集客户方案.pdf');
for (const [name, label] of [
  ['ai-brief', '01_策划初稿'],
  ['ai-stalls', '02_近看摊位'],
  ['ai-compare', '03_改稿和费用'],
]) {
  await attach('AI看场示例/' + label + '.png', folder + name + '.png');
}
const example = await JSZip.loadAsync(await readFile(folder + 'ai-client.zip'), { checkCRC32: true });
pkg.file('离线预览/江岸纸艺周末市集.html', await example.file('3D布置示意.html').async('string'));
const licenses = [];
for (const [path, meta] of Object.entries(JSON.parse(await readFile('package-lock.json', 'utf8')).packages)) {
  if (!path || meta.dev) continue;
  const name = path.slice('node_modules/'.length);
  const files = await readdir(path);
  for (const file of files.filter((n) => /^(?:licen[cs]e|notice|copyright)(?:\..+)?$/i.test(n))) {
    await attach('第三方许可/' + name + '/' + file, path + '/' + file);
  }
  licenses.push(name + ' ' + meta.version + '   ' + (meta.license || '见项目许可文件'));
}
pkg.file('第三方许可/依赖清单.txt', licenses.join('\r\n'));
const visit = async (name) => {
  for (const file of await readdir(name, { withFileTypes: true })) {
    const full = name + '/' + file.name;
    if (file.isDirectory()) await visit(full);
    else await attach(full, full);
  }
};
await visit('dist');
await visit('src');
await visit('server');
await visit('tests');
for (const [id, label] of [
  ['demo1', '室内开幕'],
  ['demo2', '户外开业'],
]) {
  const buf = await readFile(dir + id + '.zip');
  const zip = await JSZip.loadAsync(buf);
  pkg.file('客户交付示例/' + label + '.zip', buf);
  const share = await zip.file('3D布置示意.html').async('string');
  assert.ok(!share.includes('"photo":{"fit"'));
  pkg.file('离线预览/' + label + '.html', share);
  for (const name of ['3D布置全景示意', '3D观众视角示意']) {
    const png = await zip.file('效果图/' + name + '.png').async('nodebuffer');
    pkg.file('渲染图/' + label + '_' + name + '.png', png);
  }
}
const share = await readFile(folder + 'market.html', 'utf8');
assert.match(share, /陶艺摊位/);
assert.ok(/逛展|\\u901b\\u5c55/i.test(share), '市集文件缺少逛展视角');
pkg.file('离线预览/街区手作市集.html', share);
await attach('模型/室内开幕.glb', dir + 'scene.glb');
await attach('离线预览/空场配准示例.html', folder + 'matched.html');
await attach('场地还原/00_双柱平面图_21米宽.png', folder + 'plan-upload.png');
await attach('场地还原/01_合成空场测试图.png', folder + 'hall.png');
await attach('场地还原/02_标注墙柱.png', folder + 'structure.png');
await attach('场地还原/03_照片四点配准.png', folder + 'aligned.png');
await attach('场地还原/04_布置合成效果.png', folder + 'matched-hd.png');
await attach('工作台/市集布置.png', folder + 'market-editor.png');
await attach('工作台/沿街展位.png', folder + 'market-stalls.png');
await attach('工作台/室内舞台.png', dir + 'demo1-editor.png');
pkg.file(
  '请先阅读.txt',
  [
    ...(business
      ? [
          '布置快案  |  商业试点版',
          '建议由一名经办人使用脱敏资料试单。正式业务须保留独立备份和人工复核。未接入团队账号、云端备份、在线签署或支付。',
          '从「商业化落地评估与路线图.pdf」开始。按「商业试点验收表.csv」安排复验，将 30 个脱敏任务填入「试点订单回放记录.csv」。旧版赛题材料作为历史参考。',
          '打开 output/business/sample.html 可离线旋转预览。sample.zip 是含价客户样本，ticket.txt 为现场执行单。change.txt 对应另一笔舞台加宽订单。',
          '在项目列表复制示例，进入 3D 布置的组件库，导入 output/business/三环装置.glb，选择价目并核实分发权。请只导入获得许可的素材。',
          '进入订单交付，生成客户包后登记线下确认。已确认项目改稿要重新生成修订版并确认。展开差额可下载变更核对单。主题在侧栏底部切换。',
          '项目及订单仅在相同浏览器与地址保存。请记录启动地址，勿用无痕模式，勿清理站点数据。请单独保存每版交付件与内部记录。',
          '本包包含源码及内部测试资料，供试点评审，发客户时请另选已授权的交付文件。请勿转发整个项目包。',
          '',
        ]
      : []),
    '布置快案  |  赛题 26 · 活动布置方案智能体',
    'Windows 装有 Node.js 18 或更高版本时，完整解压后双击「启动布置快案.cmd」，运行期间保持命令窗口打开。无需联网安装依赖。',
    '可选 AI 策划与看场需联网，并使用自己的 DeepSeek 账户。包中没有密钥。新电脑可在 PowerShell 运行「配置AI.ps1」，重启应用后使用。静态服务仅提供本地功能。',
    '「AI看场示例」含真实模型处理虚构活动的初稿、效果对比及客户版 ZIP，含价。打开「离线预览/江岸纸艺周末市集.html」可直接看修改后的场景。',
    '参加演示请先看「赛题26_一页说明.pdf」。5 张关键截图展示从新建到报价的流程。',
    '',
    '解压后，在浏览器中双击打开「离线预览」内的 HTML，支持旋转、缩放和切换视角。可从街区手作市集的「逛展」视角开始。',
    '示例场景、价格、商户与空场底图均为演示数据。「空场配准示例」使用程序渲染的测试图，照片机位固定，其他视角按标定几何生成。',
    '「客户交付示例」内是示例项目的完整交付 ZIP，含报价。实际转发时请按权限选择所需文件。',
    '「模型」可用兼容 glTF 2.0 实例和灯光扩展的工具打开。不同查看器的材质与光照可能有差异。',
    '编辑器需在支持 WebGL 2 的浏览器运行。dist 为可部署静态站点，请将 dist 内的文件部署到静态服务根目录，或在当前目录执行 python -m http.server 4286 --bind 127.0.0.1 --directory dist，访问 http://127.0.0.1:4286/ 。',
    '本地项目随浏览器和站点保存，端口变化会进入不同的本地存储空间。',
    '详细使用方法见「3D布置使用与验收.md」，业务参考见「蜂鸟创意调研与场景设计.md」。',
  ].join('\r\n')
);
const output = business ? 'output/布置快案_商业试点版.zip' : 'output/26_活动布置方案智能体_提交包.zip';
await pipeline(
  pkg.generateNodeStream({ streamFiles: true, compression: 'DEFLATE', compressionOptions: { level: 2 } }),
  createWriteStream(output)
);
const check = await JSZip.loadAsync(await readFile(output), { checkCRC32: true });
if (business) {
  assert.ok(
    check.file('商业化落地评估与路线图.pdf') && check.file('商业试点验收表.csv') && check.file('试点订单回放记录.csv')
  );
  assert.equal(check.file(/^output\/business\/.+\.png$/).length, 9);
  const txt = await check.file('output/business/change.txt').async('string');
  assert.ok(txt.includes('381.60') && !txt.includes('%%'));
  const client = await JSZip.loadAsync(await check.file('output/business/sample.zip').async('nodebuffer'), {
    checkCRC32: true,
  });
  assert.equal(
    await client.file('3D布置示意.html').async('string'),
    await check.file('output/business/sample.html').async('string')
  );
}
assert.equal(check.file(/^5张关键截图\/.+\.png$/).length, 5);
assert.equal(check.file(/^客户交付示例\/.+\.zip$/).length, 2);
assert.ok(check.file('赛题26_一页说明.pdf'));
assert.ok(check.file('配置AI.ps1') && check.file('server/designer.mjs'));
const inspect = async (z) => {
  for (const f of Object.values(z.files)) {
    if (f.dir) continue;
    assert.ok(!/(^|\/)(?:\.env(?:\..+)?|deepseek\.user|credentials?\.json)$/i.test(f.name), '包内出现本机配置');
    const bytes = await f.async('nodebuffer');
    if (/\.(?:pptx|xlsx|zip)$/i.test(f.name)) {
      await inspect(await JSZip.loadAsync(bytes, { checkCRC32: true }));
      continue;
    }
    assert.ok(!/sk-[a-zA-Z0-9_-]{28,}/.test(bytes.toString('latin1')), '包内出现疑似密钥，暂停交付');
  }
};
await inspect(check);
console.log('已检查提交文件及嵌套压缩包，未发现本机密钥或环境配置');
assert.ok(check.file('dist/index.html') && check.file('src/main.tsx') && check.file('启动布置快案.cmd'));
for (const folder of ['离线预览', '客户交付示例', '5张关键截图', 'AI看场示例']) {
  await mkdir('output/' + folder, { recursive: true });
  for (const f of check.file(new RegExp('^' + folder + '/[^/]+$'))) {
    await writeFile('output/' + f.name, await f.async('nodebuffer'));
  }
}
console.log(output, Object.keys(check.files).length, 'entries verified');

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import XLSX from 'xlsx';
const home = 'output/playwright/premium/';
const z = await JSZip.loadAsync(await readFile(home + 'ai-client.zip'), { checkCRC32: true });
assert.ok(!z.file('manifest.json'));
const images = z.file(/^效果图\/.+\.png$/);
assert.equal(images.length, 3);
assert.equal(z.file(/^点位图.+\.png$/).length, 1);
const html = await z.file('3D布置示意.html').async('string');
assert.ok(!/<script[^>]+src=|<link[^>]+stylesheet|改稿要求|价目|您提供的需求/.test(html));
const data = JSON.parse(html.match(/<script id="scene" type="application\/json">([^<]+)<\/script>/)[1]);
assert.ok(data.outdoor && data.night && !data.photo);
assert.equal(data.points.length, 27);
const booths = data.points.filter((p) => p.materialSku === 'M-BOOTH-01');
assert.equal(booths.length, 6);
assert.ok(booths.some((p) => /印|纸/.test(p.name)));
assert.ok(booths.some((p) => /章/.test(p.name)));
const lamps = data.points.filter((p) => p.materialSku === 'M-LIGHT-01');
assert.equal(lamps.length, 2);
assert.equal(lamps[0].y, lamps[1].y);
const stage = data.points.find((p) => p.materialSku.startsWith('M-STAGE'));
assert.equal(lamps[0].x + lamps[1].x, stage.x * 2);
assert.ok(booths.every((p) => p.color === stage.color));
assert.ok(parseInt(stage.color.slice(5), 16) > parseInt(stage.color.slice(3, 5), 16));
assert.ok(lamps.every((p) => parseInt(p.color.slice(1, 3), 16) > parseInt(p.color.slice(5), 16)));
const wb = XLSX.read(await z.file(/\.xlsx$/)[0].async('nodebuffer'));
const rows = (name) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1 });
const detail = rows('报价明细').filter((r) => /^\d+$/.test(String(r[0])));
const forSku = (sku) => detail.filter((r) => r[2] === sku);
assert.equal(
  forSku('M-LIGHT-01').reduce((n, r) => n + Number(r[6]), 0),
  2
);
assert.ok(forSku('M-LIGHT-01').every((r) => Number(r[7]) === 90));
assert.equal(
  forSku('M-BOOTH-01').reduce((n, r) => n + Number(r[6]), 0),
  6
);
assert.ok(rows('物料清单').some((r) => r[1] === 'M-LIGHT-01'));
assert.ok(!rows('封面与汇总').some((r) => String(r[0]).includes('预算')));
let cents = 0;
for (const r of detail) {
  const value = Math.round(+r[6] * +r[7] * 100);
  assert.equal(value, Math.round(+r[8] * 100));
  cents += value;
}
assert.equal(cents + Math.round(cents * 0.06), 1903569);
assert.equal(Number(rows('封面与汇总').find((r) => r[0] === '价税合计')[1]), 19035.69);
const ppt = await JSZip.loadAsync(await z.file(/\.pptx$/)[0].async('nodebuffer'), { checkCRC32: true });
const pages = await Promise.all(ppt.file(/^ppt\/slides\/slide\d+\.xml$/).map((f) => f.async('string')));
const contents = pages.join('');
assert.ok(/<p:pic>/.test(await ppt.file('ppt/slides/slide1.xml').async('string')));
assert.ok(!/深青绿|青绿色|预算上限|计算过程与对账校验|请查看画面/.test(contents));
assert.ok(contents.includes('19035.69') && contents.includes('江岸纸艺'));
assert.ok((await z.file('交付说明.txt').async('string')).includes('19,035.69'));
await mkdir('output/AI看场示例', { recursive: true });
for (const item of [...images, z.file('3D布置示意.html'), z.file(/\.pptx$/)[0], z.file(/\.xlsx$/)[0]]) {
  await writeFile('output/AI看场示例/' + item.name.split('/').pop(), await item.async('nodebuffer'));
}
console.log(
  'AI 改稿客户版通过',
  pages.length,
  '页，',
  detail.length,
  '条报价，',
  data.points.length,
  '个点位',
  stage.color,
  lamps[0].color,
  '含税 ¥19,035.69'
);

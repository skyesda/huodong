import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import XLSX from 'xlsx';

import { build } from 'esbuild';

// 读取示例价目，独立复算交付表格，不调用应用的计价或对账函数。
const source = await build({
  entryPoints: ['src/lib/priceSeed.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const { createSeedPriceTable } = await import(
  'data:text/javascript;base64,' + Buffer.from(source.outputFiles[0].contents).toString('base64')
);
const items = createSeedPriceTable().versions[0].items;
async function checkWorkbook(zip, manifest, id) {
  const cents = (v) => {
    assert.match(String(v), /^\d+(?:\.\d{1,2})?$/);
    const [whole, frac = ''] = String(v).split('.');
    return BigInt(whole + frac.padEnd(2, '0'));
  };
  const workbook = XLSX.read(await zip.file(/\.xlsx$/)[0].async('nodebuffer'));
  const rows = (name) => XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1 });
  const bom = rows('物料清单').slice(1);
  const detail = rows('报价明细').filter((r) => /^\d+$/.test(String(r[0])));
  const materials = detail.filter((r) => r[1] === '物料');
  assert.equal(bom.length, materials.length);
  assert.ok(bom.length > 0);
  for (const row of bom) {
    assert.ok(row[3] && row[4] && row[4] !== '—' && +row[6] > 0, row[1]);
    const quote = materials.find((m) => m[2] === row[1] && m[4] === row[3]);
    assert.ok(quote, row[1]);
    const item = items.find((i) => i.sku === row[1]);
    assert.ok(item?.enabled, '物料无有效价格 ' + row[1]);
    assert.equal(cents(quote[7]), cents(item.unitPriceExclTax), row[1] + ' 价格表单价');
    assert.equal(quote[5], row[5]);
    assert.equal(cents(quote[6]), cents(row[6]));
  }
  if (id === 'demo1') {
    const podium = materials.find((r) => r[2] === 'M-PODIUM-01');
    assert.match(podium[3], /4 个话筒位/);
    assert.equal(+podium[8], 320);
  }
  const panel = materials.find((r) => r[2].startsWith('M-BACK-'));
  assert.equal(+panel[6], id === 'demo1' ? 36 : 50);
  assert.equal(+panel[7], id === 'demo1' ? 85 : 45);
  const stage = materials.find((r) => r[2] === 'M-STAGE-01' || r[2] === 'M-STAGE-02');
  assert.equal(+stage[6], id === 'demo1' ? 24 : 40);
  const sum = detail.reduce((total, r) => {
    const value = (cents(r[6]) * cents(r[7]) + 50n) / 100n;
    assert.equal(cents(r[8]), value, r[3]);
    return total + value;
  }, 0n);
  const tax = (sum * 6n + 50n) / 100n;
  assert.equal(cents(manifest.quote.subtotalExcl), sum);
  assert.equal(cents(manifest.quote.taxAmt), tax);
  assert.equal(cents(manifest.quote.total), sum + tax);
  assert.equal(cents(rows('封面与汇总').find((r) => r[0] === '价税合计')[1]), sum + tax);
  assert.equal(sum + tax, id === 'demo1' ? 1637636n : 2042429n);
  console.log(id, detail.length, '条报价逐行复算与税额通过，物料', bom.length, '项');
}

const dir = 'output/playwright/';
const dataIn = (html) => {
  assert.match(html, /3D 布置示意 · 非实景/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+stylesheet/);
  const data = JSON.parse(html.match(/<script id="scene" type="application\/json">([^<]+)<\/script>/)[1]);
  assert.deepEqual(Object.keys(data).sort(), ['night', 'outdoor', 'points', 'style', 'title', 'venue']);
  return data;
};
for (const id of ['demo1', 'demo2']) {
  const zip = await JSZip.loadAsync(await readFile(dir + id + '.zip'), { checkCRC32: true });
  const html = await zip.file('3D布置示意.html').async('string');
  const data = dataIn(html);
  const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
  await checkWorkbook(zip, manifest, id);
  assert.equal(data.points.length, manifest.pointsCount);
  assert.equal(data.points.length, id === 'demo1' ? 20 : 23);
  assert.equal(zip.file(/^效果图\/.+\.png$/).length, 2);
  assert.equal(manifest.quote.reconcile, 'PASS');
  assert.equal(data.outdoor, id === 'demo2');
  assert.ok(manifest.files.every((f) => f.selfCheckPASS));
  const pptx = await JSZip.loadAsync(await zip.file(/\.pptx$/)[0].async('nodebuffer'));
  const slides = await Promise.all(pptx.file(/^ppt\/slides\/slide\d+\.xml$/).map((f) => f.async('string')));
  if (id === 'demo1')
    assert.ok(
      slides.some((xml) => xml.includes('当前布置单椅 48 把')),
      '未在客户方案中单列椅子数量'
    );
  assert.ok(
    slides.some((xml) => xml.includes('3D 布置全景示意') && xml.includes('<p:pic>')),
    '缺少 3D 全景图页'
  );
  const png = await zip.file('效果图/3D布置全景示意.png').async('nodebuffer');
  const audience = await zip.file('效果图/3D观众视角示意.png').async('nodebuffer');
  assert.ok(audience.includes('Watermark=示意;Provider=threejs'));
  assert.ok(!png.equals(audience));
  assert.ok(png.includes('Watermark=示意;Provider=threejs'));
  console.log(id, manifest.pointsCount, manifest.quote.total, 'PPTX / PNG / HTML / ZIP PASS');
}
const glb = await readFile(dir + 'scene.glb');
assert.equal(glb.toString('ascii', 0, 4), 'glTF');
assert.equal(glb.readUInt32LE(4), 2);
assert.equal(glb.readUInt32LE(8), glb.length);
const model = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
assert.ok(model.nodes.some((n) => n.name === '主舞台'));
assert.ok(model.extensions.KHR_lights_punctual.lights.length >= 4);
assert.ok(model.extensionsUsed.includes('EXT_mesh_gpu_instancing'));
assert.ok((await readFile(dir + 'scene.png')).includes('Provider=threejs'));
const data = dataIn(await readFile(dir + 'scene.html', 'utf8'));
console.log('GLB / PNG / HTML PASS', data.points.length, 'points', model.meshes.length, 'meshes');

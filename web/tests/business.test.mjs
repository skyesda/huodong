import * as T from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { build } from 'esbuild';
import { writeFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
const folder = 'output/business/';
await mkdir(folder, { recursive: true });
const sculpture = new T.Group();
function add(g, y, color, angle = 0) {
  const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ color, metalness: 0.36, roughness: 0.31 }));
  mesh.position.y = y;
  mesh.rotation.y = angle;
  sculpture.add(mesh);
}
add(new T.CylinderGeometry(0.46, 0.52, 0.25, 40), 0.125, '#143449');
add(new T.CylinderGeometry(0.47, 0.47, 0.036, 40), 0.264, '#e1ab52');
for (let i = 0; i < 3; i++)
  add(new T.TorusGeometry(0.66 + i * 0.07, 0.057, 12, 60), 1.01, ['#157569', '#e5a54d', '#345a9a'][i], i * 0.75);
const buf = await new GLTFExporter().parseAsync(sculpture, { binary: true });
await writeFile(folder + '三环装置.glb', new Uint8Array(buf));
await writeFile(folder + '错误文件.glb', 'invalid');
const code = await build({
  stdin: {
    contents: `
  export * from './src/lib/orders';
  export * from './src/lib/orderChanges';
  export * from './src/scene/imported';
  export * from './src/lib/layoutTemplates';
  export * from './src/lib/priceSeed';
  export * from './src/lib/briefParser';
  export * from './src/lib/planDoc';
`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
});
const api = await import('data:text/javascript;base64,' + Buffer.from(code.outputFiles[0].contents).toString('base64'));
assert.ok(api.checkGlb(buf) > 4500);
assert.throws(() => api.checkGlb(new ArrayBuffer(20)));
const source = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, new DataView(buf).getUint32(12, true))));
for (const change of [
  (d) => (d.buffers[0].uri = 'https://example.invalid/asset.bin'),
  (d) => (d.images = [{ uri: 'remote.png' }]),
  (d) => (d.nodes[0].children = [0]),
  (d) => (d.accessors[0].count = 1e9),
]) {
  const data = structuredClone(source);
  change(data);
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const broken = buf.slice(0);
  new DataView(broken).setUint32(12, encoded.length, true);
  new Uint8Array(broken, 20, encoded.length).set(encoded);
  assert.throws(() => api.checkGlb(broken));
}
console.log('GLB 场景、外部引用、异常层级、面数限制通过');
const tpl = api.LAYOUT_TEMPLATES[0],
  boundary = [
    [0, 0],
    [tpl.refW, 0],
    [tpl.refW, tpl.refH],
    [0, tpl.refH],
  ];
const points = api.generatePointsFromTemplate(tpl.key, boundary);
const brief = { ...api.quickBrief('室内开幕'), projectName: '测试', date: '2027-05-16' };
const table = api.createSeedPriceTable();
const p = {
  id: 'test',
  name: '订单测试',
  points,
  venue: api.buildVenueFromTemplate(tpl, boundary, 'x', 1600, 1000),
  brief,
  plan: api.composePlan(brief, points),
  feeRows: [],
  discountType: 'none',
  priceTableId: table.id,
};
let o = api.freeze(p, table, 'sample.zip', '经办甲', '主办乙', '');
const old = o.versions[0].basis;
const updated = structuredClone(p);
updated.points[0].x += 0.25;
const moved = api.orderChanges(old, api.basis(updated, table));
assert.equal(moved.amount, '含税总价不变');
assert.match(moved.locations.join(' '), /位置/);
updated.points[0].qty++;
const revised = api.basis(updated, table);
assert.match(api.orderChanges(old, revised).amount, /\+/);
assert.match(api.orderChanges(revised, old).amount, /-/);
assert.ok(api.orderChanges(old, revised).rows.length);
assert.equal(api.orderChanges('[]', old), null);
console.log('改位不加价、增减数量、旧版兼容通过');
const change = (k, amount = '', changed = false) => api.progress(o, k, '甲', '已核对单据', amount, changed);
assert.throws(() => change('payment', '100'));
assert.throws(() => change('advance', '', true));
o = change('advance');
o = change('payment', '100');
assert.throws(() => change('cancel'));
assert.throws(() => change('refund', '101'));
assert.throws(() => change('payment', '-1'));
o = change('refund', '100');
assert.equal(change('cancel').status, '已取消');
o = change('advance');
o = change('advance');
o = change('return');
assert.equal(o.status, '待搭建');
o = change('advance');
o = change('advance');
assert.throws(() => change('advance'));
o = change('payment', o.versions[0].total);
o = change('advance');
assert.equal(o.status, '已结单');
assert.throws(() => change('advance'));
assert.throws(() => api.freeze(p, table, 'sample.zip', '甲', '乙', '修订', o));
assert.ok(!api.workTicket(o).includes('¥'));
console.log('待确认禁收款、错版阻断、超额退款、取消、整改、尾款与结单通过');

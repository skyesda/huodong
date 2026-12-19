import { build } from 'esbuild';
import assert from 'node:assert/strict';

// 直接编译业务模块到内存，和应用共用 TypeScript 源文件。
const bundle = await build({
  stdin: {
    contents: `
    export * from './src/lib/layoutTemplates';
    export * from './src/lib/geometry';
    export * from './src/lib/commands';
    export * from './src/lib/bom';
    export * from './src/lib/priceSeed';
    export * from './src/lib/quote';
    export * from './src/lib/footprint';
    export * from './src/lib/planDoc';
    export * from './src/scene/layout';
    export * from './src/scene/calibration';
    export * from './src/lib/briefParser';
    export * from './src/lib/creative';
    export * from './src/lib/arrange';
    export {Vector3} from 'three';
  `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});
const api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
assert.equal(api.quickBrief('我们是滨江新区管委会，准备在一楼大厅办开幕式。').clientName, '滨江新区管委会');
const offsets = api.footprint({ qty: 5, spec: { w: 1, d: 1 } });
assert.deepEqual(api.unitOffset(offsets, 3), { x: -0.61, z: 0.75 });
assert.deepEqual(api.unitOffset(offsets, 4), { x: 0.61, z: 0.75 });
const guard = api.normalizedDesign({
  color: '#ffffff',
  lightColor: 'red',
  lightPower: 400,
  seats: 3.1,
  width: -1,
  concept: '成本预算3万元',
  extras: [{ sku: 'bad', qty: -2 }],
  moves: [{ index: 1, x: 0, y: -7 }],
});
assert.deepEqual(guard, {});
const override = api.limitExtras(
  {
    title: '再见',
    seats: 120,
    width: 28,
    extras: [
      { sku: 'M-LIGHT-01', qty: 6 },
      { sku: 'M-TABLE-01', qty: 4 },
    ],
  },
  '保持主题名，新增两台帕灯，保留长桌。'
);
assert.deepEqual(override, { extras: [{ sku: 'M-LIGHT-01', qty: 2 }] });
assert.deepEqual(api.limitExtras(override, '不加2台帕灯，只改颜色。'), {});
console.log('AI 配色、文案、数量、点位和未授权增配过滤通过');
const table = api.createSeedPriceTable();
const version = table.versions[0];
assert.equal(api.quickBrief('历史街区的室内展厅办品牌展').venueType, 'indoor');
for (const prompt of ['非遗体验', '手作工坊', '创意摊位']) assert.equal(api.quickBrief(prompt).eventType, 'market');
for (const prompt of ['品牌快闪', '主题展陈', '品牌展']) assert.equal(api.quickBrief(prompt).eventType, 'launch');
for (const [prompt, key] of [
  ['街区陶艺市集开幕，含手作体验', 'market_street'],
  ['室内文旅推介，品牌展陈', 'brand_show'],
]) {
  const brief = api.quickBrief(prompt);
  assert.equal(api.recommendTemplate(brief.eventType, brief.venueType), key);
}
const plan = [
  [1.1, 1.2],
  [16, 1.4],
  [12, 10],
  [4, 9.4],
];
const fit = {
  plan,
  image: [
    [0.21, 0.43],
    [0.8, 0.425],
    [0.91, 0.91],
    [0.07, 0.88],
  ],
  fov: 52,
  vertical: 1,
};
for (const aspect of [1.6, 0.62]) {
  const camera = api.cameraFor(fit, aspect);
  fit.plan.forEach(([x, z], i) => {
    const point = new api.Vector3(x, 0, z).project(camera);
    assert.ok(Math.abs((point.x + 1) / 2 - fit.image[i][0]) < 1e-8);
    assert.ok(Math.abs((1 - point.y) / 2 - fit.image[i][1]) < 1e-8);
    assert.ok(new api.Vector3(x, 1, z).project(camera).y > point.y);
  });
}
assert.throws(() => api.cameraFor({ ...fit, image: [fit.image[0], fit.image[0], ...fit.image.slice(2)] }, 1.6));
const rgba = new Uint8ClampedArray(200 * 120 * 4).fill(255);
for (const [x, y, w, h] of [
  [23, 13, 4, 4],
  [35, 43, 80, 3],
  [175, 23, 3, 60],
]) {
  for (let i = 0; i < w; i++)
    for (let j = 0; j < h; j++) {
      const ix = ((y + j) * 200 + x + i) * 4;
      rgba.fill(0, ix, ix + 3);
    }
}
const found = api.findStructures(rgba, 200, 120, {
  boundary: [
    [0, 0],
    [20, 0],
    [20, 12],
    [0, 12],
  ],
});
assert.deepEqual(
  found.map(({ x, y, w, d }) => [x, y, w, d]),
  [
    [3.5, 4.3, 8, 0.3],
    [17.5, 2.3, 0.3, 6],
    [2.3, 1.3, 0.4, 0.4],
  ]
);
console.log('场景推荐、横竖照片四点投影、错误标注与平面墙柱识别通过');
for (const tpl of api.LAYOUT_TEMPLATES) {
  const boundary = [
    [0, 0],
    [tpl.refW, 0],
    [tpl.refW, tpl.refH],
    [0, tpl.refH],
  ];
  const venue = api.buildVenueFromTemplate(tpl, boundary, 'plan', 1600, 1000);
  const points = api.generatePointsFromTemplate(tpl.key, boundary);
  if (tpl.key === 'opening_indoor') {
    const brief = api.quickBrief('室内开幕式，领导致辞台预留 4 个话筒位。');
    const loaded = api.generatePointsFromTemplate(tpl.key, boundary, brief);
    const podium = loaded.find((p) => p.icon === 'lectern');
    const stage = loaded.find((p) => p.icon === 'stage');
    assert.equal(podium.rigId, stage.id);
    assert.equal(podium.elevation, stage.spec.h);
    assert.deepEqual(api.validateLayout(loaded, venue), []);
    const doc = api.composePlan({ ...brief, headcount: 160 }, loaded, tpl.label);
    assert.ok(JSON.stringify(doc).includes('预计到场 160 人，当前布置单椅 48 把'));
    const line = api.buildBom(loaded, version).find((r) => r.sku === 'M-PODIUM-01');
    assert.equal(line.qty, '1.00');
    assert.match(line.material, /话筒支架/);
    assert.equal(
      api.generatePointsFromTemplate(tpl.key, boundary, api.quickBrief('本次活动无需致辞台。')).length,
      points.length
    );
    const draft = structuredClone(loaded);
    const moved = draft.find((p) => p.id === stage.id);
    moved.spec.h = 0.65;
    moved.rotation = 90;
    api.followRig(loaded, draft);
    const child = draft.find((p) => p.id === podium.id);
    assert.equal(child.elevation, 0.65);
    assert.equal(child.rotation, 90);
    assert.equal(child.x, 8.61);
    draft.splice(draft.indexOf(moved), 1);
    api.followRig(loaded, draft);
    assert.equal(child.elevation, 0);
    assert.equal(child.rigId, undefined);
    console.log('致辞台需求、四话筒位、计价与舞台转动、升降和移除联动通过');
  }
  const project = {
    points,
    venue,
    feeRows: [],
    brief: { style: 'grand', venueType: tpl.venueType, clientName: 'private' },
    discountType: 'none',
    templateKey: tpl.key,
  };
  if (tpl.key === 'market_street') {
    const candidate = {
      ...project,
      brief: {
        ...api.quickBrief('街区纸艺市集'),
        budget: '1200.00',
        projectName: '纸艺市集',
        special: '深青绿主视觉，纸艺拓印',
        creative: { concept: '深青绿纸艺拓印' },
      },
    };
    for (const [s, n] of [
      ['共四个文创摊位', 4],
      ['8个特色摊位', 8],
      ['十个摊位', 10],
    ]) {
      const request = api.limitExtras({}, s);
      assert.equal(request.stallCount, n);
      const scenario = api.arrange(candidate, table, request);
      const size = scenario.p.points.filter((q) => q.materialSku === 'M-BOOTH-01').length;
      if (n === 4) assert.equal(size, 4);
      else assert.ok(size === n || (size === 6 && scenario.skipped.length > 0));
      assert.equal(api.validateLayout(scenario.p.points, venue).filter((w) => w.level === 'ERROR').length, 0);
      console.log('目标摊位', n, '实际布置', size);
    }
    assert.match(api.marketRoute(candidate.points), /文创摊位 → 非遗摊位 → 陶艺摊位/);
    const updated = api.arrange(
      candidate,
      table,
      {
        ...override,
        color: '#223366',
        lightColor: '#eec574',
        moves: [{ index: points.findIndex((p) => p.materialSku === 'M-BOOTH-01') + 1, x: 0, y: 0 }],
      },
      true
    );
    assert.equal(updated.p.points.length, points.length + 2);
    assert.match(updated.skipped.join(' '), /冲突/);
    assert.equal(updated.p.points.filter((p) => p.materialSku === 'M-LIGHT-01' && p.color === '#eec574').length, 2);
    assert.ok(!updated.p.plan.sections.understanding.includes('深青绿'));
    assert.ok(api.reviewProject(updated.p, table).some((s) => s.includes('超出预算')));
    assert.equal(api.validateLayout(updated.p.points, venue).filter((w) => w.level === 'ERROR').length, 0);
    console.log('AI 对称补光、越界拒绝、文案换色和预算提示通过');
  }
  const rows = api.buildBom(points, version);
  assert.ok(rows.every((row) => row.material && row.material !== '待确认'));
  const panel = points.find((p) => p.materialSku.startsWith('M-BACK-'));
  const findRow = (items) => api.buildBom([panel], { ...version, items })[0];
  assert.equal(findRow(version.items).qty, (panel.spec.w * panel.spec.h * panel.qty).toFixed(2));
  const oldItems = version.items.map((it) => ({ ...it, ext: {} }));
  assert.equal(findRow(oldItems).qty, (panel.spec.w * panel.spec.d * panel.qty).toFixed(2));
  assert.equal(api.qtyStrOfPoint({ ...panel, qty: 3 }, '㎡', 'front'), (panel.spec.w * panel.spec.h * 3).toFixed(2));
  const check = api.validateLayout(points, venue);
  assert.deepEqual(
    check.filter((v) => v.level === 'ERROR'),
    []
  );
  assert.equal(points.filter((p) => api.kind(p) === 'light').length, 4);
  assert.equal(points.filter((p) => api.kind(p) === 'upright').length, 2);
  const quote = api.computeQuote(project, table);
  assert.equal(quote.reconcile.status, 'PASS');
  const rig = points.find((pt) => api.kind(pt) === 'truss');
  const moved = structuredClone(points);
  moved.find((pt) => pt.id === rig.id).x += 0.75;
  api.followRig(points, moved);
  for (const child of points.filter((pt) => pt.rigId === rig.id)) {
    assert.ok(Math.abs(moved.find((p) => p.id === child.id).x - child.x - 0.75) < 0.001);
  }
  assert.equal(quote.lines.find((l) => l.specText.includes('立柱按高')).qty, (rig.elevation * 2).toFixed(2));
  const chair = points.find((pt) => api.kind(pt) === 'chair');
  assert.ok(api.footprint(chair).w > chair.spec.w);
  const blocked = { ...chair, x: tpl.refW * 0.5, y: tpl.refH * 0.58, rotation: 90 };
  assert.ok(api.validateLayout([blocked], venue).some((v) => v.code === 'BLOCK_AISLE'));
  assert.ok(api.validateLayout([{ ...chair, x: 0.35 }], venue).some((v) => v.code === 'OUT_OF_BOUNDARY'));
  const cmd = (p, s) => {
    const parsed = api.parseCommand(s, p, version);
    assert.ok(parsed.ok, s + ': ' + parsed.error);
    return api.applyCommand(p, parsed.action, version).project;
  };
  let next = cmd(project, '生成蓝白科技风 3D 方案，主舞台宽 9 米，添加 2 台帕灯');
  assert.equal(next.brief.style, 'tech');
  assert.equal(next.points[0].spec.w, 9);
  assert.equal(next.points.at(-1).qty, 2);
  assert.equal(next.points.at(-1).materialSku, 'M-LIGHT-01');
  next = cmd(next, '光束灯 1 亮度调到 90%');
  assert.equal(next.points.find((x) => x.name === '光束灯 1').light.power, 90);
  next = cmd(next, '主舞台换成木纹');
  next = cmd(next, '主舞台改成蓝色');
  const after = api.computeQuote(next, table);
  assert.equal(after.reconcile.status, 'PASS');
  assert.ok(after.lines[0].specText.includes('木纹'));
  assert.equal(after.lines[0].subtotal, (next.points[0].spec.d * 9 * Number(after.lines[0].unitPrice)).toFixed(2));
  assert.equal(points[0].spec.w, tpl.points[0].w);
  assert.throws(() => cmd(project, '生成 3D 方案，主舞台宽 7 米，未知操作'));
  const data = JSON.stringify(api.sceneData(next));
  for (const key of ['private', 'clientName', 'budget', 'price', 'feeRows', 'planAssetId', 'rawText'])
    assert.ok(!data.includes(key));
  assert.equal(api.buildBom([chair, { ...chair, id: 'b', finish: '金属' }], version).length, 2);
  console.log(tpl.label, points.length + ' 个点位，几何、灯具、对话、清单、报价和分享字段检查通过');
}

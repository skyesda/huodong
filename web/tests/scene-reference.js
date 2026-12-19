async (page) => {
  // 在 Vite 开发版创建已知相机的空场样片，用来测试配准，非真实客户照片。
  await page.goto(page.url().split('#')[0] + '#/projects/proj_demo1?tab=scene');
  await page.getByRole('button', { name: '全景', exact: true }).waitFor();
  const result = await page.evaluate(async () => {
    const { sceneData } = await import('/src/scene/layout.ts');
    const { Engine } = await import('/src/scene/engine.ts');
    const project = JSON.parse(localStorage.getItem('eventdraft.v1.state')).projects.find((p) => p.id === 'proj_demo1');
    const data = sceneData(project);
    data.points = [];
    data.night = false;
    delete data.photo;
    data.venue.room = { floor: 'oak', color: '#c39c7c', height: 6.6, shell: true };
    const canvas = document.createElement('canvas');
    canvas.width = 1440;
    canvas.height = 900;
    const e = new Engine(canvas, data);
    e.preview = true;
    e.view = null;
    e.camera.fov = 52;
    e.camera.position.set(9, 3.4, 17.5);
    e.controls.target.set(9, 1.9, 4);
    e.camera.updateProjectionMatrix();
    e.controls.update();
    e.render();
    const img = document.createElement('img');
    img.src = canvas.toDataURL('image/png');
    img.id = 'fixture';
    img.style = 'position:fixed;inset:0;z-index:999999;max-width:none;width:1440px;height:900px';
    document.body.appendChild(img);
    await img.decode();
    const plan = [
      [3, 1],
      [15, 1],
      [12.5, 10],
      [5.5, 10],
    ];
    const image = plan.map(([x, z]) => {
      const n = e.camera.position.clone().set(x, 0, z).project(e.camera);
      return [(n.x + 1) / 2, (1 - n.y) / 2];
    });
    e.dispose();
    return { plan, image };
  });
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.locator('#fixture').screenshot({ path: 'output/playwright/premium/hall.png' });
  await page.locator('#fixture').evaluate((img) => img.remove());
  return result;
};

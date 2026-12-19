async (page) => {
  const dir = 'output/playwright/premium/';
  const click = (name) => page.getByRole('button', { name, exact: true }).click({ timeout: 20000 });
  const shot = async (n) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: dir + n + '.png' });
  };
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto(page.url().split('#')[0] + '#/projects/proj_demo1?tab=scene');
  await click('全景');
  await page.getByRole('button', { name: /场地还原/ }).click();
  await page.locator('.ve-editor img').waitFor();
  await click('识别墙柱');
  const message = await page.locator('.ve-message').innerText();
  await click('恢复原标注');
  await click('画墙或柱');
  const rect = await page.locator('.ve-editor').boundingBox();
  const count = await page.locator('.ve-wall').count();
  await page.mouse.move(rect.x + rect.width * 0.05, rect.y + rect.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width * 0.09, rect.y + rect.height * 0.2, { steps: 5 });
  await page.mouse.up();
  if ((await page.locator('.ve-wall').count()) !== count + 1) throw Error('新增墙柱失败');
  await shot('structure');
  await click('恢复原标注');
  await click('照片配准');
  await page.locator('.ve input[type=file]').setInputFiles(dir + 'hall.png');
  await page.locator('.ve-pair img').nth(1).waitFor();
  await page.waitForTimeout(400);
  const plan = [
    [3, 1],
    [15, 1],
    [12.5, 10],
    [5.5, 10],
  ];
  const image = plan.map(([x, z]) => {
    const a = Math.atan(1.5 / 13.5),
      c = Math.cos(a),
      s = Math.sin(a);
    const f = 0.5 / Math.tan((26 * Math.PI) / 180) / (3.4 * s + (17.5 - z) * c);
    return [0.5 + ((x - 9) * f) / 1.6, 0.5 + (3.4 * c - (17.5 - z) * s) * f];
  });
  const marks = [plan.map(([x, z]) => [x / 18, z / 12]), image];
  for (const [j, pts] of marks.entries()) {
    const box = await page.locator('.ve-pair img').nth(j).boundingBox();
    for (const [i, [u, v]] of pts.entries()) {
      const pin = await page
        .locator('.ve-pin')
        .nth(4 * j + i)
        .boundingBox();
      await page.mouse.move(pin.x + pin.width / 2, pin.y + pin.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + u * box.width, box.y + v * box.height, { steps: 5 });
      await page.mouse.up();
    }
  }
  await click('提取地面色');
  await shot('aligned');
  await click('应用场地');
  await page.getByRole('button', { name: '实景', exact: true }).waitFor({ timeout: 7000 });
  await page.waitForTimeout(1200);
  await click('客户预览');
  await shot('matched');
  await click('退出预览');
  const p = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('eventdraft.v1.state')).projects.find((p) => p.id === 'proj_demo1')
  );
  if (!p.venue.photoFit || p.venue.photoFit.share) throw Error('授权默认值错误');
  if (image.some(([u, v], i) => Math.hypot(u - p.venue.photoFit.image[i][0], v - p.venue.photoFit.image[i][1]) > 0.005))
    throw Error('拖动照片锚点有误');
  return { message, room: p.venue.room, image, actual: p.venue.photoFit.image };
};

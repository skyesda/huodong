async (page) => {
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(page.url().split('#')[0] + '#/projects/proj_demo2?tab=scene');
  await click('全景');
  await click('保存方案');
  await page.getByRole('combobox', { name: '切换布置方案' }).getByText('布置方案 1').waitFor({ state: 'attached' });
  await click('环视');
  const box = await page.locator('canvas').boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 24, y - 12, { steps: 6 });
  const intervals = page.evaluate(
    () =>
      new Promise((resolve) => {
        const frames = [];
        function tick(t) {
          frames.push(t);
          if (t - frames[0] < 1500) requestAnimationFrame(tick);
          else resolve(frames.map((t, i) => (i === 0 ? 0 : t - frames[i - 1])).slice(1));
        }
        requestAnimationFrame(tick);
      })
  );
  await page.mouse.move(x + 260, y + 26, { steps: 96 });
  await page.mouse.up();
  const ms = await intervals;
  const avg = ms.reduce((a, b) => a + b, 0) / ms.length;
  await click('全景');
  await click('移动');
  await click('光束灯 1 × 1');
  await page.locator('.toast-host').waitFor({ state: 'hidden' });
  await page.screenshot({ path: 'output/playwright/lights.png' });
  await click('全部点位');
  await click('客户预览');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'output/playwright/demo2-preview.png' });
  await click('退出预览');
  return { viewport: box, samples: ms.length, averageRafMs: +avg.toFixed(1), maxRafMs: Math.max(...ms) };
};

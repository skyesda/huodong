async (page) => {
  const id = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('eventdraft.v1.state')).projects.find(
        (p) => p.name.includes('江岸纸艺周末市集') && p.points.length === 27
      )?.id
  );
  if (!id) throw Error('未找到纸艺市集测试项目');
  await page.setViewportSize({ width: 1480, height: 980 });
  await page.goto(page.url().split('#')[0] + '#/projects/' + id + '?tab=scene');
  await page.reload();
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: 15000 });
  await click('全景');
  await page.waitForTimeout(1500);
  await click('客户交付');
  const dialog = page.getByRole('dialog');
  await dialog.locator('img').first().waitFor({ timeout: 25000 });
  if (await dialog.getByLabel(/已核对上述提醒/).count()) await dialog.getByLabel(/已核对上述提醒/).check();
  const download = page.waitForEvent('download', { timeout: 50000 });
  await click('下载当前客户包');
  const file = await download;
  await file.saveAs('output/playwright/premium/ai-client.zip');
  await page.reload();
  await click('全景');
  return { title: await page.locator('.sc-price').innerText(), name: file.suggestedFilename() };
};

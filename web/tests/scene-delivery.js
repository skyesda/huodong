async (page) => {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const results = [];
  await page.setViewportSize({ width: 1440, height: 940 });
  for (const id of ['demo1', 'demo2']) {
    await page.goto(page.url().split('#')[0] + '#/projects/proj_' + id + '?tab=scene');
    await button('全景').click();
    await page.locator('.toast-host .toast').first().waitFor({ state: 'hidden' });
    await page.waitForTimeout(400);
    const caption = await page.locator('.sc-caption').innerText();
    const price = await page.locator('.sc-price').innerText();
    if (!price.includes('对账通过')) throw new Error(price);
    await page.screenshot({ path: 'output/playwright/' + id + '-editor.png' });
    await button('客户预览').click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'output/playwright/' + id + '-preview.png' });
    await button('退出预览').click();
    await button('导出中心').click();
    await button('开始完整导出').first().click();
    const result = page.locator('.exp-result');
    await result.waitFor({ timeout: 45000 });
    const msg = await result.innerText();
    if (!msg.includes('全部文件通过自检') || !msg.includes('3D 布置全景示意 ✓')) throw new Error(msg);
    const wait = page.waitForEvent('download');
    await result.getByRole('button', { name: '下载' }).last().click();
    const zip = await wait;
    await zip.saveAs('output/playwright/' + id + '.zip');
    results.push({ id, caption, price, zip: zip.suggestedFilename() });
  }
  return results;
};

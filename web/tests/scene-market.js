async (page) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  const dir = 'output/playwright/premium/';
  const click = (name) => page.getByRole('button', { name }).first().click({ timeout: 15000 });
  const shot = async (n) => {
    await page.waitForTimeout(1100);
    await page.screenshot({ path: dir + n + '.png', timeout: 15000 });
  };
  await page.goto(page.url().split('#')[0] + '#/new');
  await click(/使用自绘示例底图/);
  await page.getByRole('button', { name: /改用示例底图/ }).waitFor();
  await click('下一步');
  await page
    .getByPlaceholder(/例如：12 月/)
    .fill('汉口历史街区户外手作创意市集，含非遗体验，预估100人，预算5万元，文艺清新风格。');
  await click('解析需求');
  await click('下一步');
  await click(/图宽 = /);
  if (+(await page.getByLabel('A–B 实际距离（米）').inputValue()) !== 24) throw Error('市集模板推荐失败');
  await click('生成布置方案');
  await page.getByRole('button', { name: '全景', exact: true }).waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: /陶艺摊位/ }).waitFor();
  await page.locator('.toast-host .toast').first().waitFor({ state: 'hidden' });
  await shot('market-editor');
  await click('客户预览');
  await shot('market-stalls');
  await click('观众席');
  await shot('market-eye');
  await click('全景');
  await shot('market-overview');
  await click('退出预览');
  await click('导出与分享');
  const wait = page.waitForEvent('download');
  await click(/离线交互预览/);
  await (await wait).saveAs(dir + 'market.html');
  const result = {
    caption: await page.locator('.sc-caption').innerText(),
    price: await page.locator('.sc-price').innerText(),
  };
  await click('保存方案');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByLabel('套用布局模板').selectOption('brand_show');
  await page.getByRole('button', { name: /品牌故事展板/ }).waitFor({ timeout: 10000 });
  await page.getByLabel('切换布置方案').selectOption({ index: 1 });
  await page.getByRole('button', { name: /陶艺摊位/ }).waitFor({ timeout: 10000 });
  return result;
};

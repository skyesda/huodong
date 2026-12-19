async (page) => {
  const folder = 'output/business/';
  const root = page.url().split('#')[0] + '#/';
  const button = (name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
  const click = async (name) => button(name).click({ timeout: 12000 });
  const shot = async (name) => {
    await page.locator('.toast-host .toast').first().waitFor({ state: 'hidden' });
    await page.waitForTimeout(580);
    await page.screenshot({ path: folder + name + '.png' });
  };
  const tab = (name) => page.getByRole('tab', { name, exact: true }).click({ timeout: 11000 });
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.goto(root);
  await click('深色模式');
  await page.reload();
  await page.getByText('我的布置项目').waitFor();
  if (
    !(await button('深色模式')
      .getAttribute('aria-pressed')
      .then((v) => v === 'true'))
  )
    throw Error('theme');
  await shot('01-home');
  await page.getByTitle('复制项目').first().click();
  await page.getByTitle('打开 3D 布置').first().click({ timeout: 6000 });
  await click('全景');
  await click('组件库');
  await click('导入自有模型');
  const file = page.getByLabel('选择 GLB 模型', { exact: true });
  await file.setInputFiles(folder + '错误文件.glb');
  await page.getByRole('alert').waitFor({ timeout: 8000 });
  await file.setInputFiles(folder + '三环装置.glb');
  await page.getByLabel('计价物料').selectOption('M-SIGN-03', { timeout: 9000 });
  await page.getByLabel(/我有权/).check();
  await shot('02-import');
  await click('保存并放入场地');
  await page.locator('.sc-picker').waitFor({ timeout: 6000 });
  await shot('03-model');
  await page.reload();
  await click('全景');
  await page
    .getByRole('button', { name: /三环装置/ })
    .first()
    .waitFor({ timeout: 8000 });
  await shot('04-saved');
  const save = async (regex, name) => {
    await click('导出与分享');
    const f = page.waitForEvent('download', { timeout: 18000 });
    await page.getByRole('button', { name: regex }).click();
    await (await f).saveAs(folder + name);
  };
  await save(/离线交互预览/, 'sample.html');
  await save(/三维模型/, 'sample.glb');
  await tab('订单交付');
  await page.getByLabel('经办人').fill('测试经办');
  await page.getByLabel(/已核对场地/).check();
  await shot('05-order');
  await click('生成待确认客户包');
  await page.locator('.biz-files').waitFor({ timeout: 65000 });
  await page.reload();
  await page.locator('.biz-files').waitFor({ timeout: 14000 });
  const d = page.waitForEvent('download');
  await page.locator('.biz-files button').first().click();
  await (await d).saveAs(folder + 'sample.zip');
  return { url: page.url(), status: await page.locator('.order-summary').innerText() };
};

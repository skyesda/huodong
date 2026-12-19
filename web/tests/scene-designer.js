async (page) => {
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: 13000 });
  const root = page.url().split('#')[0] + '#/';
  const shot = async (name) => {
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'output/playwright/premium/' + name + '.png' });
  };
  await page.setViewportSize({ width: 1480, height: 980 });
  await page.goto(root + 'new');
  await page.getByRole('button', { name: /使用自绘示例底图/ }).click();
  await page.getByRole('button', { name: /改用示例底图/ }).waitFor();
  await click('下一步');
  await page
    .getByPlaceholder(/例如：12 月/)
    .fill(
      '2027年4月18日，江岸纸艺周末市集在户外广场举办，120人分批到访，预算3万元。亲子拓印、集章和非遗手作结合，六个特色摊位，深青绿色主视觉，傍晚亮灯。'
    );
  await click('AI 策划初稿');
  await page.locator('.design-idea,.design-brief [role=alert]').first().waitFor({ timeout: 51000 });
  if (await page.locator('.design-brief [role=alert]').count())
    throw Error(await page.locator('.design-brief [role=alert]').innerText());
  const title = await page.getByLabel('舞台主标题').inputValue();
  if (!title) throw Error('未生成标题');
  await page.locator('.toast-host .toast').first().waitFor({ state: 'hidden' });
  await shot('ai-brief');
  await click('下一步');
  await page
    .getByRole('button', { name: /图宽 =/ })
    .first()
    .click();
  await click('生成布置方案');
  await page.getByRole('button', { name: '全景', exact: true }).first().waitFor({ timeout: 20000 });
  await page.locator('.toast-host .toast').first().waitFor({ state: 'hidden' });
  await page.waitForTimeout(1000);
  await shot('ai-layout');
  await click('客户预览');
  await shot('ai-stalls');
  await click('退出预览');
  await click('AI 看场');
  const dialog = page.getByRole('dialog');
  await dialog.locator('img').first().waitFor({ timeout: 20000 });
  await page
    .getByLabel('AI 改稿要求')
    .fill('请查看画面，把主视觉换成深靛蓝，灯光改为暖金，保持六个摊位和主题名，新增2台帕灯。检查主屏和通道。');
  await click('AI 看场改稿');
  await dialog.locator('.design-idea,[role=alert]').first().waitFor({ timeout: 58000 });
  if (await dialog.locator('[role=alert]').count()) throw Error(await dialog.locator('[role=alert]').innerText());
  await shot('ai-compare');
  const advice = await dialog.locator('.design-idea').innerText();
  const totals = await dialog.locator('.ai-metrics').innerText();
  await click('对比原稿');
  await click('看修改后');
  if (await dialog.getByLabel(/已核对上述提醒/).count()) await dialog.getByLabel(/已核对上述提醒/).check();
  const download = page.waitForEvent('download', { timeout: 50000 });
  await click('应用并下载客户包');
  const f = await download;
  await f.saveAs('output/playwright/premium/ai-client.zip');
  await page.reload();
  await click('全景');
  const amount = await page.locator('.sc-price b').innerText();
  if (!totals.includes(amount)) throw Error('最终价格与草稿不一致');
  return { title, advice, totals, amount };
};

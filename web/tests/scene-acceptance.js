async (page) => {
  const root = page.url().split('#')[0] + '#/';
  const shot = async (name) => {
    await page.locator('.toast-host .toast').first().waitFor({ state: 'hidden', timeout: 12000 });
    await page.locator('.content-scroll').evaluateAll((nodes) => nodes.forEach((el) => el.scrollTo(0, 0)));
    await page.waitForTimeout(550);
    const body = await page.locator('body').innerText();
    if (
      /TD-0|自检 PASS|未调用模型|AIGC|IndexedDB|本地确定性|流水线|预留接口|写入撤销栈|纯前端|未接入|离线自检/.test(body)
    )
      throw Error('多余提示 ' + name);
    await page.screenshot({ path: 'output/playwright/premium/' + name + '.png', timeout: 16000 });
  };
  const btn = (name) => page.getByRole('button', { name }).first().click({ timeout: 12000 });
  const tab = (name) => page.getByRole('tab', { name }).click({ timeout: 15000 });
  await page.setViewportSize({ width: 1600, height: 1160 });
  await page.goto(root);
  await page.getByText('我的布置项目').waitFor();
  await shot('projects');
  await page.goto(root + 'settings');
  await page.getByLabel('客户或主办方').waitFor();
  await shot('settings');
  await page.goto(root + 'new');
  await btn(/使用自绘示例底图/);
  await page.getByRole('button', { name: /改用示例底图/ }).waitFor();
  await btn('下一步');
  await btn('填入示例需求');
  await btn('解析需求');
  await shot('01-brief');
  await btn('下一步');
  await btn(/图宽 = /);
  const start = Date.now();
  await btn('生成布置方案');
  await page.getByRole('button', { name: '全景', exact: true }).waitFor({ timeout: 32000 });
  const generated = Date.now() - start;
  const amount = await page.locator('.sc-price b').innerText();
  await page.getByRole('button', { name: /致辞台 × 1/ }).waitFor({ timeout: 4000 });
  if (!amount.includes('15,528.36')) throw Error(amount);
  await tab('点位图');
  await page.locator('canvas').first().waitFor();
  await shot('02-map');
  await tab('3D 布置');
  await btn('观众席');
  await btn('客户预览');
  await shot('03-scene');
  await btn('退出预览');
  await tab('效果图');
  await page.getByRole('button', { name: '下载图片' }).first().waitFor({ timeout: 26000 });
  await shot('images');
  await tab('物料与费用');
  await page
    .getByText(/桁架、黑底喷绘布/)
    .first()
    .waitFor({ timeout: 5000 });
  await shot('04-bom');
  await tab('报价');
  await shot('05-quote');
  await btn('导出中心');
  await shot('export');
  await btn('开始完整导出');
  const result = page.locator('.exp-result');
  await result.waitFor({ timeout: 60000 });
  if (!(await result.innerText()).includes('全部文件通过自检')) throw Error(await result.innerText());
  const elapsed = Date.now() - start;
  await shot('complete');
  return { generated, elapsed, amount };
};

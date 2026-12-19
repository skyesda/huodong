async (page) => {
  const root = page.url().split('#')[0] + '#/';
  const button = (name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
  const click = async (name) => button(name).click({ timeout: 13000 });
  const tab = async (name) => page.getByRole('tab', { name, exact: true }).click({ timeout: 8000 });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(root + 'projects/proj_demo1?tab=order');
  await page.getByLabel('经办人').fill('测试经办人');
  await page.getByLabel(/已核对场地/).check();
  await click('生成待确认客户包');
  await page.locator('.biz-files').waitFor({ timeout: 65000 });
  await page.getByLabel('凭据与说明').fill('确认编号 MT-01');
  await page.getByLabel(/已核对线下/).check();
  await click('登记客户确认');
  await page.getByText('待派工', { exact: true }).waitFor({ timeout: 5000 });
  await tab('3D 布置');
  await click('全景');
  await page
    .getByRole('button', { name: /主舞台 ×/ })
    .first()
    .click({ timeout: 6000 });
  const input = page.getByLabel('宽 W', { exact: true });
  await input.fill('9');
  await input.press('Tab');
  await tab('订单交付');
  await page.getByText(/当前方案已变更/).waitFor({ timeout: 7000 });
  await page.getByLabel('凭据与说明').fill('主舞台加宽至九米');
  await page.getByLabel(/已核对场地/).check();
  await click('生成修订版');
  await page.locator('.biz-files button').filter({ hasText: '第 2 版' }).waitFor({ timeout: 60000 });
  await page.reload();
  await page.getByText('待确认', { exact: true }).waitFor({ timeout: 9000 });
  const list = await page.locator('.biz-files').innerText();
  if (!list.includes('16,757.96') || !list.includes('16,376.36')) throw Error(list);
  await page.screenshot({ path: 'output/business/08-revision.png' });
  return list;
};

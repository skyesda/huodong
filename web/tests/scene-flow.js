async (page) => {
  const folder = 'output/business/';
  const shot = async (name) => {
    await page.locator('.toast-host .toast').first().waitFor({ state: 'hidden' });
    await page.waitForTimeout(260);
    await page.screenshot({ path: folder + name + '.png', fullPage: true });
  };
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click({ timeout: 12000 });
  const step = async (label, note) => {
    await page.getByLabel('凭据与说明').fill(note);
    await page.locator('.biz-form input[type=checkbox]').check();
    await click(label);
    await page.getByText(note, { exact: false }).last().waitFor({ timeout: 5500 });
    await page.waitForTimeout(360);
  };
  const mode = async (v) => page.getByLabel('订单操作').selectOption(v);
  await step('登记客户确认', '签单记录 A01');
  await step('派发执行单', '张工 4月17日 13点 东门 卸货区');
  const t = page.waitForEvent('download', { timeout: 15000 });
  await click('下载执行单（不含报价）');
  await (await t).saveAs(folder + 'ticket.txt');
  await step('登记搭建完成', '搭建复核 B02');
  await mode('return');
  await step('退回整改', '标识改高 10 cm');
  await step('登记搭建完成', '调整已完成 B03');
  await step('验收与撤场', '验收签收 C04');
  await page.getByLabel('凭据与说明').fill('未结清');
  await page.locator('.biz-form input[type=checkbox]').check();
  await click('结单');
  await page.getByText('尚有未结款项。').waitFor({ timeout: 5000 });
  await mode('payment');
  const total = (await page.locator('.order-summary h2').last().innerText()).replace(/[^\d.]/g, '');
  await page.getByLabel('金额（元）').fill(total);
  await step('保存收款', '回款凭据 D05');
  await step('结单', '结清与归档 E06');
  await page.reload();
  await page.getByText('已结单', { exact: true }).waitFor({ timeout: 8000 });
  await page.locator('.content-scroll').evaluate((e) => (e.scrollTop = 0));
  await shot('06-closed');
  await click('浅色模式');
  await page.getByText('全部订单 →').click();
  await shot('07-list');
  return { total, rows: await page.locator('.biz-order').count() };
};

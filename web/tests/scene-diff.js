async (page) => {
  const root = page.url().split('#')[0] + '#/';
  await page.setViewportSize({ width: 1440, height: 1090 });
  await page.goto(root + 'projects/proj_demo1?tab=order');
  await page.reload();
  const summary = page.locator('.order-diff summary');
  await summary.click({ timeout: 10000 });
  const d = await page.locator('.order-diff').innerText();
  if (!d.includes('381.60') || !d.includes('360.00') || !d.includes('21.60') || !d.includes('规格') || d.includes('%%'))
    throw Error(d);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('下载变更核对单').click()]);
  await download.saveAs('output/business/change.txt');
  await page.screenshot({ path: 'output/business/09-diff.png' });
  return d;
};

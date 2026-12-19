async (page) => {
  const root = page.url().split('#')[0];
  const dir = 'output/playwright/premium/';
  const plan = dir + 'plan-upload.png';
  const sample = await page.context().newPage();
  await sample.setViewportSize({ width: 1260, height: 840 });
  await sample.setContent(
    '<style>body{margin:0}i{position:absolute;width:42px;height:42px;top:390px;background:#111}</style><i style="left:20px"></i><i style="right:20px"></i>'
  );
  await sample.screenshot({ path: plan });
  await sample.close();
  await page.goto(root + '#/new');
  const click = (name) => page.getByRole('button', { name }).first().click({ timeout: 7000 });
  const files = page.locator('input[type=file]');
  await files.first().setInputFiles(plan);
  await page.getByAltText('平面图预览').waitFor();
  await files.last().setInputFiles(dir + 'hall.png');
  await page.getByText(/已添加 1 张现场照片/).waitFor({ timeout: 5000 });
  await click('下一步');
  await click('填入示例需求');
  await click('解析需求');
  await click('下一步');
  await click(/图宽 = /);
  await page.getByLabel('A–B 实际距离（米）').fill('21');
  await click('生成布置方案');
  await page.getByRole('button', { name: '全景', exact: true }).waitFor({ timeout: 15000 });
  const info = await page.locator('.sc-caption').innerText();
  if (!info.includes('21 × 14 m')) throw Error('上传平面图的尺寸不匹配');
  await click(/场地还原/);
  await click('平面结构');
  await page.locator('.ve-editor img').waitFor({ timeout: 7000 });
  await click('识别墙柱');
  const message = await page.locator('.ve-message').innerText();
  if (!message.includes('2 处')) throw Error(message);
  await click('照片配准');
  const text = await page.locator('.ve').innerText();
  if (!text.includes('hall.png')) throw Error(text.slice(0, 240));
  return { info, message, photo: 'hall.png' };
};

async (page) => {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const results = [];
  const download = async (label, ext) => {
    await button('导出与分享').click();
    const wait = page.waitForEvent('download', { timeout: 12000 });
    await page.getByRole('button', { name: label }).click();
    const f = await wait;
    await f.saveAs('output/playwright/scene.' + ext);
    results.push(f.suggestedFilename());
  };
  await download(/离线交互预览/, 'html');
  await download(/当前视角示意图/, 'png');
  await download(/三维模型/, 'glb');
  return results;
};

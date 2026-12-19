async (page) => {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const field = (name) => page.getByRole('spinbutton', { name, exact: true });
  const assert = (ok, msg) => {
    if (!ok) throw new Error(msg);
  };
  const cmd = async (text) => {
    const input = page.getByPlaceholder(/试试「生成/);
    await input.fill(text);
    await input.press('Enter');
    await page.waitForTimeout(250);
  };
  const point = async (name) => await button(name + ' × 1').click();
  const save = async (name) => {
    await button('命名保存与管理方案').click();
    await page.getByRole('textbox', { name: '方案名称' }).fill(name);
    await button('保存到本机').click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
  };
  const stamp = Date.now().toString().slice(-6);
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.getByRole('tab', { name: '方案', exact: true }).click();
  await cmd('生成 3D 布置方案');
  await button('全景').click();
  await point('主舞台');
  const read = async (name) => Number(await field(name).inputValue());
  const width = await read('宽 W');
  const quote = () => page.locator('.sc-price b').innerText();
  const before = await quote();
  await cmd('主舞台加宽到 9 米');
  assert((await read('宽 W')) === 9, '主舞台尺寸未更改');
  assert(before !== (await quote()), '报价未改变');
  await page.getByRole('combobox', { name: '表面材质' }).selectOption('木纹');
  await button('#2761a9').click();
  await save('蓝色舞台' + stamp);
  await cmd('主舞台加宽到 7 米');
  await button('全部点位').click();
  await cmd('添加 2 台帕灯');
  await button('帕灯 × 2').click();
  await field('亮度 %').fill('48');
  await field('亮度 %').press('Enter');
  assert((await read('亮度 %')) === 48, '亮度未更改');
  await save('加灯方案' + stamp);
  await page.reload();
  const choose = async (name) =>
    page.getByRole('combobox', { name: '切换布置方案' }).selectOption({ label: name + stamp });
  await choose('蓝色舞台');
  await point('主舞台');
  assert((await read('宽 W')) === 9, '方案恢复宽度错误');
  assert((await page.getByRole('combobox', { name: '表面材质' }).inputValue()) === '木纹', '材质未恢复');
  await page.getByRole('tab', { name: '物料与费用' }).click();
  await page
    .getByText(/9×3×0.4m.*木纹.*#2761a9/)
    .first()
    .waitFor({ timeout: 4000 });
  await page.getByRole('tab', { name: /点位图/ }).click();
  await page.getByRole('tab', { name: '3D 布置' }).click();
  await choose('加灯方案');
  await button('帕灯 × 2').click();
  assert((await read('亮度 %')) === 48, '方案切换未恢复灯具');
  await choose('蓝色舞台');
  await button('客户预览').click();
  await button('舞台').click();
  assert(!(await button('保存方案').isVisible()), '只读预览中显示编辑控件');
  await page.keyboard.press('Escape');
  await button('全景').click();
  return { width, before, after: await quote(), stamp };
};

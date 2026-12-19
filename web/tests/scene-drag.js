async (page) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const input = (name) => page.getByRole('spinbutton', { name, exact: true });
  await button('俯视').click();
  const result = [];
  for (const [mode, prop, initial, x, y] of [
    ['移动', '中心 X', 9, 40, 0],
    ['旋转', '旋转角度', 0, 40, 0],
    ['缩放', '宽 W', 8, 38, 0],
    ['升降', '离地高度', 0, 0, -46],
  ]) {
    await button(mode).click();
    await page.mouse.move(560, 369);
    await page.mouse.down();
    await page.mouse.move(560 + x, 369 + y, { steps: 10 });
    await page.mouse.up();
    const val = Number(await input(prop).inputValue({ timeout: 3000 }));
    if (val === initial) throw new Error(mode + ' 未写入');
    await page.getByRole('button', { name: /^撤销/ }).first().click();
    if (Number(await input(prop).inputValue()) !== initial) throw new Error(mode + ' 撤销失败');
    result.push([mode, initial, val]);
  }
  await button('移动').click();
  await input('中心 X').fill('0');
  await input('中心 X').press('Enter');
  await page
    .getByText(/主舞台.*超出场地边界/)
    .first()
    .waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: /^撤销/ }).first().click();
  await button('全景').click();
  return result;
};

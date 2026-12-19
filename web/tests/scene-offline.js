async (page) => {
  const context = page.context();
  await context.setOffline(true);
  try {
    const shots = [];
    for (const name of ['全景', '舞台', '俯视', '入口']) {
      await page.getByRole('button', { name, exact: true }).click();
      await page.waitForTimeout(240);
      shots.push((await page.locator('canvas').screenshot()).length);
    }
    if (new Set(shots).size !== 4) throw new Error('离线视角未改变');
    return shots;
  } finally {
    await context.setOffline(false);
  }
};

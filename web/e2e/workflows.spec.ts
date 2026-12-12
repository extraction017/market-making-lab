import { expect, test } from '@playwright/test'

test('example opens synchronized replay and round-trips through a share link', async ({ page }) => {
  const comparisons: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/compare') comparisons.push(request.url())
  })

  await page.goto('/')
  await expect(page.getByText('ticks after 2 seconds')).toBeVisible()
  await expect(page.locator('.story-number strong')).toHaveText('-12')
  expect(comparisons).toHaveLength(0)
  await page.getByRole('button', { name: 'At fill', exact: true }).click()
  await expect(page.locator('.story-number strong')).toHaveText('+2')

  await page.getByRole('button', { name: 'Inspect the example fill' }).click()
  const replay = page.getByRole('region', { name: 'Session replay' })
  await expect(replay.getByLabel('Replay timeline')).toHaveValue('8')
  await expect(replay.getByRole('heading', { name: 'Order book' })).toBeVisible()
  await replay.focus()
  await page.keyboard.press('ArrowRight')
  await expect(replay.getByLabel('Replay timeline')).toHaveValue('9')

  await page.getByRole('button', { name: 'Save replay' }).click()
  await expect(page.getByText('Replay saved to the notebook.', { exact: true })).toBeVisible()
  await page.getByLabel('More session actions').click()
  await page.getByRole('button', { name: 'Share replay' }).click()
  const url = await page.getByRole('dialog').getByLabel('Replay link').inputValue()
  await page.goto(url)
  await expect(page.getByLabel('Replay timeline')).toHaveValue('9')
  await expect(page.getByText('Verified', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Notebook' }).click()
  await expect(page.getByText('Seed 42 · Event 9')).toBeVisible()
  await page.goBack()
  await expect(page.getByLabel('Replay timeline')).toHaveValue('9')
})

test('inventory sweep explains infeasibility and replays its holdout winner', async ({ page }) => {
  await page.goto('/#research')
  await page.getByRole('button', { name: 'Load inventory example' }).click()
  const minimum = page.getByLabel('Minimum mean filled volume on search seeds (units)')
  await minimum.fill('12000')
  await page.getByRole('button', { name: 'Run sweep' }).click()
  await expect(page.getByRole('alert')).toContainText('highest search mean')
  await minimum.fill('70')
  await page.getByRole('button', { name: 'Run sweep' }).click()
  await expect(page.getByRole('heading', { name: 'Holdout verdict' })).toBeVisible()
  await expect(page.locator('.holdout')).toContainText('+1,426.6')

  await page.getByRole('button', { name: 'Risk frontier', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Closeout P&L', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Marked P&L', exact: true }).click()
  await expect(page.locator('.frontier-figure figcaption')).toContainText('marked P&L')

  await page.getByRole('button', { name: 'Replay first holdout seed' }).click()
  await expect(page.getByRole('region', { name: 'Session replay' })).toContainText('Seed 66')
  await page.getByRole('button', { name: 'Diagnostics', exact: true }).click()
  await page.getByRole('button', { name: 'Quote signals' }).click()
  await page.getByLabel('Diagnostics run').selectOption('variant')
  await expect(page.getByText('Finite-horizon inventory control', { exact: true })).toBeVisible()
})

test('stock replay compares the demo on mobile and reopens it offline', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const requests: string[] = []
  page.on('request', request => requests.push(new URL(request.url()).pathname))
  await page.goto('/#stocks')
  await page.getByRole('button', { name: 'Open five-day demo' }).click()
  await expect(page.getByRole('heading', { name: /Market tape/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tape sources' })).toHaveAttribute('aria-expanded', 'false')
  await page.getByRole('button', { name: 'Next market event' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Quote' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Paired comparison', exact: true }).click()
  await page.getByRole('button', { name: 'Run paired comparison' }).click()
  await expect(page.getByRole('button', { name: 'Next hypothetical fill' })).toBeEnabled()
  expect(requests).not.toContain('/api/compare')
  expect(requests).not.toContain('/api/replay-example')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await page.getByRole('button', { name: 'Tape sources' }).click()
  await page.getByRole('button', { name: 'Enable offline app' }).click()
  await expect(page.getByRole('button', { name: 'Offline app ready' })).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Open five-day demo' }).click()
  await expect(page.getByRole('heading', { name: /Market tape/ })).toBeVisible()
})

test('market preview sends the active seed and phase program to the workbench', async ({ page }) => {
  await page.goto('/#market')
  const seed = page.getByLabel('Market seed')
  await seed.fill('47')
  const preview = page.waitForResponse(response => response.url().includes('/api/market?seed=47') && response.ok())
  await page.getByRole('button', { name: 'Generate tape' }).click()
  await preview
  await page.getByRole('button', { name: 'Run comparison', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Session replay' })).toContainText('Seed 47')
  await expect(page.getByLabel('Experiment', { exact: true })).toHaveValue('REGIME')
})

import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { candidate, followHostTheme, getBox, init, panel, scrollExpand, setCandidates, theme } from './util'

const conf = `
[InputPanel]
NormalColor=#ffffff
HighlightCandidateColor=#fbdd81

[InputPanel/TextMargin]
Left=5
Right=5
Top=4
Bottom=4

[InputPanel/ContentMargin]
Left=10
Right=10
Top=6
Bottom=6

[InputPanel/Background]
Color=#565d5d
`

function setClassicTheme(page: Page, text: string) {
  return page.evaluate(text => window.fcitx.setClassicTheme(text, {}), text)
}

test('Classic theme replaces the default look and None restores it', async ({ page }) => {
  await init(page)
  await followHostTheme(page, 'macOS', 26)
  await setClassicTheme(page, conf)
  await expect(theme(page)).toHaveClass(/fcitx-classicui/)
  await expect(theme(page)).not.toHaveClass(/fcitx-macos/)
  await setCandidates(page, [
    { text: '你好' },
    { text: '拟好' },
  ], 0)
  await expect(page.locator('.fcitx-decoration')).toHaveCSS('background-color', 'rgb(86, 93, 93)')
  await expect(candidate(page, 0).locator('.fcitx-text')).toHaveCSS('color', 'rgb(251, 221, 129)')
  await expect(candidate(page, 1).locator('.fcitx-text')).toHaveCSS('color', 'rgb(255, 255, 255)')

  await setClassicTheme(page, '')
  await expect(theme(page)).not.toHaveClass(/fcitx-classicui/)
  await expect(theme(page)).toHaveClass(/fcitx-macos-26/)
})

test('Theme values cannot inject CSS', async ({ page }) => {
  await init(page)
  await setClassicTheme(page, `[InputPanel]\nNormalColor=#ffffff; } body { visibility: hidden } x {\n`)
  await expect(page.locator('body')).toHaveCSS('visibility', 'visible')
  await setCandidates(page, [
    { text: '你好' },
    { text: '拟好' },
  ], 0)
  // Like Fcitx, the leading 6 hex digits are taken and the rest is ignored.
  await expect(candidate(page, 1).locator('.fcitx-text')).toHaveCSS('color', 'rgb(255, 255, 255)')
})

test('Colors in "R G B" form are accepted', async ({ page }) => {
  await init(page)
  await setClassicTheme(page, `[InputPanel]\nNormalColor=255 0 0\n[InputPanel/Background]\nColor=0 0 255\n`)
  await setCandidates(page, [
    { text: '你好' },
    { text: '拟好' },
  ], 0)
  await expect(candidate(page, 1).locator('.fcitx-text')).toHaveCSS('color', 'rgb(255, 0, 0)')
  await expect(page.locator('.fcitx-decoration')).toHaveCSS('background-color', 'rgb(0, 0, 255)')
})

test('Expanded candidates keep the scroll mode width', async ({ page }) => {
  await init(page)
  await setClassicTheme(page, conf)
  await scrollExpand(page, Array.from({ length: 30 }, (_, i) => `候选${i}`))
  const box = await getBox(panel(page))
  expect(box.width).toBeLessThanOrEqual(400)
  // Rows wrap instead of growing one long line.
  const first = await getBox(candidate(page, 0))
  const last = await getBox(candidate(page, 29))
  expect(last.y).toBeGreaterThan(first.y)
})

test('User CSS is loaded after the classic theme so it can override it', async ({ page }) => {
  await init(page)
  await setClassicTheme(page, conf)
  const order = await page.evaluate(() =>
    [
      ...document.head.querySelectorAll('#fcitx-style, #fcitx-classicui, #fcitx-user'),
    ].map(e => e.id))
  expect(order).toEqual(['fcitx-style', 'fcitx-classicui', 'fcitx-user'])
})

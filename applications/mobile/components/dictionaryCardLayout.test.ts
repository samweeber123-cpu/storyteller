import assert from "node:assert/strict"

import { test } from "vitest"

import { getDictionaryCardLayout } from "./dictionaryCardLayout"

const phone = {
  window: { width: 390, height: 844 },
  insets: { top: 59, bottom: 34 },
}
const unfolded = {
  window: { width: 704, height: 1000 },
  insets: { top: 80, bottom: 20 },
}

test("sits below a word near the top", () => {
  const layout = getDictionaryCardLayout({
    ...unfolded,
    x: 300,
    menuTop: 200,
    selectionBottom: 290,
  })
  assert.deepEqual(layout, { width: 380, left: 110, top: 298, maxHeight: 300 })
})

test("sits above the menu for a word near the bottom", () => {
  const layout = getDictionaryCardLayout({
    ...unfolded,
    x: 300,
    menuTop: 800,
    selectionBottom: 890,
  })
  assert.equal(layout.bottom, 208)
  assert.equal(layout.top, undefined)
})

test("stays on screen for words at the edges", () => {
  for (const { window, insets } of [phone, unfolded]) {
    for (const x of [0, window.width]) {
      for (
        let y = insets.top + 40;
        y < window.height - insets.bottom;
        y += 20
      ) {
        const { left, width, top, bottom, maxHeight } = getDictionaryCardLayout(
          { window, insets, x, menuTop: y - 40, selectionBottom: y + 24 },
        )
        assert.ok(left >= 16 && left + width <= window.width - 16)
        assert.ok(maxHeight >= 200, `only ${maxHeight} high at ${y}`)
        if (top !== undefined) {
          assert.ok(top + maxHeight <= window.height - insets.bottom)
        } else {
          assert.ok(window.height - bottom - maxHeight >= insets.top)
        }
      }
    }
  }
})

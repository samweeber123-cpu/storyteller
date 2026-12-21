const margin = 16
const gap = 8
const maxWidth = 380
const maxHeight = 300

type Options = {
  x: number
  menuTop: number
  selectionBottom: number
  window: { width: number; height: number }
  insets: { top: number; bottom: number }
}

/**
 * Places the dictionary card below the selected text, or above the selection
 * menu when there's more room there, so it never covers the selected word.
 */
export function getDictionaryCardLayout({
  x,
  menuTop,
  selectionBottom,
  window,
  insets,
}: Options) {
  const width = Math.min(maxWidth, window.width - 2 * margin)
  const left = Math.max(
    margin,
    Math.min(x - width / 2, window.width - width - margin),
  )

  const roomAbove = menuTop - gap - insets.top
  const roomBelow = window.height - insets.bottom - selectionBottom - 2 * gap
  const fitsBelow = roomBelow >= maxHeight || roomBelow >= roomAbove

  return fitsBelow
    ? {
        width,
        left,
        top: selectionBottom + gap,
        maxHeight: Math.min(maxHeight, roomBelow),
      }
    : {
        width,
        left,
        bottom: window.height - menuTop + gap,
        maxHeight: Math.min(maxHeight, roomAbove),
      }
}

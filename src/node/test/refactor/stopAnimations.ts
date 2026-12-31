/**
 * Stops the animations and transitions that the browser runs in the page, and turns those of its styles off. It runs in
 * the page, as the argument of `page.evaluate` of Playwright
 */
export function stopAnimations(): void {
  // An element with these styles would get into the snapshots
  const styleSheet = new CSSStyleSheet()
  // With a transition-duration of 0 instead, a transition that runs already would go on, and one with a delay would
  // still change the element only after the delay
  styleSheet.replaceSync(
    '*, *::before, *::after { animation-name: none !important; transition-property: none !important }',
  )
  // After an earlier snapshot, the page has this sheet already. With one more for each snapshot, the browser would
  // apply more and more rules to every element
  const { cssText } = styleSheet.cssRules[0]
  if (
    !document.adoptedStyleSheets.some(
      o => o.cssRules.item(0)?.cssText === cssText,
    )
  ) {
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, styleSheet]
  }
  // The styles do not stop the animations that scripts have started
  for (const animation of document.getAnimations()) {
    if (animation.effect?.getComputedTiming().endTime === Infinity) {
      // The method finish would throw, because an endless animation has no end
      animation.cancel()
    } else {
      animation.finish()
    }
  }
}

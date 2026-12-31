type Report = (source: string, html: string) => void

/**
 * Calls the function `callbackName` of the window for each element of the page that cannot load its file, such as an
 * image, also inside a shadow tree. It gives the text `element error` and the HTML of the element.
 * It runs in the page before the scripts of the page, as the argument of `page.addInitScript` of Playwright
 */
export function reportElementErrors(callbackName: string): void {
  function handleError({ target }: Event) {
    // An error of a script gives an event of the same name, whose target is the window
    if (target instanceof Element) {
      const callbacks = window as unknown as Record<string, Report>
      callbacks[callbackName]('element error', target.outerHTML)
    }
  }

  // With capture, the listener runs before those of the page, so the page cannot stop the event before it. The event
  // also needs capture to reach window, because it does not bubble
  window.addEventListener('error', handleError, { capture: true })

  // The event of an element inside a shadow tree does not leave this tree, so each tree needs the listener too
  // eslint-disable-next-line @typescript-eslint/unbound-method -- The function below gives it the element as `this`
  const attachShadowOriginal = Element.prototype.attachShadow
  // eslint-disable-next-line sonarjs/class-prototype -- Element is a class of the browser
  Element.prototype.attachShadow = function attachShadow(init) {
    const tree = attachShadowOriginal.call(this, init)
    watchTree(tree)
    return tree
  }

  // A shadow tree that the HTML itself holds, in a template with shadowrootmode, comes without a call of attachShadow
  const observer = new MutationObserver(records => {
    if (document.readyState === 'loading') {
      // The browser can add an element in one step and its shadow tree in a later one, for which there is no record
      watchTreesIn(document)
    } else {
      for (const { addedNodes } of records) {
        addedNodes.forEach(watchTreesIn)
      }
    }
  })
  observer.observe(document, { childList: true, subtree: true })
  // The last trees of a page can come after the last record
  document.addEventListener('readystatechange', () => {
    watchTreesIn(document)
  })

  /** Watches the shadow trees of the node itself and of all elements inside it */
  function watchTreesIn(root: Node) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
    for (let node: Node | null = root; node; node = walker.nextNode()) {
      if (node instanceof Element && node.shadowRoot) {
        watchTree(node.shadowRoot)
      }
    }
  }

  function watchTree(tree: ShadowRoot) {
    // For a tree that is watched already, these two calls change nothing
    tree.addEventListener('error', handleError, { capture: true })
    observer.observe(tree, { childList: true, subtree: true })
    watchTreesIn(tree)
  }
}

type Callback = (source: string, ...values: unknown[]) => void

/**
 * Calls the function `callbackName` of the window for each error of the window from now on. It gives the kind of the
 * error, such as `console.warn`, and what the page gave. The doc comment of subscribeJsErrors lists the kinds.
 * It runs in the page, as the argument of `page.addInitScript`, `frame.evaluate`, and `frame.waitForFunction` of
 * Playwright. The last of them calls it again until it returns true
 */
// eslint-disable-next-line max-lines-per-function, sonarjs/no-invariant-returns -- The page gets only the text of this function, so everything that it calls has to be declared inside it. And waitForFunction needs the true
export function reportErrors(callbackName: string): true {
  const globals = window as unknown as Record<string, unknown>
  const watchedName = `${callbackName}_watched`
  if (watchedName in globals) {
    // An earlier run watches this window already
    return true
  }

  function report(source: string, ...values: unknown[]) {
    // Playwright has added the callback to the window, and promises only that it works there, so it has to stay there. Up
    // to version 1.52, it looks itself up in the window at each call. If a frame is going to another url, the document
    // that it leaves does not get the callback, so nothing reports the errors of this document
    const callback = globals[callbackName] as undefined | Callback
    callback?.(source, ...values)
  }

  const consoleOriginal = { ...console }
  for (const method of ['warn', 'error'] as const) {
    console[method] = (...args: unknown[]) => {
      report(`console.${method}`, ...args)
      consoleOriginal[method](...args)
    }
  }
  console.assert = (condition?: boolean, ...args: unknown[]) => {
    if (!condition) {
      // Many assertions have no message, so only the stack shows which one has failed
      report('console.assert', ...args, new Error('Assertion failed'))
    }
    consoleOriginal.assert(condition, ...args)
  }

  // The event of an element in a slot comes to the listener of the window and to that of the shadow tree with the slot
  const eventsReported = new WeakSet<Event>()

  function handleError(event: Event & { error?: unknown; message?: string }) {
    if (eventsReported.has(event)) {
      return
    }
    eventsReported.add(event)
    const { target, error, message } = event
    if (target === window) {
      report('window error', error ?? message)
    } else {
      // An element that cannot load its file gives this event too. An element that another window has created is no
      // instance of the class Element of this window
      report('element error', (target as Element).outerHTML)
    }
  }

  function handleRejection({ reason }: PromiseRejectionEvent) {
    report('window unhandledrejection', reason)
  }

  function watchDocument() {
    // Firefox opens the first page of a frame in the window of its blank document, so the window has a new document then
    observer.observe(document, { childList: true, subtree: true })
    // The last shadow trees of a page can come after the last record of the observer
    watchTreesIn(document)
  }

  /** Adds the listeners. A second call changes nothing, unless they have been removed */
  function listen() {
    // With capture, these listeners run before those of the page, so the page cannot stop the events before them. The
    // error of an element and readystatechange also need capture to reach window, because these events do not bubble
    const options = { capture: true }
    window.addEventListener('error', handleError, options)
    window.addEventListener('unhandledrejection', handleRejection, options)
    window.addEventListener('readystatechange', watchDocument, options)
  }

  /* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-deprecated -- Each of these methods is called
     with its own `this`, and pages still call write and writeln, although they are deprecated */

  // A page that demands Trusted Types refuses a plain text in write, also an empty one
  const { trustedTypes } = window as unknown as {
    trustedTypes?: { emptyHTML: string }
  }
  const emptyHTML = trustedTypes?.emptyHTML ?? ''

  // The method document.open() removes all listeners of the document and of its window. The methods write and writeln
  // open the document too if it is loaded, and a script in the text that they get can throw at once
  const { open, write } = Document.prototype
  Document.prototype.open = new Proxy(open, {
    apply(method, self, args) {
      const result: unknown = Reflect.apply(method, self, args)
      listen()
      return result
    },
  })
  for (const name of ['write', 'writeln'] as const) {
    Document.prototype[name] = new Proxy(Document.prototype[name], {
      apply(method, self: Document, args) {
        // Without a text, this call only opens the document, if the call below would open it
        write.call(self, emptyHTML)
        listen()
        Reflect.apply(method, self, args)
      },
    })
  }

  // The error event of an element inside a shadow tree does not leave this tree, so each tree needs the listener too
  Element.prototype.attachShadow = new Proxy(Element.prototype.attachShadow, {
    apply(method, self, args) {
      const tree = Reflect.apply(method, self, args) as ShadowRoot
      watchTree(tree)
      return tree
    },
  })

  /* eslint-enable @typescript-eslint/unbound-method, @typescript-eslint/no-deprecated */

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
  listen()
  watchDocument()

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

  // Set only here, so if something above has thrown, the next run throws too
  globals[watchedName] = true
  return true
}

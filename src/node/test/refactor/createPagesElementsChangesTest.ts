import * as fs from 'fs'
import type { Page } from 'playwright'
import { LockerWithId } from 'src/common/async/Locker'
import { delay } from 'src/common/async/wait/delay'
import { getNormalizedObject } from 'src/common/object/getNormalizedObject'
import { applyExcludeFilters } from './applyExcludeFilters'
import {
  createCDPSession,
  destroyCDPSession,
  forcePseudoClasses,
} from './forcePseudoClasses'
import { getAllElements } from './getAllElements'
import { getElementsStyleDiff } from './getElementsStyleDiff'
import { getPagesDiff } from './getPagesDiff'
import { loadJson } from './loadJson'
import { type ObjectTransform, objectTransform } from './objectTransform'
import { saveJson } from './saveJson'
import { stopAnimations } from './stopAnimations'
import type {
  PagesElementsChangesEndOptions,
  PagesElementsChangesTest,
  PageElement,
  GetAllElementsArgs,
  GetAllElementsFilters,
  PagesElements,
  PagePseudoState,
  PageElementStyle,
} from './types'

export type PagesElementsChangesTestOptions = {
  /** The file for the snapshots if they differ from the expected result */
  actualResultFile: string
  /** The file with the snapshots that the test expects. The first run of the test writes it */
  expectedResultFile: string
  /** The file for the differences between the two */
  diffResultFile?: null | string
  /**
   * What the snapshots leave out or change. The filters excludeAttrs, excludeIds, excludeClasses, and excludeStyles are
   * also applied to the expected result, so you can add them later. Only an id that fixAttrs has changed can be a
   * problem then, because the file holds the changed id, and the pattern of excludeIds may not match it. In this case,
   * and after any other change of the filters, delete the file expectedResultFile, and the next run writes it anew
   */
  filters?: null | GetAllElementsFilters
  /**
   * Changes the values of the snapshots, as the function objectTransform does. The file of the expected result holds
   * the changed values, and the test passes them to transform again when it loads the file. If transform gets such a
   * value, it must not change it a second time
   */
  transform?: null | ObjectTransform
  /**
   * The states in which each page gets a snapshot, for example as it is and with `hover`. By default, and with an empty
   * list, a page gets one snapshot as it is. Never list the same pseudo-classes twice, because they name the snapshot
   * in the result
   */
  pseudoStates?: null | PagePseudoState[]
}

/**
 * Creates a test that finds out whether pages have changed, for example by a refactoring of their styles. It works like
 * `toMatchSnapshot` of Vitest, but a snapshot holds the elements of a page with their attributes, classes, and computed
 * styles. It does not hold the texts between the tags, and nothing from the inside of frames and shadow roots.
 * Call `init` first, then `handlePage` for each page, and `end` at the end
 */
export function createPagesElementsChangesTest(
  options: PagesElementsChangesTestOptions,
): PagesElementsChangesTest {
  const pseudoStates = options.pseudoStates?.length
    ? options.pseudoStates
    : [{ states: [] }]
  // Both have a key for each state, made of the arguments testId, url, and stateId of handlePage
  const snapshotsByState = new Map<string, StateSnapshots>()
  const lockerByState = new LockerWithId<string>()
  let initial: Initial | null = null

  function getInitial(): Initial {
    if (!initial) {
      // Without this error, end would take the expected result for missing, and overwrite its file
      throw new Error(
        '[test][createPagesElementsChangesTest] init should be called before handlePage and end',
      )
    }
    return initial
  }

  return {
    async init(page) {
      initial = await loadInitial(page, options)
    },

    handlePage({ page, testId, url, stateId, filters: filtersOfCall }) {
      const key = JSON.stringify([testId, url.href, stateId])
      const filters = filtersOfCall ?? options.filters
      // A call needs the snapshots of the call before it
      return lockerByState.lock(key, async () => {
        const { expectedPages, defaultStyle } = getInitial()
        const elements = await takeSnapshots(
          page,
          stateId,
          pseudoStates,
          { filters, defaultStyle },
          snapshotsByState.get(key)?.elements,
        )
        const snapshots = { testId, url: url.href, stateId, elements }
        snapshotsByState.set(key, snapshots)
        filterExpectedState(expectedPages, snapshots, pseudoStates, filters)
      })
    },

    async end(endOptions) {
      const { expectedPages } = getInitial()
      const actualPages = applyTransform(
        getPages([...snapshotsByState.values()], pseudoStates),
        options.transform,
      )
      await checkPages(expectedPages, actualPages, options, endOptions)
      return actualPages
    },
  }
}

/** The snapshots of the calls of handlePage with the same arguments */
type StateSnapshots = {
  testId: string
  url: string
  stateId: string
  /** One for each of the pseudo-states */
  elements: PageElement[]
}

/** Puts the snapshots under their keys, and replaces all but the first one of a state by the difference from it */
function getPages(
  snapshots: StateSnapshots[],
  pseudoStates: PagePseudoState[],
): PagesElements {
  const pages: PagesElements = {}
  for (const { testId, url, stateId, elements } of snapshots) {
    // Both are copies. For a testId such as constructor, pages[testId] is at first a property that every object has,
    // which must not get the snapshots
    const urls = { ...pages[testId] }
    const states = { ...urls[url] }
    elements.forEach((element, i) => {
      const diff =
        i === 0 ? element : getElementsStyleDiff(elements[0], element)
      if (diff) {
        states[getStateKey(stateId, pseudoStates[i])] = diff
      }
    })
    urls[url] = states
    pages[testId] = urls
  }
  // Without sorted keys, the file would depend on the order of the calls of handlePage
  return getNormalizedObject(pages, { sortKeys: true })
}

function getStateKey(stateId: string, { states }: PagePseudoState): string {
  return [stateId, ...states].join(':')
}

/** Applies the filters of the new snapshots to the expected snapshots of the same state */
function filterExpectedState(
  expectedPages: PagesElements | null,
  { testId, url, stateId }: StateSnapshots,
  pseudoStates: PagePseudoState[],
  filters: null | undefined | GetAllElementsFilters,
): void {
  const urls = expectedPages?.[testId]
  const states = urls?.[url]
  if (states && filters) {
    const stateKeys = pseudoStates.map(o => getStateKey(stateId, o))
    urls[url] = applyExcludeFilters(states, stateKeys, filters)
  }
}

/** What the test needs before the first snapshot */
type Initial = {
  /**
   * As its file holds it, but each call of handlePage applies its filters to the states that it has taken. Null if
   * there is no such file yet
   */
  expectedPages: PagesElements | null
  /** The styles of the root element of an empty page */
  defaultStyle: PageElementStyle | null | undefined
}

async function loadInitial(
  page: Page,
  { expectedResultFile, filters }: PagesElementsChangesTestOptions,
): Promise<Initial> {
  const pages = (await loadJson(expectedResultFile)) as PagesElements | null
  await page.goto('about:blank')
  // It sets styles for every element. As a part of the default styles, they do not stand in the snapshots
  await page.evaluate(stopAnimations)
  // Without excludeStyles, because the filters of a call of handlePage can keep a style that those of the test exclude
  const { style } = await page.evaluate(getAllElements, {
    filters: { fixStyles: filters?.fixStyles },
  })
  return { expectedPages: pages, defaultStyle: style }
}

function applyTransform(
  pages: PagesElements,
  transform: null | undefined | ObjectTransform,
): PagesElements {
  return transform
    ? (objectTransform(pages, null, null, transform) as PagesElements)
    : pages
}

/**
 * Takes a snapshot of the page in each of the pseudo-states. If there are previous snapshots, a new one holds only what
 * it has in common with the previous one of the same pseudo-state
 */
async function takeSnapshots(
  page: Page,
  stateId: string,
  pseudoStates: PagePseudoState[],
  args: GetAllElementsArgs,
  previous: undefined | PageElement[],
): Promise<PageElement[]> {
  const elements: PageElement[] = []
  // Only Chromium has such sessions, so there is one only if a state needs it
  const cdp = pseudoStates.some(o => o.states.length > 0)
    ? await createCDPSession(page)
    : null
  try {
    /* eslint-disable no-await-in-loop -- The page can be in only one state at a time */
    for (const pseudoState of pseudoStates) {
      const timeStart = performance.now()
      if (cdp) {
        await forcePseudoClasses(cdp, pseudoState.states)
      }
      if (pseudoState.delay) {
        await delay(pseudoState.delay)
      }
      // Here and not before the loop, because the pseudo-classes and the scripts of the page can start animations too
      await page.evaluate(stopAnimations)
      elements.push(
        await page.evaluate(getAllElements, {
          ...args,
          shouldEqualResult: previous?.[elements.length],
        }),
      )
      const snapshotTime = performance.now() - timeStart
      console.log(
        `[test][createPagesElementsChangesTest][handlePage] snapshot of state` +
          ` (${getStateKey(stateId, pseudoState)}) taken` +
          ` in ${snapshotTime.toFixed(0)} ms`,
      )
    }
    /* eslint-enable no-await-in-loop */
  } finally {
    if (cdp) {
      await destroyCDPSession(cdp)
    }
  }
  return elements
}

// The whole difference can be very long. The file diffResultFile gets all of it
const DIFF_LOG_LENGTH = 5000

/** Does the work of the method end: compares the pages, writes the files, and throws if the pages differ */
async function checkPages(
  expectedPages: PagesElements | null,
  actualPages: PagesElements,
  {
    actualResultFile,
    expectedResultFile,
    diffResultFile,
    transform,
  }: PagesElementsChangesTestOptions,
  endOptions: null | undefined | PagesElementsChangesEndOptions,
): Promise<void> {
  if (!expectedPages) {
    await saveJson(expectedResultFile, actualPages)
    return
  }
  const diff = getPagesDiff(
    // As for the snapshots of actualPages, the filters come before the transform
    applyTransform(expectedPages, transform),
    actualPages,
    endOptions?.checkExistUrlsOnly,
  )
  if (diffResultFile) {
    await saveJson(diffResultFile, diff ?? {})
  }
  if (!diff) {
    await fs.promises.rm(actualResultFile, { force: true })
    return
  }
  await saveJson(actualResultFile, actualPages)
  console.error(
    `[test][createPagesElementsChangesTest][end] the pages differ from the expected result` +
      `; expectedResultFile: ${expectedResultFile}; actualResultFile: ${actualResultFile}` +
      `\ndiff:\n${JSON.stringify(diff, null, '  ').substring(0, DIFF_LOG_LENGTH)}\n`,
  )
  throw new Error(
    `[test][createPagesElementsChangesTest][end] the pages differ from the expected result (${expectedResultFile})`,
  )
}

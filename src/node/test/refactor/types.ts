import type { Page } from 'playwright'

/**
 * The computed styles of an element. Custom properties, such as `--color`, are left out, and so are the styles that
 * have the same value in `defaultStyle` of GetAllElementsArgs
 */
export type PageElementStyle = {
  /** The styles of the element itself */
  _?: null | Record<string, string>
  /** The styles of `::before`, if the element has this pseudo-element */
  before?: null | Record<string, string>
  /** The styles of `::after`, if the element has this pseudo-element */
  after?: null | Record<string, string>
}

/** An element of a page with everything inside it. A part that would be empty is null or missing */
export type PageElement = {
  /** In lower case */
  tag: string
  /**
   * The path from the root element, such as `html > body > div#main.page`. It tells a person which element it is. Two
   * snapshots that differ only in their selectors count as equal
   */
  selector: string
  classes: string[] | null | undefined
  /** The values of the attributes by their names, without the attribute `class` */
  attrs: Record<string, string> | null | undefined
  /** The element head and everything inside it have no styles here, because a page does not show them */
  style: PageElementStyle | null | undefined
  childs: PageElement[] | null | undefined
}

/**
 * How an element in a later pseudo-state of its page, for example with `hover`, differs from the same element in the
 * first pseudo-state. It holds the selector and only the parts that differ:
 * - `classes` holds all classes that the element has in the later state
 * - `attrs` and `style` hold only the values that differ. A value that the later state does not have is an empty text
 * - `childs` holds an empty object for a child without a difference, so that the other children keep their indexes
 * - If only the later state has an element, or if the element has another tag there, it is whole, with its tag
 * - If only the first state has an element, its tag is an empty text
 */
export type PageElementDiff = Partial<
  Omit<PageElement, 'childs'> & { childs: null | PageElementDiff[] }
>

/** What a snapshot leaves out or changes, for example because it is different at every load of the page */
export type GetAllElementsFilters = {
  /** Leaves out the attributes with these names, which have to be in lower case */
  excludeAttrs?: null | string[]
  /** Changes the values of attributes, for example to remove a generated hash */
  fixAttrs?: null | FixPattern[]
  /** Changes the values of styles */
  fixStyles?: null | FixPattern[]
  /** Leaves out the classes that match. The property `selector` still names them */
  excludeClasses?: null | RegExp
  /** Leaves out the attribute `id` if its value matches. The property `selector` still names it */
  excludeIds?: null | RegExp
  /** Leaves the classes that match out of the property `selector` */
  excludeSelectorClasses?: null | RegExp
  /** Leaves the ids that match out of the property `selector` */
  excludeSelectorIds?: null | RegExp
  /** Changes the tags */
  fixTags?: null | ReplacePattern[]
  /** Leaves out the styles with these names, such as `background-color` */
  excludeStyles?: null | string[]
  /** Leaves out the elements that match one of these CSS selectors, with everything inside them */
  excludeSelectors?: null | string[]
}

/** A state in which a page gets a snapshot */
export type PagePseudoState = {
  /**
   * The pseudo-classes that every element of the page matches in this state, without a colon, such as `hover`. Only
   * Chromium can do this. With an empty list, the page is as it is
   */
  states: string[]
  /** Milliseconds to wait before the snapshot, for example for a script of the page. By default, there is no wait */
  delay?: null | number
}

/** Puts `replace` in the place of what `search` matches, as the method replace of a string does */
export type ReplacePattern = { search: RegExp; replace: string }

/** Like ReplacePattern, but only for the values of the attributes or styles whose name matches `name` */
export type FixPattern = ReplacePattern & { name: RegExp }

export type GetAllElementsArgs = {
  /** Leaves out the styles that have the same value as in `defaultStyle._`, also those of `::before` and `::after` */
  defaultStyle?: null | PageElementStyle
  /** An earlier snapshot of the same page. The new snapshot then holds only what both have in common */
  shouldEqualResult?: null | PageElement
  filters?: null | GetAllElementsFilters
}

/**
 * Takes a snapshot of the page as it is now, or one for each of the pseudo-states of the test. The testId, the url, and
 * the stateId only name the snapshot, so the page has to be open already.
 * Before each snapshot, it stops the animations and transitions that the browser runs in the page. It cannot stop a
 * script that moves an element itself, step by step. The animations and transitions of the styles stay turned off after
 * the call.
 * If several calls have the same testId, url, and stateId, the snapshot keeps only what all of them have seen. So what
 * differs at every load of the page drops out
 */
export type PagesElementsChangesHandlePage = (args: {
  page: Page
  testId: string
  url: URL
  stateId: string
  /** These filters take the place of those of the test, for the new snapshots of the state and for the expected ones */
  filters?: null | GetAllElementsFilters
}) => Promise<void>

export type PagesElementsChangesEndOptions = {
  /** Compares only the pages for which there are both a snapshot and an expected result */
  checkExistUrlsOnly?: null | boolean
}

export type PagesElementsChangesTest = {
  /**
   * Loads the expected result, and opens `about:blank` in the page to read the default styles. It has to be called
   * first. Without it, the other methods reject
   */
  init(page: Page): Promise<void>
  handlePage: PagesElementsChangesHandlePage
  /**
   * Compares the snapshots with the expected result, and gives the snapshots. It writes the differences into
   * `diffResultFile`, or an empty object if there are none. If there are differences, it also writes the snapshots into
   * `actualResultFile`, and rejects. If there are none, it deletes `actualResultFile`.
   * If there is no expected result yet, it only writes the snapshots into `expectedResultFile`
   */
  end(options?: null | PagesElementsChangesEndOptions): Promise<PagesElements>
}

/**
 * The snapshots of pages. The keys of the three levels are the testId, the url, and the stateId of `handlePage`. The
 * pseudo-classes of a state follow its stateId, such as `main:hover`.
 * A snapshot is the root element of the page. With several pseudo-states, only the first one has a whole snapshot. Each
 * later one has what differs from it, and it is missing if nothing differs
 */
export type PagesElements = Record<
  string,
  Record<string, Record<string, PageElement | PageElementDiff>>
>

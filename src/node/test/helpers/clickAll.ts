import { type ElementHandle } from 'playwright'

/** Clicks every element under parent that matches selector, one after another, in the order of the document */
export async function clickAll(parent: ElementHandle, selector: string) {
  const elements = await parent.$$(selector)
  for (const element of elements) {
    // eslint-disable-next-line no-await-in-loop -- clicks started together clicked the last element alone
    await element.click()
  }
}

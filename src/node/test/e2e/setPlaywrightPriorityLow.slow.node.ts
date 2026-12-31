import { spawn } from 'child_process'
import * as os from 'os'
import { chromium } from 'playwright'
import { describe, expect, it } from 'vitest'
import { setPlaywrightPriorityLow } from './setPlaywrightPriorityLow'

const { PRIORITY_LOW, PRIORITY_NORMAL } = os.constants.priority

describe('setPlaywrightPriorityLow', () => {
  it('lowers the priority of all processes of a browser in Windows, and changes nothing in other systems', async () => {
    const browser = await chromium.launch()
    try {
      await browser.newPage()
      const session = await browser.newBrowserCDPSession()
      const { processInfo } = await session.send('SystemInfo.getProcessInfo')
      // If the test runner itself runs with the low priority, the browser has inherited it
      for (const { id } of processInfo) {
        os.setPriority(id, PRIORITY_NORMAL)
      }
      await setPlaywrightPriorityLow()
      const priorityExpected =
        process.platform === 'win32' ? PRIORITY_LOW : PRIORITY_NORMAL
      expect(processInfo.map(({ id }) => os.getPriority(id))).toEqual(
        processInfo.map(() => priorityExpected),
      )
    } finally {
      await browser.close()
    }
  })

  it('keeps the priority of a program that only names the folder of the browsers in its command line', async () => {
    const child = spawn(process.execPath, [
      '-e',
      'setTimeout(() => {}, 60000)',
      'ms-playwright',
    ])
    const id = child.pid!
    try {
      os.setPriority(id, PRIORITY_NORMAL)
      await setPlaywrightPriorityLow()
      expect(os.getPriority(id)).toBe(PRIORITY_NORMAL)
    } finally {
      child.kill()
    }
  })
})

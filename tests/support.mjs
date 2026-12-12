import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'

export async function browserTest(task, flags = []) {
  const app = server()
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + app.address().port
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
      args: ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader', ...flags]
    })
    await task(browser, origin)
  } finally {
    await browser?.close()
    app.close()
  }
}

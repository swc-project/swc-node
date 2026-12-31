import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import test from 'ava'

test('changing an extended tsconfig invalidates the transform cache key', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'swc-node-jest-'))
  t.teardown(() => rmSync(dir, { force: true, recursive: true }))

  const source = 'export const element = <div />'
  const sourcePath = join(dir, 'input.tsx')
  const tsconfigPath = join(dir, 'tsconfig.json')
  const baseConfigPath = join(dir, 'tsconfig.base.json')
  const transformerPath = fileURLToPath(new URL('../lib/index.js', import.meta.url))

  writeFileSync(sourcePath, source)
  writeFileSync(tsconfigPath, JSON.stringify({ extends: './tsconfig.base.json', files: ['input.tsx'] }))

  const writeFactory = (jsxFactory: string) => {
    writeFileSync(baseConfigPath, JSON.stringify({ compilerOptions: { jsx: 'react', jsxFactory } }))
  }

  // Jest reloads the transformer between runs.
  const cacheKey = () =>
    execFileSync(
      process.execPath,
      [
        '-p',
        'require(process.argv[1]).getCacheKey(process.argv[2], process.argv[3], {})',
        transformerPath,
        source,
        sourcePath,
      ],
      { encoding: 'utf8', env: { ...process.env, SWC_NODE_PROJECT: tsconfigPath } },
    ).trim()

  writeFactory('firstFactory')
  const firstKey = cacheKey()
  t.is(cacheKey(), firstKey)

  writeFactory('secondFactory')
  t.not(cacheKey(), firstKey)
})

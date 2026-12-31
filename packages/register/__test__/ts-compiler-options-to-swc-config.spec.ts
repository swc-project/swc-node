import { execFileSync } from 'child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { pathToFileURL } from 'url'

import test from 'ava'
import * as ts from 'typescript'

import { tsCompilerOptionsToSwcConfig } from '../lib/read-default-tsconfig.js'

const __dirname = import.meta.dirname

test('default values', (t) => {
  const options: ts.CompilerOptions = {}
  const filename = 'some-file.tsx'
  const swcConfig = tsCompilerOptionsToSwcConfig(options, filename)
  const expected = {
    baseUrl: undefined,
    module: 'es6',
    sourcemap: false,
    experimentalDecorators: false,
    emitDecoratorMetadata: false,
    useDefineForClassFields: false,
    esModuleInterop: false,
    dynamicImport: true,
    externalHelpers: false,
    ignoreDynamic: false,
    jsx: true,
    paths: {},
    keepClassNames: true,
    target: 'es2018',
    react: undefined,
    swc: {
      inputSourceMap: undefined,
      sourceRoot: undefined,
    },
  }
  t.deepEqual(swcConfig, expected)
})

test('should set the decorator config', (t) => {
  const options: ts.CompilerOptions = {
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
  }
  const filename = 'some-file.ts'
  const swcConfig = tsCompilerOptionsToSwcConfig(options, filename)
  const expected = {
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
  }
  t.like(swcConfig, expected)
})

test('should force the jsx  config', (t) => {
  const options: ts.CompilerOptions = {
    jsx: ts.JsxEmit.ReactJSX,
  }
  const filename = 'some-file.ts'
  const swcConfig = tsCompilerOptionsToSwcConfig(options, filename)
  const expected = {
    module: 'es6',
    jsx: true,
    react: {
      pragma: options.jsxFactory,
      pragmaFrag: options.jsxFragmentFactory,
      importSource: 'react',
      runtime: 'automatic',
      useBuiltins: true,
    },
    swc: {
      inputSourceMap: undefined,
      sourceRoot: undefined,
    },
  }
  t.like(swcConfig, expected)
})

test('should set sourcemap to true when sourceMap is true and inlineSourceMap is not set', (t) => {
  const options: ts.CompilerOptions = {
    sourceMap: true,
  }
  const filename = 'some-file.ts'
  const swcConfig = tsCompilerOptionsToSwcConfig(options, filename)
  t.like(swcConfig, { sourcemap: true })
})

test('should set all values', (t) => {
  const options: ts.CompilerOptions = {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES5,
    sourceMap: true,
    esModuleInterop: true,
    inlineSourceMap: true,
    sourceRoot: 'source-root',
    importHelpers: true,
    jsx: ts.JsxEmit.None,
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
    paths: {
      '@test': ['./specific-path-1/test'],
      '@another': ['./specific-path-2/another'],
    },
    jsxFactory: 'jsx-factory',
    jsxFragmentFactory: 'jsx-fragment-factory',
    jsxImportSource: 'jsx-import-source',
    baseUrl: './packages/register/__test__',
  }
  const filename = 'some-file.tsx'
  const swcConfig = tsCompilerOptionsToSwcConfig(options, filename)
  const expected = {
    baseUrl: join(process.cwd(), options.baseUrl!),
    module: 'commonjs',
    sourcemap: 'inline',
    target: 'es5',
    experimentalDecorators: options.experimentalDecorators,
    emitDecoratorMetadata: options.emitDecoratorMetadata,
    useDefineForClassFields: false,
    esModuleInterop: options.esModuleInterop,
    externalHelpers: true,
    ignoreDynamic: false,
    dynamicImport: true,
    keepClassNames: true,
    jsx: true,
    react: {
      pragma: options.jsxFactory,
      pragmaFrag: options.jsxFragmentFactory,
      importSource: options.jsxImportSource,
      runtime: 'classic',
      useBuiltins: true,
    },
    paths: {
      '@test': [join(__dirname, './specific-path-1/test')],
      '@another': [join(__dirname, './specific-path-2/another')],
    },
    swc: {
      inputSourceMap: options.inlineSourceMap,
      sourceRoot: options.sourceRoot,
    },
  }
  t.deepEqual(swcConfig, expected)
})

test('sourceMap without inlineSourceMap keeps external map output', (t) => {
  const options: ts.CompilerOptions = {
    sourceMap: true,
    inlineSourceMap: false,
  }

  const swcConfig = tsCompilerOptionsToSwcConfig(options, 'some-file.ts')

  t.is(swcConfig.sourcemap, true)
})

test('should support ES2023 target', (t) => {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2023,
  }
  const filename = 'some-file.ts'
  const swcConfig = tsCompilerOptionsToSwcConfig(options, filename)
  t.is(swcConfig.target, 'es2023')
  t.is(swcConfig.useDefineForClassFields, true)
})

test('should support ES2024 target', (t) => {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2024,
  }
  const filename = 'some-file.ts'
  const swcConfig = tsCompilerOptionsToSwcConfig(options, filename)
  t.is(swcConfig.target, 'es2024')
  t.is(swcConfig.useDefineForClassFields, true)
})

test('should map ESNext to es2024', (t) => {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
  }
  const filename = 'some-file.ts'
  const swcConfig = tsCompilerOptionsToSwcConfig(options, filename)
  t.is(swcConfig.target, 'es2024')
})

test('should apply defaults implied by module kind when target and esModuleInterop are unset', (t) => {
  const cases = [
    {
      module: ts.ModuleKind.Node16,
      target: 'es2022',
      esModuleInterop: true,
      useDefineForClassFields: true,
    },
    {
      module: ts.ModuleKind.Node18,
      target: 'es2022',
      esModuleInterop: true,
      useDefineForClassFields: true,
    },
    {
      module: ts.ModuleKind.Node20,
      target: 'es2023',
      esModuleInterop: true,
      useDefineForClassFields: true,
    },
    {
      module: ts.ModuleKind.NodeNext,
      target: 'es2024',
      esModuleInterop: true,
      useDefineForClassFields: true,
    },
    {
      module: ts.ModuleKind.Preserve,
      target: 'es2018',
      esModuleInterop: true,
      useDefineForClassFields: false,
    },
  ]

  for (const expected of cases) {
    const swcConfig = tsCompilerOptionsToSwcConfig({ module: expected.module }, 'some-file.ts')
    t.is(swcConfig.module, 'es6')
    t.is(swcConfig.target, expected.target)
    t.is(swcConfig.esModuleInterop, expected.esModuleInterop)
    t.is(swcConfig.useDefineForClassFields, expected.useDefineForClassFields)
  }
})

test('should respect explicit overrides when module is nodenext', (t) => {
  t.is(
    tsCompilerOptionsToSwcConfig({ module: ts.ModuleKind.NodeNext, esModuleInterop: false }, 'some-file.ts')
      .esModuleInterop,
    false,
  )

  const explicitTarget = tsCompilerOptionsToSwcConfig(
    { module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2020 },
    'some-file.ts',
  )
  t.is(explicitTarget.target, 'es2020')
  t.is(explicitTarget.useDefineForClassFields, false)

  t.is(
    tsCompilerOptionsToSwcConfig({ module: ts.ModuleKind.NodeNext, useDefineForClassFields: false }, 'some-file.ts')
      .useDefineForClassFields,
    false,
  )
})

test('register preserves nodenext defaults for target and esModuleInterop', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'swc-node-nodenext-'))
  try {
    writeFileSync(join(dir, 'package.json'), '{}')
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { module: 'nodenext' } }))
    writeFileSync(
      join(dir, 'dep.ts'),
      'import path from "node:path"\nclass Point { x?: number }\nmodule.exports = `${typeof path} ${typeof path?.join} ${JSON.stringify(Object.keys(new Point()))}`\n',
    )
    writeFileSync(join(dir, 'main.ts'), 'import info from "./dep.js"\nconsole.log(info)\n')
    writeFileSync(
      join(dir, 'cjs-main.ts'),
      'import path from "node:path"\nclass Point { x?: number }\nconsole.log(typeof path, typeof path?.join, JSON.stringify(Object.keys(new Point())))\n',
    )

    const env = { ...process.env, SWC_NODE_CACHE: '0' }
    delete env.SWC_NODE_PROJECT
    delete env.TS_NODE_PROJECT

    const cjsOutput = execFileSync(process.execPath, ['-r', join(__dirname, '..', 'index.js'), 'cjs-main.ts'], {
      cwd: dir,
      env,
      encoding: 'utf8',
      timeout: 15000,
    }).trim()
    t.is(cjsOutput, 'object function ["x"]')

    const esmOutput = execFileSync(
      process.execPath,
      [`--import=${pathToFileURL(join(__dirname, '..', 'esm', 'esm-register-next.mjs')).href}`, 'main.ts'],
      {
        cwd: dir,
        env,
        encoding: 'utf8',
        timeout: 15000,
      },
    ).trim()
    t.is(esmOutput, 'object function ["x"]')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

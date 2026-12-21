import { existsSync } from 'fs'
import { join, dirname, resolve } from 'path'

import type { Options } from '@swc-node/core'
import { yellow } from 'colorette'
import debugFactory from 'debug'
import * as ts from 'typescript'

const debug = debugFactory('@swc-node')

const configCache: Record<string, Partial<ts.CompilerOptions & { fallbackToTs: (path: string) => boolean }>> = {}

// Keep compatibility with the legacy SWC_NODE_INLINE_SOURCE_MAP env by
// mapping it to SWC_NODE_SOURCE_MAP_MODE=inline.
if (typeof process.env.SWC_NODE_INLINE_SOURCE_MAP === 'string') {
  process.env.SWC_NODE_SOURCE_MAP_MODE = 'inline'
}

export function getSourceMapMode(): { inline: boolean; store: boolean } {
  switch (process.env.SWC_NODE_SOURCE_MAP_MODE?.trim().toLowerCase()) {
    case 'both':
      return { inline: true, store: true }
    case 'inline':
      return { inline: true, store: false }
    case 'store':
      return { inline: false, store: true }
    case 'none':
      return { inline: false, store: false }
  }

  // In auto mode, always inline the map: the V8 inspector reads the inline
  // sourceMappingURL off the running code to bind breakpoints, and it does so
  // regardless of `process.sourceMapsEnabled` (which only governs how Node
  // rewrites Error.stack). Gating inline emission on that flag broke debuggers
  // in 1.12.0 (https://github.com/swc-project/swc-node/issues/1059).
  //
  // Additionally store the map when native source maps are off so
  // @swc-node/sourcemap-support keeps Error.stack line numbers correct; when
  // native maps are on, Node handles stack traces and storing would just retain
  // a duplicate map.
  return process.sourceMapsEnabled ? { inline: true, store: false } : { inline: true, store: true }
}

export function readDefaultTsConfig(
  tsConfigPath = process.env.SWC_NODE_PROJECT ?? process.env.TS_NODE_PROJECT ?? join(process.cwd(), 'tsconfig.json'),
) {
  let compilerOptions: Partial<ts.CompilerOptions & { fallbackToTs: (path: string) => boolean }> = {
    target: ts.ScriptTarget.ES2018,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    sourceMap: true,
    esModuleInterop: true,
  }

  if (!tsConfigPath) {
    return compilerOptions
  }

  const fullTsConfigPath = resolve(tsConfigPath)

  if (fullTsConfigPath in configCache) {
    return configCache[fullTsConfigPath]
  }

  if (!existsSync(fullTsConfigPath)) {
    return compilerOptions
  }

  try {
    debug(`Read config file from ${fullTsConfigPath}`)
    const { config } = ts.readConfigFile(fullTsConfigPath, ts.sys.readFile)

    const { options, errors, fileNames } = ts.parseJsonConfigFileContent(config, ts.sys, dirname(fullTsConfigPath))

    // if baseUrl not set, use dirname of tsconfig.json. align with ts https://www.typescriptlang.org/tsconfig#paths
    if (options.paths && !options.baseUrl) {
      options.baseUrl = dirname(fullTsConfigPath)
    }

    if (!errors.length) {
      compilerOptions = options
      compilerOptions.files = fileNames
    } else {
      console.info(yellow(`Convert compiler options from json failed, ${errors.map((d) => d.messageText).join('\n')}`))
    }
  } catch (e) {
    console.info(yellow(`Read ${tsConfigPath} failed: ${(e as Error).message}`))
  }

  configCache[fullTsConfigPath] = compilerOptions

  return compilerOptions
}

function toTsTarget(target: ts.ScriptTarget): Options['target'] {
  switch (target) {
    case ts.ScriptTarget.ES3:
      return 'es3'
    case ts.ScriptTarget.ES5:
      return 'es5'
    case ts.ScriptTarget.ES2015:
      return 'es2015'
    case ts.ScriptTarget.ES2016:
      return 'es2016'
    case ts.ScriptTarget.ES2017:
      return 'es2017'
    case ts.ScriptTarget.ES2018:
      return 'es2018'
    case ts.ScriptTarget.ES2019:
      return 'es2019'
    case ts.ScriptTarget.ES2020:
      return 'es2020'
    case ts.ScriptTarget.ES2021:
      return 'es2021'
    case ts.ScriptTarget.ES2022:
      return 'es2022'
    case ts.ScriptTarget.ES2023:
      return 'es2023'
    case ts.ScriptTarget.ES2024:
    case ts.ScriptTarget.ESNext:
    case ts.ScriptTarget.Latest:
      return 'es2024'
    case ts.ScriptTarget.JSON:
      return 'es5'
  }
}

function toModule(moduleKind: ts.ModuleKind) {
  switch (moduleKind) {
    case ts.ModuleKind.CommonJS:
      return 'commonjs'
    case ts.ModuleKind.UMD:
      return 'umd'
    case ts.ModuleKind.AMD:
      return 'amd'
    case ts.ModuleKind.ES2015:
    case ts.ModuleKind.ES2020:
    case ts.ModuleKind.ES2022:
    case ts.ModuleKind.ESNext:
    case ts.ModuleKind.Node16:
    case ts.ModuleKind.Node18:
    case ts.ModuleKind.Node20:
    case ts.ModuleKind.NodeNext:
    case ts.ModuleKind.Preserve:
    case ts.ModuleKind.None:
      return 'es6'
    case ts.ModuleKind.System:
      throw new TypeError('Do not support system kind module')
  }
}

/**
 * Module kinds that imply a default emit target when `target` is unset.
 */
function getModuleDefaultTarget(moduleKind: ts.ModuleKind | undefined): ts.ScriptTarget | undefined {
  if (moduleKind === undefined) {
    return undefined
  }
  switch (moduleKind) {
    case ts.ModuleKind.Node16:
    case ts.ModuleKind.Node18:
      return ts.ScriptTarget.ES2022
    case ts.ModuleKind.Node20:
      return ts.ScriptTarget.ES2023
    case ts.ModuleKind.NodeNext:
      return ts.ScriptTarget.ESNext
    default:
      return undefined
  }
}

/**
 * Module kinds that enable `esModuleInterop` by default when it is unset.
 * @see https://www.typescriptlang.org/tsconfig/#esModuleInterop
 */
function getModuleDefaultESModuleInterop(moduleKind: ts.ModuleKind | undefined): boolean | undefined {
  if (moduleKind === undefined) {
    return undefined
  }
  switch (moduleKind) {
    case ts.ModuleKind.Node16:
    case ts.ModuleKind.Node18:
    case ts.ModuleKind.Node20:
    case ts.ModuleKind.NodeNext:
    case ts.ModuleKind.Preserve:
      return true
    default:
      return undefined
  }
}

/**
 * Replaces `options.module` without losing the `target` and `esModuleInterop`
 * defaults implied by the original module kind.
 */
export function overrideModuleKind(options: ts.CompilerOptions, moduleKind: ts.ModuleKind): ts.CompilerOptions {
  const nextOptions: ts.CompilerOptions = { ...options, module: moduleKind }
  if (nextOptions.target === undefined) {
    const defaultTarget = getModuleDefaultTarget(options.module)
    if (defaultTarget !== undefined) {
      nextOptions.target = defaultTarget
    }
  }
  if (nextOptions.esModuleInterop === undefined) {
    const defaultESModuleInterop = getModuleDefaultESModuleInterop(options.module)
    if (defaultESModuleInterop !== undefined) {
      nextOptions.esModuleInterop = defaultESModuleInterop
    }
  }
  return nextOptions
}

/**
 * The default value for useDefineForClassFields depends on the emit target
 * @see https://www.typescriptlang.org/tsconfig#useDefineForClassFields
 */
function getUseDefineForClassFields(compilerOptions: ts.CompilerOptions, target: ts.ScriptTarget): boolean {
  return compilerOptions.useDefineForClassFields ?? target >= ts.ScriptTarget.ES2022
}

export function tsCompilerOptionsToSwcConfig(options: ts.CompilerOptions, filename: string): Options {
  const isJsx = filename.endsWith('.tsx') || filename.endsWith('.jsx') || Boolean(options.jsx)
  const target = options.target ?? getModuleDefaultTarget(options.module) ?? ts.ScriptTarget.ES2018

  const sourceMapModeName = process.env.SWC_NODE_SOURCE_MAP_MODE?.trim().toLowerCase()
  const enableInlineSourceMap = options.inlineSourceMap ?? (sourceMapModeName === 'inline' ? true : undefined)
  const shouldEmitSourceMap = Boolean(options.sourceMap || enableInlineSourceMap)

  return {
    module: toModule(options.module ?? ts.ModuleKind.ES2015),
    target: toTsTarget(target),
    jsx: isJsx,
    sourcemap: enableInlineSourceMap ? 'inline' : shouldEmitSourceMap,
    experimentalDecorators: options.experimentalDecorators ?? false,
    emitDecoratorMetadata: options.emitDecoratorMetadata ?? false,
    useDefineForClassFields: getUseDefineForClassFields(options, target),
    esModuleInterop: options.esModuleInterop ?? getModuleDefaultESModuleInterop(options.module) ?? false,
    dynamicImport: true,
    keepClassNames: true,
    externalHelpers: Boolean(options.importHelpers),
    react:
      (options.jsxFactory ?? options.jsxFragmentFactory ?? options.jsx ?? options.jsxImportSource)
        ? {
            pragma: options.jsxFactory,
            pragmaFrag: options.jsxFragmentFactory,
            importSource: options.jsxImportSource ?? 'react',
            runtime: (options.jsx ?? 0) >= ts.JsxEmit.ReactJSX ? 'automatic' : 'classic',
            useBuiltins: true,
          }
        : undefined,
    baseUrl: options.baseUrl ? resolve(options.baseUrl) : undefined,
    paths: Object.fromEntries(
      Object.entries(options.paths ?? {}).map(([aliasKey, aliasPaths]) => [
        aliasKey,
        ((aliasPaths as string[]) ?? []).map((path) => resolve(options.baseUrl ?? './', path)),
      ]),
    ) as Options['paths'],
    ignoreDynamic: Boolean(process.env.SWC_NODE_IGNORE_DYNAMIC),
    swc: {
      sourceRoot: options.sourceRoot,
      inputSourceMap: enableInlineSourceMap,
    },
  }
}

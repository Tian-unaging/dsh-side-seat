/**
 * 宿主模块解析（DSH 0.3 适配）。
 *
 * 为什么需要它：
 * 本插件常以 `link:` 方式挂在 profile 目录之外（例如工作区里开发）。这时
 * Node 从插件的**真实路径**往上找 node_modules，永远走不到 profile 的依赖
 * 目录，于是 `@deepseek-ai/schemastery` 这类「宿主提供的 peer」直接 import
 * 失败，插件只能退回兜底实现（设置写 $DSH_HOME/plugins-data/side-seat/）。
 *
 * 这里补一条「再从每个 profile 的 package.json 解析一次」的路子：
 *   - 插件装在 profile 里（registry / 真安装）→ 第一条 import 就成功，不走到这里
 *   - 插件以 link: 挂在工作区            → 从 profile 解析，拿到与宿主同一套 peer
 *   - 都拿不到                          → 返回 null，调用方照旧走兜底，不崩
 *
 * 只用于**可选**依赖。硬依赖（宿主服务）一律走 ctx.get()，不在这里解析。
 */
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { dshHome } from './util.js'

const importCache = new Map()
const resolveCache = new Map()

/** 每个 profile 的 package.json 都可作为解析基准。 */
export function profileBases() {
  const bases = []
  try {
    const root = join(dshHome(), 'profiles')
    for (const name of readdirSync(root)) {
      const pkg = join(root, name, 'package.json')
      if (existsSync(pkg)) bases.push(pkg)
    }
  } catch { /* 没有 profiles 目录（非标准安装） */ }
  return bases
}

/** 解析一个可选依赖的真实路径；拿不到返回 null。 */
export function resolveHost(spec) {
  if (resolveCache.has(spec)) return resolveCache.get(spec)
  let hit = null
  for (const base of profileBases()) {
    try {
      hit = createRequire(base).resolve(spec)
      break
    } catch { /* 换下一个 profile */ }
  }
  resolveCache.set(spec, hit)
  return hit
}

/**
 * import 一个可选依赖：先按正常解析（插件在 profile 里时就是这条），
 * 失败再从 profile 解析。任何情况下都返回模块命名空间或 null，不抛。
 */
export async function importHost(spec) {
  if (importCache.has(spec)) return importCache.get(spec)
  let mod = null
  try {
    mod = await import(spec)
  } catch {
    const resolved = resolveHost(spec)
    if (resolved) {
      try {
        mod = await import(pathToFileURL(resolved).href)
      } catch {
        mod = null
      }
    }
  }
  importCache.set(spec, mod)
  return mod
}

/** 取默认导出兼命名空间（CJS 包经 import() 后通常只在 default 上）。 */
export async function importHostDefault(spec) {
  const mod = await importHost(spec)
  if (!mod) return null
  return mod.default ?? mod
}

/**
 * 诊断用：报告每个可选依赖从哪来、还是没拿到。
 * 换 DSH 版本后先看这一条，就知道哪个 peer 断了。
 *
 *   via: 'self'    → 插件自己就能解析（装在 profile 里的标准情形）
 *        'profile' → 靠本文件从 profile 解析补上的（版本可能与宿主不同）
 *        'none'    → 都没有，调用方会走兜底
 */
export function hostModulesReport(specs) {
  const plan = Array.isArray(specs) ? Object.fromEntries(specs.map((s) => [s, 'host'])) : specs
  const out = {}
  for (const [spec, mode] of Object.entries(plan)) {
    let self = null
    try {
      if (typeof import.meta.resolve === 'function') self = import.meta.resolve(spec)
    } catch { /* 解析不到 */ }
    if (self) {
      out[spec] = { ok: true, via: 'self', path: self.replace(/^file:\/\//, '') }
      continue
    }
    // mode='self'：这条依赖在插件里用的是普通 import()，不会从 profile 补，
    // 所以插件自己找不到就是走兜底，别谎报成「可用」。
    if (mode === 'self') {
      out[spec] = { ok: false, via: 'none', reason: '插件自身解析不到（该路径只做普通 import，不会从 profile 补）' }
      continue
    }
    try {
      const resolved = resolveHost(spec)
      out[spec] = resolved
        ? { ok: true, via: 'profile', path: resolved }
        : { ok: false, via: 'none', reason: '插件与 profile 都解析不到' }
    } catch (error) {
      out[spec] = { ok: false, via: 'none', reason: String(error && error.message ? error.message : error) }
    }
  }
  return out
}

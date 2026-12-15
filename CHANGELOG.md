# 更新记录

## 1.1.1 — 修正预发布版本声明；弹窗健康检查误报

- **peer / engines 的版本范围加上显式预发布分支**：
  `>=0.2.2-rc.5 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0`。
  原来的 `>=0.2.2-rc.5 <0.4.0` 按 node-semver 规则**匹配不到** `0.3.0-rc.1` / `0.3.0-rc.2`
  （范围里 0.3.0 这个元组上没有带预发布标签的比较符），市场按宿主判断兼容性时会显示不匹配。
  同时补上 `engines.dsh`，让宿主与市场读同一份声明。
- **弹窗健康检查误报**：`overlay.ps1` 用 PowerShell 5.1 写 `window.json` / `alive.json` / `pids.json`
  会带 UTF-8 BOM，宿主侧 `JSON.parse` 抛错被吞 → 每次报「6 秒内没写出 window.json」、弹窗不被复用、
  残留实例清理失效。读侧剥 BOM、写侧改用无 BOM UTF-8（见 FIXES 第 21 条）。

## 1.1.0 — 适配 DeepSeek Harness 0.3.0-rc.1

把 0.3 的两个破坏性变更吃掉，并让诊断能自己说清楚「哪个可选依赖断了」。

**兼容**
- 声明范围 `>=0.2.2-rc.5 <0.4.0`（`dshCompat.harness` 与 peer `@deepseek-ai/dsh-tools` 同步放宽）。
- 0.2 的旧路径全部保留，0.3 的新路径优先 —— 一次安装同时兼容两个大版本。

**修复**
- `connection.requestRejection` 在 0.3 被删除（官方改用 `admit`）。信任判断改为四级降级链：
  `peer` → `admit()` → `requestRejection()` → 插件自己的回环窄规则。任何一级抛错都继续往下走，不把浏览器半边挡在门外。
  实际用了哪一级写进诊断（`bridge.fence`）。
- `link:` 安装时宿主 peer 解析不到（Node 从插件真实路径往上找，走不到 profile），导致
  `@deepseek-ai/schemastery` import 失败、`Config` 变成 `null`、设置只能走 `settings.json` 兜底。
  新增 `src/host-modules.js`：正常 `import()` 失败后，从每个 `profiles/*/package.json` 再解析一次。
  实机结果：Config 状态从「无 schema」变成 `schema`，15 个字段全部投影（含 `volatile`）。

**诊断**
- 设置页「状态」新增「可选依赖」一行：哪个 peer 从哪来（自带 / profile）、哪个没拿到、为什么。
- 「记忆存储」现在会解释为什么是 `file`（宿主 storageDomain 不可用，或 `dsh-storage-domain` / `zod` 解析不到）。
- 「宿主通路」会显示当前用的信任围栏。

**验证（0.3.0-rc.1 / Windows）**
- `node test/selfcheck.mjs`：57 passed / 0 failed
- 重新加载 `applied`；Config `schema`；4 个工具可调用；`profile` 读写正常、`look file` 实际读出图片内容
- 21/21 条路由注册成功；未带凭据请求 → 401（宿主认证）；`GET state` 持续 200，无 403 / 500
- 启动后无新的 host 崩溃日志

**仍走兜底（非本次回归）**
- 记忆存储仍是 `plugins-data/side-seat/memory.json`：`@deepseek-ai/dsh-storage-domain` 只存在于
  宿主安装包内，profile 里那份指向旧版解包目录，用它开 domain 有写坏记忆布局的风险。
- 实时陪看（A 轴）的截屏、听写、桌面弹窗依赖本机环境，未在本次适配中改动。

## 1.0.21 及更早

见 [FIXES.md](./FIXES.md)（1–18 条：路由 `kind`、`agents.resume` 字段、人格段形状、
主动发言数据形状、工具 schema、视觉路由回退、ffmpeg 落点、会话 corrupt 等）。

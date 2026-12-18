# agent-desk

A self-hosted web workspace for Claude Code and Codex. Run agents, resume
sessions across devices, and share Markdown docs and images.

在浏览器里驱动本机的 Claude Code / Codex CLI，PC / 移动端均可访问；
附带 Markdown 文档查看器（`/doc/`）与图片分享（`/img/`）。
视觉语言对齐 [raft.build](https://raft.build/)：cream 底色、ink 描边、硬阴影、
Space Grotesk + Space Mono、黄/粉/青撞色（neo-brutalism）。

![demo](assets/demo.gif)

## 快速开始

```bash
./start.sh          # 后台启动，默认端口 7801（PORT=xxxx ./start.sh 可改）
```

启动后终端会打印局域网地址，例如 `http://172.20.26.229:7801`。
手机与电脑在同一局域网内直接打开即可。

依赖：本机已安装并登录 `claude` CLI（Codex 引擎另需 `codex` CLI）；
模型配置读取 `~/.claude/settings*.json` 与 `~/.codex/config.toml`。

## 功能

- **双引擎**：Claude Code（常驻进程，stream-json 双向协议）与 Codex
  （每回合 `codex exec`），同一套界面与历史管理。
- **新建会话**：选择 settings 配置（展示每个配置的模型与 API host）、
  工作目录、权限模式（bypassPermissions / acceptEdits / manual / plan）。
- **历史会话**：自动扫描 `~/.claude/projects/*/*.jsonl` 与 codex rollout，
  按日期分组；「查看」只读回放，「继续」保留上下文、原配置与权限模式。
  长会话秒开：打开只渲染尾部，更早的消息上滚按需分页。
- **会话内切换模型**：点击模型徽章选择其它配置；claude 自动重启 CLI 并
  resume 同一会话，codex 下一回合生效。
- **可编辑会话标题**：点击标题改名，持久保存，跨重启、跨设备一致。
- **专业消息渲染**：Markdown（表格/链接/引用）、代码块语法高亮 + 一键复制、
  思考过程折叠、工具调用卡片（输出截断预览、展开按需加载）、
  每轮耗时 / 费用 / token 统计。
- **流式输出**：`--include-partial-messages` 逐字渲染。
- **权限授权卡片**：manual / acceptEdits 模式下，工具调用弹出 允许/拒绝 卡片。
- **多端同步**：同一会话可在 PC 与手机同时打开，消息与授权状态实时广播；
  浏览器标签页标题随会话状态变化（⏳ 运行 / 🔔 等授权 / 🟢 就绪）。
- **移动端适配**：单列布局、底部输入栏（safe-area）、≥16px 输入框防缩放、
  中文输入法回车不误发送。
- **断线重连**：WebSocket 自动重连并 replay 会话事件缓冲；服务重启后
  长开的标签页自动刷新到新前端。
- **文档与图片分享**：`public/doc/*.md` 渲染为在线文档（`/doc/`，按修改时间
  排序），`public/img/` 直接对外分享图片；与聊天共用同一套渲染管线。

## 安全锁

- 刚刚仍在写入的会话（可能正在其它终端运行）默认禁止 resume，需显式「强制恢复」，
  避免分叉一个正在运行的对话。
- 服务重启时按 `data/sessions.json` 记录的 pid 清理遗留 claude 子进程。

## 架构

```
browser ── WebSocket /ws ──> server.js (express + ws)
                              ├─ manager.js   claude: 每会话一个常驻子进程
                              │    claude -p --input/output-format stream-json
                              │             --settings <file> [--resume id]
                              │               codex: 每回合 codex exec --json
                              ├─ history.js   解析 claude 转录 / codex rollout
                              ├─ doc.js       /doc/ Markdown 查看器
                              └─ data/sessions.json  会话元数据(settings/mode/pid/标题)
```

前端为原生 JS SPA（`public/`），vendored 依赖：marked / DOMPurify / highlight.js，
字体自托管（Space Grotesk / Space Mono），局域网内无需外网。

## 网页会话内自重启（restart.sh）

让网页里的 Claude 修改并重启本服务时，不能直接 `kill + start`：执行重启的 claude
会话是 server 的子进程，server 退出会连带杀死它，重启链断在半路。

`./restart.sh` 把 kill+start 序列放进 `setsid` 脱离的独立会话执行，旧 server 与
claude 会话的死亡都不影响它：

1. 会话内运行 `./restart.sh`（会话 env 里有 `MYCLAUDE_SESSION_ID`，会写 `data/restart.json` 标记）
2. 旧 server 退出，当前会话随之结束（预期行为），独立进程拉起新 server
3. 网页重连后该会话显示只读视图，点 **Resume** 直接继续（标记提供 120s 绿色通道，
   跳过"会话仍在写入"安全锁，无需强制恢复），上下文保留

终端里重启仍用 `./start.sh`（有 active 会话时拒绝，`FORCE=1` 越过）。

## 注意

- 服务监听 `0.0.0.0`，**无鉴权**：仅建议在可信局域网使用；
  获得访问权即等于获得本机 agent 的执行权（尤其 bypassPermissions 模式）。
- 会话历史与 Claude Code CLI 共享（`~/.claude/projects/`），终端与网页可互相 resume。
- 日志：`server.log`；停止服务：`kill $(ss -tlnp | grep :7801 | grep -oP 'pid=\K[0-9]+')`。
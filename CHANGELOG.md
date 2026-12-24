# Changelog

本仓变更记录。条目来源标注（口径 2026-11-11 用户澄清）：

- **[Astra]** — GPT-6 Astra：审查弧初期几轮的具体缺陷（四~八轮），及最后的整体建议批（优先项与维护建议——额度耗尽后以建议收尾）
- **[Sol]** — GPT-6.1 Sol：其余大多数轮次的具体缺陷审查（九轮起接棒，Astra 额度不足）
- **[全量审计]** — 外部全量审计报告（H/M 系列）
- **[DeepSeek]** / **[Gemini]** — 其他外部审查与真机盲测
- **[GPT]** — 外部 GPT 审查（用户转来的变更审查报告）
- **[自挖]** — 本仓维护者主动自查
- **[用户]** — 用户实测反馈

---

## 0.3.2

- **[用户]** 常驻宿主（Daemon / `filaxis-mcp`）经 `connect_layer` 建连或派生进入层时自动持久化到本地层表，`manage_layers(action: "list")` 一并展示未加载的已存层（按名调用即自动连接），`remove` 同步清理持久化条目，服务重启不再丢失层表。
- **[用户]** `connect_layer` 的 `jump` 参数自动识别已注册或已存的 SSH 层名并展开为目标与凭据；若引用非 SSH 层或自带跳板/多跳/进入管线的层，明确拒绝并给出 `enter_cmd` 建议。
- **[用户]** MCP 文本输出截断（`run_command` / `run_batch`）在预算 `>= 256` 字节时改为保留头 40% + 尾 60%（UTF-8 字节安全），末尾版本号、汇总行与报错不再被一刀切。
- **[用户]** 新增无 PTY 非交互 exec 直连模式（MCP `connect_layer(..., pty: false)`、CLI `--no-pty`）：跳过交互式 PTY 握手，适用于登录后直接进入交互菜单的防火墙/路由设备；显式拒绝 `channel: "pty"`。
- **[用户]** 支持通过环境变量 `FILAXIS_SSH_BIN` 或连接参数 `ssh_bin` / `--ssh-bin` 指定本机 `ssh` 可执行文件路径（如 Windows 上选择新版 OpenSSH）。
- **[用户]** `run_command` 与 `run_batch` 工具说明补充宿主 MCP 客户端 2–3 分钟调用硬超时提醒，引导长任务改用 `start_session`。

## 0.3.1

- **[用户]** 修复 CLI 与 `filaxis-mcp` 混用 `--enter` 与 `--docker` 时进入管线被重排的问题：改为严格按命令行出现顺序组装 `enterPipeline`（跨机进容器可直接 `--enter "ssh ..." --docker <name>`，先容器再切用户同理）。
- **[用户]** 观察窗 `limit`（上限 200）与 `waitMs`（上限 30000）超上限时改为钳制到上限并在结果的 `warnings` 中提示（CLI 打印到 stderr），不再直接报错拒绝。
- **[用户]** 目标 SSH 认证失败且无在场身份文件时，诊断信息补充「裸 IP 不会匹配 ssh config 的 Host 别名，可改用别名、显式 `--key` 或 `ssh-agent`」提示。

## 0.3.0

> 架构级调整，含不兼容变更。设计见 [REQ-0004](./drafts/REQ-0004-layering.md)。

- **[用户]** 三层架构落地：**interface**（cli、mcp、给大模型用的工具面）/ **middle**（有状态的操作层，唯一实现）/ **core**（无状态执行内核）。中层由 `createMiddle()` 在进程内建立，或由 `connectRemoteMiddle(client)` 经 Daemon 使用，两者是同一个接口 `Middle`、方法签名一致。CLI、MCP、SDK 走的是同一组操作（26 个），不再各写一遍。
- **[自挖]** **不兼容**：Daemon 线协议改为 `{protocol, op, params}`，操作名即中层操作名（原来的 `exec` / `cat` / `forward.add` / `stream.peek` 等方法名与 `clientCwd` / `target.cwd` 参数取消——与调用方机器相关的路径由调用方解析成绝对路径）。0.2.x 的客户端与 0.3.0 的 Daemon 互相显式拒绝，不会把请求交给对方执行。
- **[自挖]** 客户端与 Daemon 增加线协议版本握手：`/status` 上报 `protocolVersion`，不一致（含旧 Daemon 不上报）即拒绝并列出双方版本、Daemon pid 与处置办法。升级之后旧 Daemon 还在跑时，新 CLI / 新 MCP 的请求不再被旧代码静默执行。
- **[用户]** **不兼容**：`filaxis-mcp` 缺省经 Daemon 执行，没有在跑就自动启动（层、连接、转发、观察窗在两个 MCP 客户端之间、CLI 与 MCP 之间共享）；带 `--host` / `--enter` / `--docker` / `--layer` 这类绑定参数时在本进程内服务，`--no-daemon` 可强制走进程内。0.2.x 的「MCP 绝不隐式启动 Daemon」是有意推翻的。
- **[自挖]** **不兼容**：CLI `--json` 输出与中层记录同形，统一 camelCase（`forwardId`、`bindAddr`、`windowId`…）。0.2.13 把转发记录改成 snake_case 是在「两套命名并存」上打的补丁；现在 snake_case 只属于 MCP 工具面，MCP 的 12 个工具名与 schema 不变。
- **[自挖]** **不兼容**：裸 RPC 不带层 = 中层当前默认层（与 MCP 一致）；CLI 的「命令行没写目标」在界面层显式翻译成本机层——Daemon 里若有人把一个 SSH 层登记成默认层（甚至就叫 `local`），无目标的 CLI 命令不会被它吸走。「层不存在」「不认识的 driver」经 Daemon 与一次性模式不再是两句不同的提示，由中层统一报错并带补救办法。
- **[自挖]** CLI 每个子命令只剩一份实现：原来「经 Daemon」与「一次性模式」两条路径有 8 处行为差异（本机文件路径、相对的密钥路径只在经 Daemon 时解析等），现在一致。本机层上的相对路径以层自己的工作目录为基准，没有则取调用方的；批次把调用方眼里的层表随请求带给中层，重新保存过的层立刻生效，不必等 Daemon 重启。
- **[自挖]** SDK 新增导出：`createMiddle`、`connectRemoteMiddle`、`Middle` / `MiddleOps` / `LayerRef` 及各操作的结果类型、`PROTOCOL_VERSION` / `REMOTE_OP_NAMES`。`createAgentToolkit(stack, opts)` 签名不变（内部代建中层，也可用 `opts.middle` 传入已建好的）。从包外导入的路径只有总出口 `@syrkos/filaxis`，不受下面的目录调整影响；原有导出名不变。
- **[用户]** `src/` 按层划分目录，目录就是分层：`src/core/`（内核，内部按关注点分 `base` / `ssh` / `local` / `stream` / `tmux` / `file` / `probe`）、`src/middle/`（中层）、`src/interface/`（界面层：`mcp/` 与 `daemon/`）、`src/shared/`（各层共用），根下只留总出口 `src/index.ts`。`runtime-stack`、`layer-store`、`session-ownership` 归入 `src/middle/`。
- **[自挖]** `bun run check:boundaries` 新增第四道断言——三层依赖方向，按目录判层：内核只依赖内核；中层可依赖内核但不得依赖界面层；界面层从内核只能取类型；任何一层都不得经 SDK 总出口取符号；`src/` 下没归进任何一层目录的源文件直接拦下。
- **[自挖]** 进程内形态的 `filaxis-mcp`（带绑定参数或 `--no-daemon`）在客户端断开后即退出。此前只销毁观察窗注册表，绑定 SSH 层时 PTY 子进程撑住事件循环，客户端退出后这个进程连同它的 ssh 一直留着，每个客户端会话泄漏一个（0.2.13 即如此）。经 Daemon 的缺省形态没有这个问题。
- **[自挖]** 本机层的工作目录不存在时，命令不再报成 `ENOENT … uv_spawn 'bash'`（看着像没装 bash，其实与 bash 无关），而是直接说明「本机层的工作目录不存在」并点名目录。已存层的工作目录被删或填错时最常见。
- **[用户]** SKILL（中英文）新增「升级要点：0.2.13 → 0.3.0」，逐项列出旧新行为与要做什么：MCP 工具面不变；`filaxis-mcp` 缺省经 Daemon 并自动启动；版本握手（升级后先 `filaxis daemon stop`）；CLI `--json` 统一 camelCase；一次性模式与经 Daemon 行为一致；新增大输出落盘；MCP 代理滞留修复。
- **[自挖]** `bun run build` 恢复为零错误退出。打包的最后一步（tsc 生成类型声明）此前不用项目配置、参数单独写，与日常的 `bun run typecheck` 是两套判断：0.3.0 重构工具集时留下 5 个类型错误（校验前的值直接传给了类型化参数），日常检查靠严格模式的控制流收窄放行，打包则以退出码 2 失败（0.2.13 没有这个问题）。现在这一步用 `tsconfig.build.json`（继承项目配置，只改输出），工具集里对应的五处取值改为显式校验，并由测试真的跑一遍。
- **[自挖]** 经 Daemon 的 `filaxis-mcp` 在客户端于握手完成前关闭 stdin 时不再滞留。此前代理只中止「已激活」的 SSE 会话，而会话要等握手响应才登记：`filaxis-mcp < /dev/null`、`echo … | filaxis-mcp` 这类探测式调用，或宿主启动失败即退出时，握手请求没人撤，响应迟到后代理已关闭、队列不转发，Node 进程陪着一条空闲的 SSE 连接永不退出（发布包的 bin 由 Node 运行；自 0.2.12 引入 Daemon 与 MCP 代理起即如此，当时要有 Daemon 在跑才走这条路径）。现在会话在发出握手请求时就登记，stdin 关闭即撤下在途请求；排队的请求不代为执行。
- **[GPT]** 落在本机层上的路径（`filaxis cat` / `edit`，以及传输落在本机层的那一侧）不再被词法折叠：符号链接后面的 `..` 按内核语义解析，与 shell 看到的一致。此前 `link/../marker.txt` 会被折叠成另一个文件，且不报错（0.2.13 两种模式都是内核语义；0.3.0 开发中引入，发布前修掉）。`--request-file`、`--script-file` 由 CLI 按相对路径直接读取，本来就是内核语义。
- **[GPT]** `filaxis stream open` 没写目标时，命令落在调用方的工作目录。经 Daemon 时此前落在 Daemon 自己的目录（0.2.13 是调用方的）：`openStream` 操作补上 `cwd` 参数，与 `exec`、`observe`、`batch` 同一规则。
- **[GPT]** `filaxis-mcp` 断线重连前也过线协议握手。此前只在首次连接前校验，Daemon 中途被换成另一个版本（升级/回滚后重启）时排队的请求会原样交给它。现在版本不一致即拒绝接入：排队中还没发出的请求报错（`outcome: "not_sent"`），代理以退出码 1 结束。
- **[GPT]** 多个 `filaxis-mcp` 客户端同时冷启动时都接得上 Daemon。此前只有拉起成功的那个能用，其余报「Daemon 进程提前退出」退出（构建产物实测四个里只成一个）。
- **[GPT]** 经 Daemon 的 `connectSshBatch` 恢复可用。Daemon 解包 RPC 参数时把数组换成了空对象，而它的参数恰是一个数组；现在对象与数组都原样交给操作。
- **[GPT]** CI 的 Node 作业恢复：`node scripts/check-boundaries.ts` 靠类型剥离直接运行，相对导入须写真实扩展名（此前写作 `.js`，Node 下 `ERR_MODULE_NOT_FOUND`）。
- **[GPT]** 分层门禁不再放行 `import("x").then(…)`、`.catch(…)`、`.default` 这类动态取值写法（此前点号后一律当成类型成员访问）。
- **[GPT]** 调用方机器上的其余路径（`put` / `get` 的本机侧文件、批次 exec 步骤的 `commandFile`、`exec --out`、`batch --out-dir`、SSH 密钥文件）同样只补前缀、不折叠，与 shell 看到的是同一个文件。此前被词法折叠，会上传另一份文件、执行另一份脚本，且都退出 0（0.2.13 的一次性模式是内核语义；0.3.0 开发中引入，发布前修掉）。
- **[GPT]** `filaxis-mcp` 的线协议握手没答上来（`/status` 报错、连不上、超时）时不再开连接，稍后再试；握手在途时客户端断开，迟到的握手结果不再触发连接。
- **[GPT]** `openStream({ cwd })` 不再另建驱动：工作目录作为观察窗选项交给所选驱动处理，SDK 注入的驱动与带 shell 配置的驱动不再被绕过。
- **[GPT]** 分层门禁再补两类取值写法：把成员取出来稍后调用（`const then = import("x").then`）与值位置的 `typeof import("x")`；是否只取类型改按所处位置判定。
- **[GPT]** 已存本机层的相对 `cwd` 按调用方目录锚定。此前经 Daemon 时以 Daemon 的目录为基准，而 `cat` 的路径基准按调用方解析——同一个层上 `exec` 与 `cat` 读到不同文件，都退出 0（0.2.13 经 Daemon 时两条命令都读 Daemon 目录下的文件，不一致在两种模式之间）。经 Daemon 的其它调用方（MCP、远程 SDK）没有「调用方目录」的概念，带相对 `cwd` 的已存层仍以 Daemon 的工作目录为基准，建议写绝对路径。
- **[GPT]** 下载的本地临时文件名不再折叠路径：`get` 到 `link/../dir/x` 这类路径时，临时文件此前被拼到词法折叠后的目录，目标目录明明存在也报 `ENOENT`（0.2.13 即如此）。普通下载与 SFTP 下载共用这个函数，都已修。
- **[GPT]** `filaxis-mcp` 的线协议握手请求有硬性期限（1.5 秒到点即断，不看连接是否空闲），并随代理收尾一起中止。此前是空闲超时，对端持续滴数据就永不触发；stdin 关闭后进程会被在途的握手请求拖住。同类的一并修掉：控制面请求（`/status`、`/health`、`/shutdown`——`probeDaemon`、启动器的握手、`daemon status` / `daemon stop`）一律按硬性期限；此前对着只滴数据不应答的对端，CLI 的命令与 `filaxis-mcp` 的启动都会被无限期拖住（真机上 `daemon status` 挂了 7 分钟）。操作类 RPC 不变，仍是空闲超时。配套：请求因期限或中止被销毁后，这条连接上其后的「结束」不再算作应答——Linux 上的 bun 此前会把半截应答当成一次 HTTP 200。
- **[GPT]** 分层门禁：表达式里的冒号（对象字面量的属性、三元表达式的分支）不再被当成类型标注，`const entry = { kind: typeof import("…") }` 这类动态取值会被拦下。
- **[GPT]** 已存本机层不写 `cwd` 时也以调用方目录为基准（上一批「相对 cwd 锚定」的补全）：不写 `cwd` 的层经 Daemon 时命令此前落在 Daemon 自己的进程目录，而 `cat` 的路径基准按调用方解析——同一个层上两条命令读到不同文件。现在已存本机层的描述符一律显式带上绝对 `cwd`（层自己的，没有则调用方的），文件与命令的基准取自同一个值。经 Daemon 的其它调用方（MCP、远程 SDK）的边界同上。
- **[GPT]** 修复上一批「下载的临时文件名不再折叠路径」引入的回归：POSIX 上反斜杠是普通的文件名字符，下载到含反斜杠的长文件名（如 242 字节）曾报 `ENAMETOOLONG`。分隔符改按平台认（Windows 两种都算，其余只认 `/`）。
- **[GPT]** 分层门禁：参数默认值表达式里的动态导入（`function f(p = cond ? a : typeof import("…"))`）不再被当成类型；参数表改为逐段判定（标注冒号、默认值的 `=`、参数表是否闭合），回调类型 `cb: (e: X) => typeof import(…)` 这类真类型不再被误拦。
- **[自挖]** 同构用例集：32 条与语言无关的声明式用例（`tests/isomorphism-corpus.ts`），在即弃进程内、SDK 长驻、Daemon 远程三种宿主上同参同果。1.x 的 Rust 内核将来拿同一份语料对照。
- **[自挖]** 经 Daemon 的 `filaxis-mcp` 以客户端的工作目录为基准，与进程内形态同参同果。此前相对路径与命令的工作目录都以 Daemon 自己的目录为基准：Daemon 在 A 目录启动、MCP 客户端在 B 目录运行时，同一个 `read_path { path: "marker.txt" }` 进程内读到 B 的文件、经 Daemon 读到 A 的，两边都报成功（`edit_file`、`transfer_file` 的 `local_path`、`run_command` 的工作目录同理）。代理在 SSE 握手时带上自己的工作目录，Daemon 按会话记住；已存本机层用自己的 `cwd`，SSH 层的路径原样。
- **[自挖]** `~` 展开与 tmux 窗格锁不再折叠调用方给的路径：`~/link/../key` 按 shell 与内核的语义解析（`..` 相对符号链接实际指向的位置），此前被词法折叠成 `~/key`，指向另一个文件；窗格锁文件此前可能落到折叠后的目录，那边不存在就报 `ENOENT`。
- **[自挖]** 有命令或后台会话在途时 `filaxis daemon stop` 也停得下。此前 Daemon 早已停止服务，但进程要陪在途命令跑完才退：CLI 等 5 秒报「停机核实超时…终态未知」、退出码 1；后台会话动辄几分钟到几小时，旧进程就活那么久，照提示加 `--force` 会把会话进程强杀成没人认领的孤儿。本机驱动销毁时收掉自己起的东西：在途命令中止、后台会话停机并核实（与 SSH 层「销毁即断链」对齐）。
- **[自挖]** bun 运行时下 Daemon 停机不再等在途请求。有 `/rpc` 请求在处理中时 `DaemonServer.stop()` 在 bun 下（Linux 实测 1.3.12）一直挂着，要等那条命令跑完才返回；Node 下不受影响。停机时连接逐个销毁，`close` 回调加 500ms 兜底。
- **[自挖]** 分层门禁（`bun run check:boundaries`）不再误拦真类型：类成员的标注（`class C { p: typeof import(…) }`）与带泛型的返回类型标注此前被当成动态取值拦下。补 58 条对抗语料：27 种取值写法全部拦下、31 种类型写法全部放行。
- **[自挖]** 多个 `filaxis daemon start` 同时冷启动时，输家报「Filaxis Daemon 已在运行 (pid=…, addr=…)」，不再报「Daemon 进程提前退出 (code=1)」。此前真机 5 个并发，最终只有一个 Daemon（结果正确），其余 4 个像是 Daemon 崩了，照着排查会白费工夫。
- **[自挖]** Daemon 的 `/rpc` 在应答前检测到调用方断开时，会向在途的 `runCommand`、`runBatch`、`observe` 传递中止信号。目标命令的终态以所选通道能核实的结果为准。
- **[GPT]** 断线错误保留 `reason: "disconnect"`、`channel` 和可核实的执行状态。Daemon 的无效 RPC 应答保留 `outcome: "unknown"`。MCP 只接受完整的 SSE 事件，单条 POST 传输失败只影响对应请求，迟到的重复结果会丢弃。SSH PTY 在输出排空后再判定完成哨兵。
- **[GPT]** 远程 SDK 的 `AbortSignal` 作用于在途请求。信号已经中止时，尚未发出的命令与批次步骤会跳过。显式停止本机会话并确认其结束后返回 `stopped`，会话自然结束时仍可报告命令的退出码。
- **[GPT]** Windows 本机命令取消时识别 Git Bash 启动器与实际 Bash 的 PID，已有的进程树清理可覆盖嵌套 Bash。
- **[自挖]** 本机 `exec` 中止时尝试停止能识别到的本机进程。POSIX 按父子关系识别进程并发出 `SIGTERM`，Windows 尽量结合 Git Bash 的进程表执行 `taskkill /T`。忽略信号的进程和 Windows 启动的 WSL 内部进程可能继续运行。SSH exec 通道请求终止本地 SSH 进程，PTY 通道发送 Ctrl-C。命令终态未经核实时，错误携带 `outcome: "unknown"`。
- **[自挖]** 上一条的运行时前提：bun 1.3.12（Linux 实测）在请求体读完后不再把连接的关闭送到 socket 上，Node 与 Windows 上的 bun 1.4.4 实测不受影响。Daemon 读 `/rpc` 请求体改为「读够 `Content-Length` 就暂停、应答后再放开」，请求流保持未完结才收得到断开；没有 `Content-Length` 的请求退回读完。

## 0.2.13

- **[DeepSeek]** 非交互 SSH 及其跳板代理启用 `BatchMode`，PTY 登录链保持可交互。认证失败依据原始 SSH 输出和本地配置报告。缺少完成哨兵时保留未知终态，由调用方决定是否再次连接。
- **[DeepSeek]** 一次性 PTY 命令（`filaxis exec --no-daemon --pty`）不再在输出结果后多等约 8 秒才退出。
- **[DeepSeek]** `batch` 的 exec 步骤可用 `commandFile` 引用脚本文件，替代 `command`（MCP 字段名为 `command_file`）。层名支持 `*` 与 `?` 通配，按已存或已注册的层名展开，没有任何匹配时整批拒绝。CLI 新增 `--max-parallel` 与 `--no-stop-on-fail`，覆盖计划里的对应字段。
- **[DeepSeek]** `filaxis forward list` 缺省只列仍在用的转发，`--all` 列出全部（MCP 为 `forward_list` 的 `include_closed`）。CLI JSON 与 MCP 的转发记录改用 snake_case 字段，`forwardId` 保留为兼容别名。
- **[DeepSeek]** `filaxis exec --json` 输出单行结构化结果；文本模式的完成标记在正文排空后输出，`2>&1` 合流时位于末尾。
- **[DeepSeek]** CLI 新增大输出落盘：`filaxis exec --out <文件>`、`filaxis batch --out-dir <目录>`。完整输出落到调用方本机并读回逐字节核对，终端只显示头 15 行和文件路径（配 `--json` 时输出文件路径与字节数）。不加这两个参数时行为不变。
- **[自挖]** 一次性模式（`--no-daemon`）按层文件里的 `driver` 加载已存层，不再把任何条目都当作 SSH 目标。
- **[自挖]** 修复穿层转发（`-L` 经 enterPipeline 进入内层）在 `ssh <目标>` 形态的进入步骤上全部静默失效：转发建立成功，但任何连接立刻被关闭且无报错。原因是给嵌套 ssh 的命令少包一层引号，内层桥接命令在目标机上没有被执行。docker / bash 结尾形态不受影响。
- **[自挖]** 独立 MCP 和 Daemon 的 MCP 入口都支持按名加载 CLI 保存的层，`run_batch` 也可以按通配匹配。带 `--layer NAME` 启动的 MCP 服务以指定层为默认目标，直接运行。SDK 可用 `createAgentToolkit` 的 `savedLayers` 和导出的 `loadLayerStore` 接入同一份层表。
- **[自挖]** 穿层执行保留 SSH 参数里的引号内容。桥接子进程启动失败或无输出即异常退出时，最近错误会显示在 CLI 和 MCP 的转发列表里。
- **[自挖]** `batch` 会明确拒绝未知顶层字段、格式错误的层目标和重复目标。脚本文件参数仅适用于 exec 步骤。

## 0.2.12

- 新增可显式启动的本机 Daemon。符合条件的 CLI 和 MCP 调用可共享命名层、转发与观察窗。MCP 代理断线后重连，已发出但终态未知的调用会按 `outcome: "unknown"` 返回。
- CLI 新增 `forward add/list/remove` 和 `stream open/peek/list/close`。MCP 的 `manage_layers` 新增动态转发操作，支持 SSH 本地转发、远端转发和 SOCKS。可非交互进入的内层环境支持本地 TCP 转发。
- SSH 转发等到实际就绪才返回成功。关闭时核实进程退出，结果未知时保留转发 ID。移除层名后仍可按 ID 操作活跃转发。
- CLI 在调用方目录解析本地文件和相对 SSH 凭据路径。OpenSSH 路径中的空格会保留，逐跳 SSH 的主目录由执行该跳的环境解析。
- Daemon 保留 RPC 错误详情并明确拒绝超过 16 MiB 的请求。CLI 会在执行前报告缺失或冲突的参数，观察流按指定分流分页并显示断流原因。

## 0.2.11

- MCP 工具清单从 18 个合并为 12 个。`read_path` 读取文件或列目录，`manage_path` 创建目录、移动或删除，`transfer_file` 统一上传与下载。层管理、后台会话和观察窗也采用合并后的入口，0.2.10 的旧工具名仍可直接调用。
- `edit_file` 支持直接创建 UTF-8 文本，默认拒绝覆盖已有文件。CAS 局部替换继续使用 `old` 和 `new`。
- `observe_stream` 可以开窗时返回首批日志，也可以按窗口 ID 继续读取。MCP 错误文本包含已知的 `outcome` 和会话句柄，方便只读文本的客户端核实结果。
- tmux 的文件传输按输出窗口分块，超长命令会提示先上传脚本。查询不存在或无权访问的路径会返回对应错误，并保留 tmux 会话。

- Windows 上以隐藏控制台方式启动 Filaxis 的 SSH 和 SFTP 子进程，覆盖匿名管道和文件中转。

## 0.2.10

- MCP `read_file` 在文本块显示文件正文，超限时标记截断，完整正文保留在结构化结果中。读取请求会拒绝未知字段和无效层名。
- MCP 后台任务的文本结果返回完整 `session_id` 和 `log_base`。终态核实回显退出码或说明，缺少退出码的 `exited` 声明会继续核实。单文件编辑报错列出未知字段，并提示多处替换的入口。
- SSH 轮询在确认进程组消失后重新读取退出码，保留恰好在两次核实之间写入的自然退出结果。
- 后台任务就绪检查失败时，MCP 文本也显示会话线索和已知终态。SSH 和 tmux 读取以短横线开头的文件名时按字面传递路径。
- SSH 和 tmux 拒绝损坏的 Base64 正文。tmux 的短文件读取也会核对解码长度，符号链接的读取元数据跟随其目标。

## 0.2.9

- MCP 新增 `list_directory`、`set_active_layer` 和非递归的 `delete_file`。
- `read_stream` 的 MCP 文本块显示日志帧和相应游标。后台会话与观察窗的选择条件移到工具描述首句。
- 命令和受控编辑拒绝无效目标参数，避免误用默认层。批量 `push_ssh` 返回前核对连接句柄，报告建连期间被移除或替换的层。
- 中英文 Skill 将任务选型放在入口，并解释 Compare-and-Swap（CAS）的写前检查、锁保护和写入方式。

## 0.2.8

- MCP 和 Agent Toolkit 的 `push_ssh` 可按目标或 SSH 配置别名列表批量建立命名层，逐目标报告新建、复用或连接失败，并返回可用于 `run_batch.layer` 的实际层名。
- 建立命名 SSH 层时按有效 OpenSSH 配置判断连接是否可复用。共享同一内网地址且经不同代理的 SSH 别名会分别建连。

## 0.2.7

- SDK `runBatch`、CLI `batch` 和 MCP `run_batch` 支持在计划或步骤的 `layer` 中指定多个命名层。多层步骤按 `id@layer` 报告，`after` 等待前置步骤的所有实例成功，整个批次共享并发上限。
- 批次启动前拒绝重复层名、展开后的 ID 冲突和可能覆盖同一本地文件的多层下载。MCP 文本模式按展开实例和实际采集的输出流分摊预算。

## 0.2.6

- Docker 镜像补齐本地执行所需的 Bash，默认 MCP 层可直接执行命令。
- 明确 MCP 一次性执行、后台会话和持续观察的选型。提供 `ready_marker` 时后台会话等待就绪再返回，下载校验等级由 `verification` 报告。
- 增加英文 Skill、MCP 快速入门、容器部署和双语基准报告。

## 0.2.5

- CLI `batch` 支持计划默认层和逐步覆盖，并从保存的层快照解析目标。无效参数在执行前拒绝。显式 `--help` 和 `-h` 输出到 stdout 并返回 0。
- SDK 公开 `transferLayerFile` 及其类型。exec 上传的新文件遵循目标层的 `umask`。POSIX 以私有目录暂存载荷，Windows 本地上传使用受保护的 NTFS ACL，覆盖后核对原 DACL。
- 本地上传和下载的审计只保留操作与终态元数据，避免记录载荷或传输流。
- MCP `run_batch` 新增 `output: "text"`，本机和 SSH 层在采集阶段限制预览大小，并保留完成哨兵、错误及编辑的写入方式和锁状态。默认 `full` 继续返回完整的结构化结果。

## 0.2.4

- Windows 启动 OpenSSH 子进程时补齐缺失的系统和账户变量，保留已有值。补全覆盖 SSH 身份解析、建层、exec、PTY、观察窗和 SFTP。
- 成功补齐 `SystemRoot` 时每个进程最多记录一次告警，CLI 和 MCP 写入 stderr，SDK 使用调用方注入的 logger。
- 增加缺失 Windows 系统变量的真实 SSH 回归测试，并更新 README 和 Skill 的排障说明。

## 0.2.3

- `FILAXIS_SSH_STDIO_MODE=inherit` 覆盖 SSH 配置解析、非交互建层和命令执行，支持直连、TCP 跳板及可重放的进入步骤。逐跳 PTY 等依赖交互通道的能力会给出明确提示。
- 新增 CLI `put/get` 和 MCP `put_file/get_file`。默认走目标层的 exec 通道，也可为可直达的 SSH 层选择 SFTP。传输结果报告校验等级和写入方式。
- `run_batch` 支持 `put` 和 `get` 步骤，可按依赖跨层传输。Skill 补充单文件、跨层批量和文件中转模式的用法。

## 0.2.2

- MCP `run_batch` 支持批次默认层和步骤级层覆盖。`after` 可跨层引用，`max_parallel` 约束整个批次，报告逐步标注命名层。
- 批次执行前校验参数、依赖和目标层。`read_stream` 缺少 `window_id` 时提示正确字段。`push_ssh` 区分同名层正在建链和已存在两种情况。
- 本地和 SSH 的默认执行通道隔离脚本语法解析。多行脚本的语法错误通过完成哨兵返回退出码，连接中断仍保留终态未知语义。
- Skill 说明批次并发、依赖和跨批次资源互斥的边界。Windows 会话测试复用项目的 Shell 发现逻辑。

## 0.2.1

- MCP 文本块展示 `run_batch` 的逐步结果、`run_command` 的多行输出和 `list_layers` 的层清单。
- 修复 Windows 原生 OpenSSH 使用跳板时的参数引用，支持跳板别名和 `user@host:port`。
- 新增 `filaxis mcp-config`，输出 JSON 或 TOML 格式的 MCP 配置片段。由 Agent 选择配置位置并合并。npm 包包含完整 Skill 与配套文档。

## 0.2.0

- `observe_stream` 持续开窗，返回窗口 ID。使用 `read_stream` 回看或续读，使用 `close_stream` 核实关闭。一次读取的等待时间由 `read_stream.wait_ms` 控制。
- Linux SSH 连接重建后可通过落盘证据接管会话、恢复 watcher 并核实停止。本地、SSH 和 tmux 的会话终态会核实所属进程组或 Windows Job。
- 修复执行哨兵、工作目录恢复、文件落位与权限保留、环境配置并发保存及事件订阅关闭。
- README 新增已验证的操作系统、连接方式和使用限制。

## 0.1.0（2026-11-13 · 摘帽首发）

以上 alpha.1–alpha.17 全部内容随本版正式发布。语义契约（终态三态 / 退出码是数据 /
完成哨兵 / 写入三轴 / PTY 四阶段）经五源审查 130+ 项修复与三季真实运维盲测背书；
CLI / SDK / MCP Server 三入口就绪。

### MCP Server（REQ-0003：Agent 工具面的结构化原生入口）

- **新增 `src/mcp-server.ts` + `bin/filaxis-mcp.ts`**：stdio MCP Server 薄壳（手写 JSON-RPC 2.0 子集零 npm 依赖——initialize 版本协商/tools/list/tools/call/ping；行分帧；通知无响应）；TOOL_DEFS 导出为单一来源（tools/list 同源序列化零漂移——11 工具全暴露，schema 断言锁定）；tools/call 直派 handlers + structuredContent 结构化透传 + isError 错误语义保留（EditConflictError/未命中/unknown 可程序化分支）；层绑定经启动参数（--host/--port/--user/--key/-J/--hop/--enter/--docker 与 CLI 同语义）；package.json bin 挂 filaxis-mcp
- 盲测痛点批：exec 增 `--stdin-script`/`--script-file` 免 Shell 命令通道（PowerShell ParserError 实测根因）；SKILL.md 10 秒复制即用配方 + Agent 形态升级路径（无速查时通读源码 44 万 Token 实测）；cat --help 拦截；edit 未命中免 Shell 通道指引 [盲测 B 组]

## 0.1.0-alpha.16（2026-11-13 · staged 等放行）

### 执行语义（终态三态 / 停止核实）

- ready 超时后停止结果诚实三态——unknown 挂 outcome+会话线索，不再谎称「已自动停止」[Sol]；顺线修 local-session 同款 [自挖]
- spawn_and_observe 启动后异常统一走共享 postLaunchFail（停止→核实→线索），observe_stream/CLI observe 全入口对齐 [Sol]
- stop_and_verify 停止通道抛错继续独立核实 [Sol]
- remote stop 先查 .code 再发信号（已退出会话不盲发 kill）；KILL 升级后仍活=unknown [全量审计 H3一][Sol]
- remote 停止/核实**进程组全树收割**：wrapper setsid 自成组长+.pgid 落盘，组感知停止/核实——多层脚本的孙进程不再漏杀谎报 stopped（真机三层树验证残留 0）[Astra]
- tmux stopSession 死亡证据三态化（CODE/DEAD/NOEV 探针，证据全缺=unknown 绝不 stopped）；先探针后信号；KILL 升级三段；探针失败/损坏记录（`CODE:7oops`）不采纳不进信号段 [Sol]
- verifySession 核实原语（.code 采纳+PID 身份戳+组感知存活），stopSession 接口类型收窄三态 [DeepSeek]
- 幽灵会话根除：启动握手两道闸（FX_MKDIR_FAIL / FX_SPAWN_FAIL）+ wrapper 亲写 .pid + 3s 等待窗；启动超时诚实 outcome:unknown [Sol]
- 终态尾行冲刷 flushTail 全 5 路径（无尾换行末行也喂 watcher）；日志消费会话级互斥 consumeChain（并发双消费/游标双跳根除）[Sol]
- 轮询改字节游标 tail -c（行对齐消费——半行不跳不重）；轮询链式调度防重入 [Sol][全量审计 H2]

### 安全（注入面 / 身份核验）

- 跳板 -J 参数化收口：结构化 SshJumpSpec 白名单（注入形态全拒）+ 策略传导 + 多跳显式拒绝；ProxyCommand 等价形态修复跳板 host key TOFU [Sol]
- PTY 二次渲染引用层（单引号包裹）+ 前导 `-` 选项注入拦截 [Sol]
- cwd 拼装安全引用 + cd 失败 fail-closed（退出码是数据：126）[Astra]
- env 三层语义统一：local 生效 / ssh exec 前缀注入 / PTY 与 tmux 显式拒绝；getEnv 改 printenv [Sol]
- 会话名/会话 ID 白名单校验收敛为共享机制 sanitizeSessionName + sessionBase（创建/读取/停止/核实全链——tmux 曾两处注入实锤）[Sol]
- PID 身份戳（/proc starttime）比对防复用误杀：stop 发信号前 + verify 判活 [全量审计 H3二][Sol]
- stdin 管道错误监听三处（shell/ssh/sftp 提前退出的 write 崩宿主根除）[Sol]
- file-transfer 并发独占临时名、校验先行于落盘、目标零污染链、空文件支持、校验等级显式（sha256|size）[Astra]
- M5 SFTP 路径 \n 注入与选项歧义双拒绝 [全量审计]

### 观察窗与会话引擎

- 观察流收尾统一到 close（跨 exit/close 半行拼合）+ 常驻 watcher meta 保护 + pending 64KB 保尾 [Sol]
- 跨块 UTF-8 全链 StringDecoder（stream-window/local/stream 三面）；观察流分块安全（块边界≠行边界≠UTF-8 边界）[Sol]
- 行回调内 stop() 不再打乱交付序（deferred finalize——本块按到达序交付完再收尾，exit 不抢跑 watcher）；超长行截断跨块一致（boundLine 头尾各保半——换行符落在哪块不再决定 watcher 结果）；onScreen 桥补 async 拒绝隔离；finalized 后迟到 data 零幽灵回调 [Sol]
- 本地观察窗：spawn error 监听（不崩宿主）、双流分离 Splitter、收尾统一到 close、并发同名预留、dispose 并发收割 [Sol]
- 同名窗重开帧号续编（文档「续编」承诺兑现——旧游标无缝续读不再静默漏帧）+游标超前 gap 显式；peekSince 增 lastDeliveredSeq（限页翻读续读锚——newestSeq 会跳未读帧，文档同步改写）；快照帧浅拷贝（改写返回帧不再殃及共享缓冲）[Sol]
- 续编锚独立字段 allocatedSeq（空窗 stop 不再归零覆盖已存帧号+空窗 peekSince 不误报 gap）；本地窗未完成行封顶（等待换行期间 buf 随输出无限涨——32MiB 无换行实测堆涨同量；封顶与入窗截断同公式，整行/分块输出逐字节一致）[Sol]
- exit 2s 兜底（孙进程持管道 close 永不发场景）+ 终态后 late data 拦截 + watchers 终态封板 [自挖·孪生审计]
- 跨 realm Promise 拒绝隔离收敛 async-guard 单一来源（EventBus on/once + 三会话管理器 onEvent + onLine/onExit 桥）[Sol]
- 事件总线四代迭代定稿：per-registration 记录表（同回调双注册/退订不损坏）、函数引用键（闭包碰撞根除）、入队前类型过滤、iterable 事件驱动取消+同步收尾 [Sol]
- computeDelta 尾部空行区归一（tmux 16K CI flake 根治——渲染填充不再骗「宁重复不丢」）[自挖]

### 连接与层管理

- 自定义工厂/注册驱动缓存命名空间隔离（B 不再拿 A 的连接）[Sol]
- driverKey 全量 config 入指纹 + fallbackCwd 归一化 + enter 别名归一 [Sol]
- connect 并发去重（in-flight 共享，init 失败清缓存销半建）[Sol]
- 并发同名建层预留 withNameReservation 全入口；身份判重限 SSH 双向（候选层过滤）[Sol]
- 共享连接多订阅者登记表 + per-stack 稳定闭包幂等订阅 [Sol]
- 事件桥：缓存命中/in-flight/首建三路径全登记订阅 [Sol]

### 编辑与传输

- writeMode 拆分（atomic-replace / inplace-write 两轴正交）——bind mount 深水区定案；三轴显式报告（mutex×verification×writeMode）全链透传 [用户][Sol]
- 多层 enter heredoc 逐层包裹（静默丢层根治——假成功比报错恶劣）[用户实测]
- H4 UTF-8 有损转换拒绝（decode→encode 回验）；H5 mv 保 symlink 拓扑+属性 [全量审计]
- editFile 真 2-RTT CAS（stat+sha256 内容指纹+flock；openssl fallback 摘要 bug 根治）[用户][Sol]
- mutex 保护等级（flock|degraded）贯穿调用链；flock 能力缺失与加锁失败分治 [Astra]

### tmux 后端

- execSession 启动握手对齐 remote 模板（FX 闸/wrapper .pid/等待窗/.st 戳）；wrapped 子 shell+换行（业务 exit 隔离+尾注释防吞）；env 支持；.st 守卫 kill [自挖·孪生审计]
- send-keys 命令长度硬边界 12K 收紧 + readFile 分页（pane 滚动窗口物理边界）[自挖·真机]
- PTY 键入大数据实证钉住（canonical 4096=分段线非丢弃线）[自挖·真机]
- M2 滚屏重叠 Delta / M6 NULL_DIALECT 永久缓存根除 [全量审计]

### 终端画面解析（VT100）

- rows:1 单行画面换行滚屏 TypeError（shift 后读空数组宽度）根治 [Sol]
- 宽字符显示列模型：CJK/emoji 占双格（右半空串占位 join 隐形）、光标/定位/退格按显示宽度、覆盖写清理宽字符残半、光标不落宽字符中间、autowrap 宽字符整体折行 [Sol]
- 擦除联动宽字符另一半（只清左半=占位折叠视觉左移）；OSC 终止符 ST（ESC 反斜杠）不再落画 [Sol]
- CSI 参数集补冒号（ITU T.416 子分隔符）——真彩色 SGR（38:2::R:G:B）不再中途退出污染画面 [Sol]
- CSI 完整消费（ECMA-48 参数区+中间字节——私有前缀/空格序列 ESC[>0c、ESC[2 q 整体吞掉）；csiBuf 128 上限+超限作废（无界参数流封顶）；DCS/SOS/PM/APC 字符串族吞载荷；嵌套 ESC 边角（ESC 态保持/CSI 态中断重开）[Sol][自挖·深排]
- CSI 命令空间分治：带中间字节/私有前缀的序列（ESC[2 SP A=SL 右移）不再剥杂质误入公有命令（曾当 CUU 上移写错行）——整体忽略；字符集选择族（ESC ( B）中间字节进 state4 吞终结字节（末字节曾落画）；LF 收编 wrap-pending（写满行后 LF+X 曾连跳两行）[Sol]

### 工具面 / CLI / 文档

- npx 兼容（bin 指编译产物 + CI Node 冒烟）[用户]
- ssh 形态 enter 非交互重放 + 拒绝文案 AI 可操作化 + --pty 开关 [用户实测]
- CLI `--` 终止选项解析 [Sol]
- runBatch 空计划内核级拒绝；编辑保护信息三层透传 [Sol][自挖]
- SKILL.md 总入口（选型决策树+契约速查+剧本索引）[用户]
- verifySession/文档八坑（命名统一/阈值漂移/strict 流程/成熟度列）[DeepSeek]
- README CI 覆盖如实分项（跨平台承诺不超前于验证）[Astra]
- 测试名与实际验证对齐（「CLI observe 读取异常」实为正常冒烟——如实改名；空输出假失败定位=时序窗过窄）[Astra]
- 全文档一致性扫描（spawn→execSession 等横切漂移 5 处）[用户]

### 执行健壮性（Gemini Hydrogen 全仓审查批）

- PTY 执行期断链即时感知（markerCycle poll 检 ready=false 立即 unknown——原空等 timeoutMs+5s 兜底）；入场预检（排队期 abort 已触发/前序 kill 后链死不空写 stdin）；editFile bytesAfter 全线字节口径（原 UTF-16 码元数——含中文时必误报）；空文件可编辑（size=0 有有效 sha）；观察流自然退出条目 TTL 回收（原仅 stop 删=泄漏）；不再 rmSync 共享 mux socket（execChannel 复用同 socket 不计 refCount——ControlPersist 自管过期）；enterCmd 词法分词（引号内空格路径曾按空白截断）；remote 会话派生路径全线 q() 引用+logDir 构造卫生（空白/单引号拒绝）；local verifySession pid 实测正门（原强转私有字段且不实测）；CLI exec 改 exitCode 不跳过 destroy；--port/--timeout/--duration 数值守卫；edit --write-mode 透传 [Gemini Hydrogen]

### Agent 实战体验（第十一季盲测痛点批）

- exec 增 `--stdin-script`/`--script-file` 免 Shell 命令通道（复杂脚本经宿主 Shell 转义常被拦死——PowerShell ParserError 实测；与 edit --stdin-json 同哲学）；SKILL.md 增 10 秒复制即用配方（盲测实测：无速查时 Agent 通读源码花 44 万 Token 零命令）+ Agent 形态升级路径指引（CLI 无状态短连接的局限→Toolkit 常驻）；CLI 冷启动提示已含 --layer 寻址 [盲测 B 组 transcript 深挖]

### 执行健壮性（Sol 五十二期）

- 本地窗 LineSplitter 迭代重写（递归处理剩余曾随块内换行数增长栈深——64KiB 短行批实测 18,473 帧 RangeError 栈溢出）；逐行截断判定（曾按整块长度——同批到达的短行被误截断，逐行判定后 12B 上限三行全完整）；maxFrames:0 显式无缓冲（slice(-0) 曾复制全数组失去上限）+peekLast(0/负) 返回空+newestSeq 无缓冲回落 allocatedSeq（号段不丢）[Sol]

### 执行健壮性（Gemini Hydrogen R11）

- tmux readFile 大分支双修（base64>tmp 曾分号连接——失败仍建空 tmp、wc 返 0 exit 0=静默空串；total 异常 throw 曾在 try 外遗留临时文件——挪 try 内走 finally 清理）；remote finalize 条目 60s TTL 回收（local 有 ttlTimer、remote 曾无——长驻进程 RemoteEntry 永久滞留内存累积）[Gemini Hydrogen]

### 执行健壮性（Gemini Hydrogen R10）

- LocalFileSystem 相对路径基于 descriptor.cwd 解析（曾落 process.cwd——与 ssh 层不一致，同代码跨后端读写不同文件）；tmux readSessionLog 补 offsetLines（曾静默忽略）；run_batch 步骤 id 空值入口显式报错（String(undefined)="undefined" 曾绕过内核校验）+edit 步骤 write_mode 透传（BatchEditStep/schema/editFileMulti 全链）；hopLabel 非法 jump 容错降级（曾令 layer list 整体崩溃）[Gemini Hydrogen]

### 执行健壮性（Gemini Hydrogen R9）

- 交互 Prompt 检测正则去 m 多行标志（历史输出中段 password: 字样曾误触发——$ 匹配每行行尾）+空 patterns 永不匹配（(?:) 曾匹配任意文本每轮误判）；pushChild/pushInto 清全部 10 个 enter 族别名（只清 3 个曾漏 7 个——父层容器命令残留在新主机重放）；tmux init 携 terminalId 重连显式 has-session 探活（restore 死会话曾静默成功到首次 exec 才炸——快失败）；timeoutMs 边界守卫（0/负/NaN 曾被 falsy 判断静默禁用超时或立即触发——CLI --timeout/--timeout 正数校验+驱动层显式拒绝）[Gemini Hydrogen]

### 执行健壮性（Gemini Hydrogen R8）

- PTY execMarker 子 shell+换行隔离（尾注释 `ls # x` 曾把 marker 全注释=挂死 120s+整链销毁；业务 exit 曾杀持久会话本体；hasRedirect 字面量误判曾跳过包裹——总是包裹最稳）+trap INT 用后即清；非 GNU 权限保持（chmod/chown --reference 仅 GNU——macOS/BSD/busybox 上 0600 私钥 editFile 后静默退化 0644；改 stat -c '%a' 数字模式 chmod NNN 全平台，真机 600→600 实证）；readLog lines 尾窗走尾部块读（曾 64MiB 全量读+split=数百 MB 堆峰——只读 lines*512B 尾块）[Gemini Hydrogen]

### 执行健壮性（Gemini Hydrogen R7）

- tmux 无尾换行末行不再静默吞掉（printf "OK" 与 marker 粘连曾被整行丢弃=空 stdout——marker echo 前置换行+strip 保留前缀；退出码先捕获再 printf——`$__fx_ec` 防 `$?` 被 printf 覆写）；ssh-pty PTY 通道 cwd 子 shell 支持（曾静默忽略——错目录操作隐患）；observe_stream/CLI observe 行数归一（local 热窗 50 vs remote 双流 1000 的 20 倍差——统一 readSessionLog 按流读+尾窗 500，自定义 driver 回落 tailLines）；toolkit descriptor 初始层注册命名表（list_layers 可见/push_into 有源）+建链失败不缓存（rejected Promise 永久复用=不自愈——每次重连）[Gemini Hydrogen]

### 执行健壮性（Gemini Hydrogen R6）

- 会话 .pid 原子落位（tmp+mv——创建与写入间隙 cat 读空→NaN 误报启动失败；remote/tmux 双修）；knownHostsFile 与策略正交（tofu 模式曾静默忽略——独立信任锚隔离意图失效，主连接+跳板 ProxyCommand 双修）；peekSince(0) 环形覆盖显式 gap（sinceSeq>0 曾把「从头读但历史已滚出」屏蔽=新消费者无感知丢帧）；重连完成后销毁竞态复查（不复活已销毁层）+重连期 exec 通道放行（独立连接不依赖 PtyLink）；local start 双修（logStreams error 监听+spawnImpl 异常回滚 entries/句柄——磁盘满崩溃与 fd 泄漏）；mux ControlPath 超长降级直连（macOS sun_path 104B——长 TMPDIR 下 too long for Unix domain socket）[Gemini Hydrogen]

### 执行健壮性（Gemini Hydrogen R5）

- local exec 超时/abort 后台续跑输出不再崩宿主（logStream 补 error 监听+data 侧 finished 守卫——原 ERR_STREAM_WRITE_AFTER_END 直崩）；ssh-pty init cwd 改真 PTY 通道（曾误调 execChannel——目录从未切换+多跳层 init 必败）；tmux execSession 组杀全树（setsid+.pgid 对齐 remote——单杀主 PID 漏孙进程谎报 stopped；真机三层树七进程组内残留 0 实证）；exec 通道四处 StringDecoder（PtyLink 双流/execChannel/本地 exec/tmux-invoker——跨 64KB pipe 边界多字节 UTF-8 撕裂）；临时文件 NAME_MAX 安全后缀（basename 近 255B 时截断+短 hash——ENAMETOOLONG 根治）[Gemini Hydrogen]

### 执行健壮性（Gemini Hydrogen R4）

- PTY 交互提示半行检测（password:/passphrase: 提示末尾无换行——只测完整行=滞留 pending 干等 20s；对未成行缓冲同测立即快速失败）；SshPtyDriver.fs 全操作查 exitCode（readFile 曾静默返回空串——runBatch read 步骤误报 ok）+远端 b64 直出本地解码（BSD base64 无 -d+二进制 UTF-8 拼接损坏双修）；tmux exec 支持 cwd（曾静默丢弃——误操作错误目录风险）+AbortSignal 显式拒绝指路；runBatch 工作池调度（曾波次屏障——同批慢步骤拖住全部空槽）；CLI --hop IPv6 防误拆（[ipv6]:port 方括号规范，裸多冒号整段作 host）+--docker 族白名单；readdir `command ls` 绕 alias [Gemini Hydrogen]

### 执行健壮性（Gemini Hydrogen R3）

- CommandExecuter 实例化（曾全 static——多 TerminalManager 静默互覆配置/共享锁链）；verifyLanding 边界匹配（裸 includes 曾让 web 匹配 web-bastion——FQDN 边界或全等）；connect 在途被 evict 后自毁不回填缓存（finally 只清自己的登记）；driverKey 键序 canonical（等价配置不再因字面量键序重复握手）；sftp batch 路径卫生（不 q()——解析器不认 shell 引号；引号/空白拒绝+指引 base64 管道）；remote poll 双流增量（stderr 行进 watcher——与 local 对齐）+组感知存活口径（与 stop/verify 同口径）；spawn_and_observe ready 轮询崩溃快速失败（每秒核实——启动即崩带真实退出码，不再空等 15s）[Gemini Hydrogen]
- **组信号命令全线 /bin/kill 绝对路径**：dash 的 kill 内建不认负 PID（`Illegal number: -`）——组杀/组探测在 dash 目标上曾静默失效（bash 目标掩盖）；真机 dash 复现链（poll 每轮存活探测误判死→watcher 永不命中）定位，真机 39 pass 复核 [自挖·真机]

### 执行健壮性（Gemini Hydrogen R2）

- tmux 不活动超时复活（存活检查曾每轮无条件重置 lastActivityAt——no_output_timeout_ms 形同虚设，违背「只杀哑不杀慢」）；交互 Prompt 空回复不再零延迟忙等（曾跳过 sleep 100% CPU）；local ready() 进程提前退出即时报错（曾空转到超时误报）+预退分支补 cancel+正则剥 g/y；stop 的 SIGKILL 升级定时器查 running（不再对已退 PID 补刀——PID 复用误杀面）；StreamWindow/LineSplitter 负索引截断防护同步（maxLineBytes<后缀长时越截越长——session-buffer 同款修复漏同步）；session-launcher 快捷渲染全线 shellQuote+sshOptions 危险字符拒绝（finalCmd 经 shell 执行的注入面）；LayerEnvStore 原子写 tmp 带进程 nonce（多进程并发踩踏）；EventBus.once 可被 off 取消（曾不记映射）[Gemini Hydrogen]

### 测试与稳定性

- 冷路径全仓摸排 57 路径+深入探针 28 条 [自挖·Astra 批评落实]
- 全弧孪生对齐审计（三十余期修复模式×全仓孪生面矩阵）[用户令]
- 注入面全仓深排（shell 模板插值点机械扫+逐条核）[用户令]
- 真机验证环境常设（bun+tmux+ssh 非标端口+跨跳板 -J 形态）[用户]

## 0.1.0-alpha.15（2026-11-10 · staged 等放行）

- enter 族语法糖（别名归一）+ 拼错键防线（编辑距离 ≤1 明拒）[用户实测]
- 发布物泄漏止血（files 白名单精确化 docs→docs/skills）[用户发现]

## 0.1.0-alpha.14（2026-11-08）

- 批次组合层 runBatch（after DAG + fail-fast + 逐步骤证据）[用户设计]
- CM 复用下沉（exec/观察共享 master）+ CLI 层快照（layer save/--layer）[用户]

## 0.1.0-alpha.13（2026-11-08）

- editFile 真 2-RTT（探测合成进读往返）；driverKey 丢三列（enter/hops/pty）补齐 [自挖]

## 0.1.0-alpha.12（2026-11-08）

- CLI 全量透传路径三件套（--hop/-J/--enter/--docker/--forward/--host-key）[用户否决阉割版定全量]

## 0.1.0-alpha.11（2026-11-08）

- observe 漏 await 根治 + edit 免 Shell 通道（--stdin-json/--request-file）[自挖][GPT 裁决]

## 0.1.0-alpha.10（2026-11-08）

- Claude 深审四问题收口：tmux destroy 误杀 / PTY 生命周期四阶段落地 tmux / local 执行审计一致性 / release 补 build（alpha.6~9 包缺 dist）[Claude]

## 0.1.0-alpha.9（2026-11-08）

- 进程树收割（POSIX 组杀+Windows taskkill）/ tailLines 双流 / editFile 2-RTT CAS [Gemini 盲测]

## 0.1.0-alpha.8（2026-11-08）

- editFile 一级导出 + toolkit 六工具 + `filaxis` CLI 五子命令 [Gemini 盲测]

## 0.1.0-alpha.7（2026-11-08）

- VT100 虚拟屏 + onScreen 屏桥（ncurses 光标重绘流可读化）[用户拍板]

## 0.1.0-alpha.6（2026-11-08）

- 观察窗下沉（StreamWindow/Registry）+ 冷启动握手顺带取身份 + discoverLayer 异步探测 [用户观察]

## 0.1.0-alpha.5（2026-11-08）

- PTY temporal isolation 四阶段（跨任务残影串台根治；超时只归还调用方 Promise，会话锁 DRAINING 等可信终态）[Gemini 故障注入]

## 0.1.0-alpha.4（2026-11-08）

- 完成哨兵原则 + outcome:unknown 语义（abort≠远端取消；无验证终态绝不推导成功）[Gemini 故障注入]

## 0.1.0-alpha.3（2026-11-08）

- ssh -tt 残留挂事件循环根除 / POSIX sh 通吃（FreeBSD/Alpine）/ DSM 探测 fallback [Gemini 真机巡检]

## 0.1.0-alpha.2（2026-11-08）

- resolveLocalShell（WSL 入口坑/Defender 扫描防护）/ files 白名单补齐 / createAgentToolkit 双层工具面 / watch 回溯匹配 [Gemini 试用]

## 0.1.0-alpha.1（2026-11-07）

- 首发 npmjs（stage publish 流程打通）

## 0.1.0（2026-11-07 · init）

- 牵丝 Filaxis 立项首发：执行内核/事件组合层/消费方三层；内核四红线（零个人Agent项目概念/零消息队列/零 LLM/零 npm 第三方依赖）

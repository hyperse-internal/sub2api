# Cursor-BYOK-Next 网络影响分析：为什么它会让整台机器变慢，以及如何只让它管 Cursor

> 一次针对本地 AI 代理工具 `Cursor-BYOK-Next` 的流量追踪记录。
> 目标：让 Cursor 直连国内 OpenAI 兼容服务，同时不影响终端里正在进行的其他工作。

---

## TL;DR

| 结论                   | 说明                                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 它**没有**劫持系统代理 | 二进制内 `networksetup` / `SystemConfiguration` / `SCDynamicStore` 命中 **0 次**；`scutil --proxy` 全程为关闭状态 |
| 它**只**监听回环地址   | `127.0.0.1:65420`（MITM 代理）、`127.0.0.1:51019`（本地 API），不监听 `0.0.0.0`                                   |
| 变慢的真正原因         | 通过**环境变量继承**，Cursor 及其派生进程（终端、MCP、Agent shell、构建工具）全部被塞进 MITM                      |
| 修复方式               | 在 shell 启动文件里**只剥离指向该端口的代理变量**，Cursor 自身不受影响                                            |
| 副作用边界             | Cursor 内置浏览器（webview）仍走 MITM，看网页请用外部浏览器                                                       |

一句话：**它不是 VPN，也不是系统级代理；它是一个被塞进 Cursor 进程环境的本地 HTTPS 中间人代理。**

---

## 一、背景：为什么需要这个东西

Cursor 的模型调用走的是自家协议（`api2.cursor.sh` + protobuf），不是普通 OpenAI 兼容接口。想用自己的模型服务，只有两条路：

1. Cursor 官方设置里填 "OpenAI API Key / Base URL" —— 只对部分模式生效，Agent 能力会打折；
2. 在本地起一个 **HTTPS 中间人代理（MITM）**，把 Cursor 发出去的请求解密、改写模型标识、再转发给目标服务商。

`Cursor-BYOK-Next` 走的是第 2 条。它由三部分组成：

```
┌─────────────────────────────────────────────┐
│  Cursor-BYOK-Next.app                        │
│                                              │
│  ① 本地 CA        ~/.cursor-byok-next/ca/    │
│     └─ 自签根证书，装进系统钥匙串并信任 SSL    │
│                                              │
│  ② MITM 代理      127.0.0.1:65420            │
│     └─ Rust + hudsucker，解密/改写/转发       │
│                                              │
│  ③ 本地 API       127.0.0.1:51019            │
│     └─ 模型目录、调用记录、配置               │
└─────────────────────────────────────────────┘
```

本地留存的配置可以印证：

```jsonc
// ~/.cursor-byok-next/harness.json
{ "enabled": true, "proxyPort": 65420, "preferredPort": null }

// ~/.cursor-byok-next/providers.json（已脱敏）
{
  "id": "…",
  "name": "DeepSeek-V4.1-Flash-1017",
  "kind": "custom",
  "baseUrl": "https://<你的国内中转>/v1",
  "protocol": "openai-chat",
  "enabled": true
}
```

CA 证书本身：

```
subject = CN=Cursor-BYOK-Next Local CA, O=Cursor-BYOK-Next
有效期   = 2026-12-12 → 2036-12-11
存放     = /Library/Keychains/System.keychain（SSL 信任已开启）
```

---

## 二、现象

- 开着 BYOK 时，浏览器、本地音乐播放器、编辑器整体都变慢；
- 退出 BYOK 后，一切恢复正常；
- 系统设置 → 网络 → 代理 → 全部开关都是关的（这是最初最大的困惑点）。

---

## 三、排查过程

### 3.1 先排除"系统代理被打开"

```sh
scutil --proxy
# HTTPEnable : 0
# HTTPSEnable: 0
# SOCKSEnable: 0
# ExceptionsList: localhost, 127.0.0.0/8, ::1
```

确认关闭。同时检查每个网络服务，`Novalink` / `Wi-Fi` 上残留的 `127.0.0.1:10808`（Clash 一类工具的旧配置）也是 `Enabled: No`，**与 BYOK 无关**。

### 3.2 再排除"全局 VPN / 虚拟网卡"

```sh
netstat -rn -f inet | head
# default  192.168.3.1  UGScg  en1     ← 默认路由仍走 Wi-Fi
```

系统里有一堆 `utun0..5`，但都没有 IPv4 地址、也没有被劫持成默认路由；`systemextensionsctl list` 返回 `0 extension(s)`，说明**没有安装 Network Extension**。

### 3.3 检查它是否真的会改系统配置

```sh
strings CursorBYOKNext | grep -icE 'networksetup|SCDynamicStore|SystemConfiguration|CFNetworkCopySystemProxy'
# 0
```

**命中 0 次** —— 它根本不具备修改系统代理的能力，也没申请任何特权 helper（`launchctl list` 无相关条目，无 `LaunchAgents` / `LaunchDaemons`）。

到这里可以下定论：**整机流量没有被它接管。**

### 3.4 那问题出在哪？看进程环境

```sh
ps eww -p <Cursor Helper PID> | tr ' ' '\n' | grep -iE 'PROXY|CA_CERTS'
```

输出：

```
HTTPS_PROXY=http://127.0.0.1:65420
HTTP_PROXY=http://127.0.0.1:65420
NODE_EXTRA_CA_CERTS=/Users/…/.cursor-byok-next/ca/ca.crt
NODE_USE_SYSTEM_CA=1
```

再从二进制里把启动器的完整逻辑还原出来（它写在自己的启动包装脚本里）：

```sh
# 摘自 BYOK 内置的 Cursor 启动器
export HTTPS_PROXY="$1" HTTP_PROXY="$1" https_proxy="$1" http_proxy="$1"
export NODE_USE_SYSTEM_CA=1 NODE_EXTRA_CA_CERTS="$2"
unset ALL_PROXY all_proxy NO_PROXY no_proxy      # ← 注意这一行
```

注意最后一行：**它主动 `unset` 了 `NO_PROXY`**，意味着连 `127.0.0.1`、`localhost` 这类本地请求都不能豁免。

同时 Cursor 自己的设置也被写了：

```jsonc
// ~/Library/Application Support/Cursor/User/settings.json
{
  "http.proxy": "http://127.0.0.1:65420",
  "http.proxySupport": "on", // 扩展也走代理
  "cursor.general.disableHttp2": true,
  "http.experimental.systemCertificatesV2": true,
}
```

于是实际的流量拓扑是：

```mermaid
flowchart LR
    subgraph Mac["本机"]
        subgraph Cursor["Cursor 进程树"]
            C1["主进程 / network service"]
            C2["Extension Host (agent-exec)"]
            C3["集成终端 / MCP / 构建命令"]
        end
        P["BYOK MITM<br/>127.0.0.1:65420"]
        L["BYOK 本地 API<br/>127.0.0.1:51019"]
        O["系统其他 App<br/>浏览器 / 音乐"]
    end

    C1 -->|HTTP(S)_PROXY| P
    C2 -->|HTTP(S)_PROXY| P
    C3 -->|继承环境变量| P
    P --> L
    P -->|解密改写后转发| U["api2.cursor.sh"]
    P -->|模型请求| D["国内 OpenAI 兼容服务"]
    O -->|不受影响| W["公网"]
```

### 3.5 最后确认 MITM 本身在超时

BYOK 自己的日志（`~/Library/Application Support/dev.cursorbyoknext.app/logs/app.log`）非常直白：

```
ERROR … Cursor upstream request failed path="/aiserver.v1.DashboardService/GetTeams"
      error=Connection reset by peer (os error 54)
WARN  … local loop request failed status=502 Bad Gateway

ERROR hudsucker::proxy::internal: Failed to connect to api.x.ai:443
      error=Operation timed out (os error 60)
ERROR hudsucker::proxy::internal: Failed to connect to status.x.ai:443
      error=Operation timed out (os error 60)

ERROR hudsucker: WebSocket message error
      error=IO error: peer closed connection without sending TLS close_notify
ERROR hudsucker: WebSocket close error
      error=WebSocket protocol error: Sending after closing is not allowed
```

连接与 IO 压力：

```sh
lsof -nP -iTCP:65420 | wc -l     # 20+ 条 ESTABLISHED，夹带若干 CLOSE_WAIT
ls -l ~/.cursor-byok-next/calls.db-wal   # 4MB 且持续增长

sqlite3 ~/.cursor-byok-next/calls.db 'select count(*), avg(duration_ms), max(duration_ms) from llm_calls;'
# 1000 | 10805 | 64009
```

单进程 MITM 要同时处理：`api2.cursor.sh` 的长连接 WebSocket、`api.x.ai`、`status.x.ai`、扩展市场、遥测、以及所有终端子进程的请求 —— 每一条都要**解密 → 校验 → 重新签名 → 转发**，还要把请求体和每一个 SSE chunk 落库。任何一环超时，都会表现为"整个编辑器卡住"。

---

## 四、根因

> 不是网络被劫持，是**进程环境被污染**。

责任链：

1. BYOK 启动 Cursor 时注入 `HTTP_PROXY` / `HTTPS_PROXY` / `NODE_EXTRA_CA_CERTS`；
2. Cursor 的一切派生进程**继承**这套环境变量（POSIX 语义，无法避免）；
3. 于是 `npm install`、`git fetch`、`curl`、dev server、MCP server、Agent 执行的 shell 命令，全部被塞进 MITM；
4. BYOK 又主动清除了 `NO_PROXY`，连本地回环都不放过；
5. MITM 是单进程、串行解密的瓶颈，上游一旦超时（`api.x.ai` 就在反复超时），队列就积压；
6. 用户感知：**整个编辑器 + 从它启动的一切都慢**。

至于"本地音乐 App 也变慢"：它本身不在 Cursor 进程树里，理论上是独立的。更合理的解释是 —— Cursor 侧连接数与重试风暴带来的 CPU / IO / 网络栈占用，间接影响了同机其它应用；退出 BYOK 后这些资源释放，于是"恢复正常"。

> 有一个点未做验证：`pf` 透明转发规则。这需要 root，且 BYOK 没有特权 helper，能力上做不到。如需彻底排除，可执行 `sudo pfctl -s info` 查看。

---

## 五、解决方案

目标很明确：

- Cursor 自己的模型请求 → 继续走 MITM → 直连国内服务；
- Cursor 派生的 shell / 终端 / 构建 → 全部直连；
- 系统其他 App → 保持原样（本来也没被碰）。

### 5.1 核心修复：只剥离 BYOK 注入的那一个代理

关键是要**精确匹配**，不能无脑 `unset`，否则会误伤 Clash、公司代理等合法配置。

写入 `~/.zshenv`（zsh 的 `.zshenv` 对所有 shell 生效，包括非交互命令，正好覆盖 Agent 跑的命令）：

```sh
# --- Cursor-BYOK-Next: keep non-Cursor shells off its loopback MITM proxy ---
# BYOK injects HTTP(S)_PROXY=http://127.0.0.1:<proxyPort> into Cursor's env, and
# Cursor's terminals / agent shells inherit it. Strip only that exact loopback
# proxy so terminals, MCP servers and builds go direct, while Cursor's own model
# traffic keeps using the MITM. Any other proxy (Clash, corp, etc.) is untouched.
if [ -n "${HTTP_PROXY:-}${HTTPS_PROXY:-}${http_proxy:-}${https_proxy:-}${ALL_PROXY:-}${all_proxy:-}" ] \
  && [ -r "$HOME/.cursor-byok-next/harness.json" ]; then
  _cbn_port=$(sed -n 's/.*"proxyPort"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' \
    "$HOME/.cursor-byok-next/harness.json" | head -n 1)
  if [ -n "$_cbn_port" ]; then
    for _cbn_var in HTTP_PROXY HTTPS_PROXY http_proxy https_proxy ALL_PROXY all_proxy; do
      eval "_cbn_val=\${$_cbn_var-}"
      case "$_cbn_val" in
        *"127.0.0.1:$_cbn_port"*) eval "unset $_cbn_var" ;;
      esac
    done
    unset _cbn_var _cbn_val
  fi
  unset _cbn_port
fi
```

设计要点：

| 细节                               | 原因                                                    |
| ---------------------------------- | ------------------------------------------------------- |
| 端口从 `harness.json` **动态读取** | 以后在 UI 里换端口不用再改脚本                          |
| 先判断有没有代理变量再读文件       | 绝大多数 shell 不产生任何额外开销                       |
| 用 `case` 做**子串精确匹配**       | 只匹配 `127.0.0.1:<该端口>`，别的代理原样保留           |
| 放在 `.zshenv` 而非 `.zshrc`       | 非交互 shell（`zsh -c`）也会加载，覆盖 Agent 执行的命令 |

同样的逻辑追加到 `~/.bashrc`（注意插在 Kiro 的 `post block` **之前**，那个块要求保持在文件末尾）。

### 5.2 配套注意项

1. **必须从 BYOK 启动 Cursor**。否则拿不到 `NODE_EXTRA_CA_CERTS`，Node 侧 TLS 校验会失败。
2. **不要开任何"系统代理 / 全局模式"**。它本身没有这个能力，手动去开反而会污染整机。
3. **不要在 Cursor 内置浏览器里开网页**。`http.proxySupport: "on"` 会让 webview 也走 MITM，这是"网页越来越慢"的直接来源。
4. **网页搜索 / 图片生成尽量走 `upstream`**。BYOK 内部有 `settings.webTools.mode` 与 `settings.imageGen.mode`（枚举 `local` / `upstream`）：`local` 表示由本机代理出网，慢且易超时；`upstream` 交给 Cursor 云端直连。
5. **长会话前重启一次 BYOK**。`calls.db` 已在累积（1000 条调用 + 4MB WAL，每个 SSE chunk 都落库），连接若不释放，CLOSE_WAIT 会越堆越多。

---

## 六、验证

改完后逐项确认：

```sh
# 1) BYOK 代理确实被剥离（在 Cursor 新开的终端里执行）
echo ${HTTPS_PROXY:-direct}
# 期望：direct

# 2) 系统代理仍全关
scutil --proxy | grep -E 'HTTPEnable|HTTPSEnable|SOCKSEnable'
# 期望：全部 : 0

# 3) 只有 Cursor 在连 MITM
lsof -nP -iTCP:65420 | grep -v CursorBYOK
# 期望：只剩 Cursor / Cursor Helper

# 4) 直连国内服务可达（401/404 都算通，关键看能否建连）
curl -sS -o /dev/null -w '%{http_code} %{time_total}\n' https://<你的国内中转>/v1/models
```

自检脚本的四种场景（改完当天实测）：

| 场景      | 输入                                                                | 期望             | 结果 |
| --------- | ------------------------------------------------------------------- | ---------------- | ---- |
| BYOK 注入 | `HTTP(S)_PROXY=127.0.0.1:65420`                                     | 被剥离           | ✅   |
| 其他代理  | `HTTP(S)_PROXY=127.0.0.1:7890`                                      | 原样保留         | ✅   |
| 混合      | `HTTPS_PROXY=127.0.0.1:65420` + `ALL_PROXY=socks5://127.0.0.1:7891` | 只剥前者         | ✅   |
| 干净环境  | 无代理变量                                                          | 无报错、无副作用 | ✅   |

---

## 七、边界与风险

这套方案解决了"污染"，但有几件事它管不到，需要心里有数：

1. **MITM 依然看得见 Cursor 的全部流量**。CA 私钥在 `~/.cursor-byok-next/ca/ca.key`，且该 CA 已被系统信任 —— 等于本机存在一个可以签任意站点证书的根证书。不用时建议从钥匙串移除并删除私钥。
2. **Cursor 内置 webview 仍被代理**。这是 `http.proxy` 的固有行为，无法按域名拆分。
3. **`NO_PROXY` 被启动器反复清空**。你无法在 Cursor 内让某个域名豁免，只能靠外部 shell 层兜底（即本方案）。
4. **单进程 MITM 是性能天花板**。高并发长连接场景下，`api.x.ai` 类超时会持续出现；这不是配置问题，是架构层面的。
5. **`pf` 规则未验证**（需 root）。BYOK 无特权 helper，能力上不可能，但若追求彻底可自行确认。

---

## 八、速查表

| 项目          | 值                                                                  |
| ------------- | ------------------------------------------------------------------- |
| 应用          | `/Applications/Cursor-BYOK-Next.app`（0.1.5，arm64）                |
| 配置目录      | `~/.cursor-byok-next/`                                              |
| MITM 代理     | `127.0.0.1:65420`（端口见 `harness.json`）                          |
| 本地 API      | `127.0.0.1:51019`                                                   |
| 本地 CA       | `~/.cursor-byok-next/ca/ca.crt` + `ca.key`                          |
| 调用记录      | `~/.cursor-byok-next/calls.db`（SQLite，含请求/响应分块）           |
| 运行日志      | `~/Library/Application Support/dev.cursorbyoknext.app/logs/app.log` |
| Cursor 侧设置 | `http.proxy` / `http.proxySupport` / `disableHttp2`                 |
| 修复落点      | `~/.zshenv`、`~/.bashrc`                                            |
| 回滚方式      | 删除两处带 `Cursor-BYOK-Next` 注释的代码块                          |

---

_本文所有命令均在 macOS（Darwin 27.2.0，arm64）实机执行；涉及的服务域名与密钥已脱敏。_

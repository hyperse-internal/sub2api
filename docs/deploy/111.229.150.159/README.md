# 111.229.150.159

| 项 | 值 |
| --- | --- |
| SSH | `ubuntu@111.229.150.159`，端口 **8011** |
| 密钥 | `111.229.150.159.pem` |
| 面板域名 | `ai.shunquan.wang`（日常发布目标） |
| Nginx · 面板 | `ai.shunquan.wang` |
| TLS · 面板 | `ai.shunquan.wang/{ai.shunquan.wang.pem,key}` → 服务器 `ai_shunquan_wang.{crt,key}` |
| 布局 | `/opt/sub2api`；systemd `sub2api`；PM2 `alphaio-docs`；PG `sub2api` / Redis DB 1 |

发布时用 [生产部署.md](../生产部署.md) 的 `use_target 111.229.150.159`（`-p 8011` / `REMOTE_SUDO=sudo `）。要求 `ubuntu` 免密 sudo；`/opt/sub2api/logs` 需对 `ubuntu` 可写（website 日志）。

日常覆盖升级走仓库发布文档；**不要**再加 `AUTO_SETUP`。

## 关闭中的站点（默认不上机）

见 [红线.md · 站点开关](../红线.md#站点开关默认关闭)。仓库保留对照，发布流程默认不执行。

| 目录 | 域名 | 开关 | 说明 |
| --- | --- | --- | --- |
| `www.alphaio.vip/` | `alphaio.vip` / `www.alphaio.vip` | `ENABLE_WWW_ALPHAIO`（默认 `0`） | 备案主站静态资源 → `/opt/sub2api/mainsite` |
| `token.alphaio.vip/` | `token.alphaio.vip` | `ENABLE_TOKEN_ALPHAIO`（默认 `0`） | 面板+docs 反代站点 |

后续要启用：当次会话把对应开关设为 `1`，再按 [服务器部署.md](../服务器部署.md) 相关节执行；不要在 `all|website|go` 里顺手带上。

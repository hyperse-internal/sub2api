# 111.229.150.159

| 项 | 值 |
| --- | --- |
| SSH | `ubuntu@111.229.150.159`，端口 **8011** |
| 密钥 | `111.229.150.159.pem` |
| 面板域名 | `ai.shunquan.wang` |
| 备案主域 | `alphaio.vip` / `www.alphaio.vip`（静态 `docs/mainsite` → `/opt/sub2api/mainsite`；`ENABLE_WWW_ALPHAIO=1`） |
| Nginx | `ai.shunquan.wang`（面板+docs）；`alphaio.vip`（主站，对照 `www.alphaio.vip/www.alphaio.vip`） |
| TLS · 面板 | `ai.shunquan.wang/{ai.shunquan.wang.pem,key}` → 服务器 `ai_shunquan_wang.{crt,key}` |
| TLS · 主站 | `www.alphaio.vip/{www.alphaio.vip.crt,key}` → 服务器 `www_alphaio_vip.{crt,key}`（`*.alphaio.vip` + `alphaio.vip`） |
| 布局 | `/opt/sub2api`；systemd `sub2api`；PM2 `alphaio-docs`；静态主站 `mainsite/`；PG `sub2api` / Redis DB 1 |

发布时用 [生产部署.md](../生产部署.md) 的 `use_target 111.229.150.159`（`-p 8011` / `REMOTE_SUDO=sudo `）。要求 `ubuntu` 免密 sudo；`/opt/sub2api/logs` 需对 `ubuntu` 可写（website 日志）。

- 日常 Go / website：走仓库发布文档；**不要**再加 `AUTO_SETUP`。
- 发备案主站：`RELEASE_SCOPE=mainsite`，`TARGETS=(111.229.150.159)`（`ENABLE_WWW_ALPHAIO` 默认 `1`），按 [服务器部署.md](../服务器部署.md) §2.4 / §2.5 / §3.4 与 [结果验证.md](../结果验证.md) §4。
- 域名或证书变更时，按服务器部署上传 TLS 并更新对应 Nginx 站点后 `nginx -t && reload`。

## 仍关闭的站点

见 [红线.md · 站点开关](../红线.md#站点开关)。

| 目录 | 域名 | 开关 | 说明 |
| --- | --- | --- | --- |
| `token.alphaio.vip/` | `token.alphaio.vip` | `ENABLE_TOKEN_ALPHAIO`（默认 `0`） | 关闭；改 `1` 才允许装/改 Nginx/TLS |

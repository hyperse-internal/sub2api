# 111.229.150.159（agi.alphaio.vip）

| 项 | 值 |
| --- | --- |
| SSH | `ubuntu@111.229.150.159`，端口 **8011** |
| 密钥 | `111.229.150.159.pem` |
| 域名 | `agi.alphaio.vip` |
| Nginx 站点 | `agi.alphaio.vip` |
| TLS | `agi.alphaio.vip.{pem,key}` → 服务器 `agi_alphaio_vip.{crt,key}` |
| 布局 | `/opt/sub2api`；systemd `sub2api`；PM2 `alphaio-docs`；PG `sub2api` / Redis DB 1 |

发布时用 [生产部署.md](../生产部署.md) 的 `use_target 111.229.150.159`（`-p 8011` / `REMOTE_SUDO=sudo `）。要求 `ubuntu` 免密 sudo；`/opt/sub2api/logs` 需对 `ubuntu` 可写（website 日志）。

日常覆盖升级走仓库发布文档；**不要**再加 `AUTO_SETUP`。

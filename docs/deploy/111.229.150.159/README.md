# 111.229.150.159（ai.shunquan.wang）

| 项 | 值 |
| --- | --- |
| SSH | `ubuntu@111.229.150.159`，端口 **8011** |
| 密钥 | `111.229.150.159.pem` |
| 域名 | `ai.shunquan.wang` |
| Nginx 站点 | `ai.shunquan.wang` |
| TLS | `ai.shunquan.wang.{pem,key}` → 服务器 `ai_shunquan_wang.{crt,key}` |
| 布局 | `/opt/sub2api`；systemd `sub2api`；PM2 `alphaio-docs`；PG `sub2api` / Redis DB 1 |

发布时用 [生产部署.md](../生产部署.md) 的 `use_target 111.229.150.159`（`-p 8011` / `REMOTE_SUDO=sudo `）。要求 `ubuntu` 免密 sudo；`/opt/sub2api/logs` 需对 `ubuntu` 可写（website 日志）。

域名或证书变更时，按 [服务器部署.md](../服务器部署.md) 上传 TLS（2.3）并更新 Nginx 站点后 `nginx -t && reload`（3.3）。

日常覆盖升级走仓库发布文档；**不要**再加 `AUTO_SETUP`。

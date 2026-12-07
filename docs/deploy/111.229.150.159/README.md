# 111.229.150.159（agi.alphaio.vip）

| 项 | 值 |
| --- | --- |
| SSH | `ubuntu@111.229.150.159`，端口 **8011** |
| 密钥 | `111.229.150.159.pem` |
| 域名 | `agi.alphaio.vip` |
| Nginx 站点 | `agi.alphaio.vip` |
| TLS | `agi.alphaio.vip.{pem,key}` → 服务器 `agi_alphaio_vip.{crt,key}` |

发布时用 [生产部署.md](../生产部署.md) 的 `use_target 111.229.150.159`（会带上 `-p 8011` / `REMOTE_SUDO=sudo `）。要求 `ubuntu` 免密 sudo。

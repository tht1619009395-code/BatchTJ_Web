# BatchTJ Web · 同济绳网 Canvas 课堂批量签到网页版

零外部依赖的 **同济大学 Canvas 课堂批量扫码签到网页版**，100% 兼容「同济绳网（TJ Inter-Knot）」鸿蒙/安卓版与 BatchTJ Android/iOS 的 `{"users":[...]}` JSON 账号格式。

## 核心特性
- **纯本地隐私存储**：所有账号与签到历史仅保存在浏览器 `localStorage`，Node.js 服务端完全无状态、无数据库、不落盘，仅作为防 CORS 的同济白名单无状态代理。
- **多种识码方式**：支持 **摄像头实时扫码**、**上传二维码图**、**拖拽图片**、**Ctrl+V 直接粘贴微信/QQ 截图** 以及 **手动粘贴签到链接**。
- **并发防串号 & 失败补签**：每个账号独立无 CookieJar 并发请求，禁用自动 3xx 重定向；支持「仅补签失败账号」与在线校验 Cookie 有效性。
- **同济蓝深浅主题**：支持「浅色 / 深色 / 跟随系统」一键切换，桌面端双栏 + 手机端自适应。

## 快速启动
需要 Node.js 18+（无需 `npm install`）：

```bash
node server.mjs
```

默认监听 `http://localhost:38080`（同时打印局域网 IP 供手机浏览器访问）。可通过环境变量自定义端口：

```bash
PORT=8080 node server.mjs
```

## 运行测试
```bash
node test.mjs
```

# 本地交互预览

需要 Node.js 22.13+。在仓库根目录运行：

```powershell
npm.cmd --prefix bin/preview install
npm.cmd --prefix bin/preview start
```

打开 http://127.0.0.1:4000/ 或 http://127.0.0.1:4000/publications/，修改源码后刷新页面即可。Ctrl+C 停止。

此工具用 LiquidJS、Markdown 和 Sass 渲染当前模板，方便在未安装 Ruby 时测试 About 与静态 Publications；生产部署仍由 Jekyll 执行。Jekyll Scholar 动态生成书目、Ruby 插件、完整博客生成需在正式 Jekyll 环境验证。

统计接口调用仓库中实际的 Worker 代码与 schema.sql，通过 Node SQLite 适配器保存在 `_site/local-preview/visits.sqlite`。本地没有 Cloudflare 地理信息，因此计入 Unknown/其他地域，不填示例地域数据，也不访问线上 D1。顶部有本地预览提示。服务只监听本机，网页仅能请求公开页面和 assets，不能读取配置、数据库、源码目录或 Git。

如果存在先前浏览器校验缓存，预览可复用 `_site/stability-audit` 下的 Bootstrap、MDB CSS 和 jQuery；其他 CDN 资源沿用模板，需要网络。此缓存不存在时直接使用原始 CDN。

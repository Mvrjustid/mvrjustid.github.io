# 本地交互预览

需要 Node.js 22.13+。在仓库根目录运行：

```powershell
npm.cmd --prefix bin/preview install
npm.cmd --prefix bin/preview start
```

打开 http://127.0.0.1:4000/ 或 http://127.0.0.1:4000/publications/，修改源码后刷新页面即可。Ctrl+C 停止。

此工具用 LiquidJS、Markdown 和 Sass 渲染当前模板，方便在未安装 Ruby 时测试 About 与静态 Publications；生产部署仍由 Jekyll 执行。Jekyll Scholar 动态生成书目、Ruby 插件、完整博客生成需在正式 Jekyll 环境验证。

统计接口调用仓库中实际的 Worker 代码与 schema.sql，通过 Node SQLite 适配器保存在 `_site/local-preview/visits.sqlite`。本地没有 Cloudflare 地理信息，因此计入 Unknown/其他地域，不填示例地域数据，也不访问线上 D1。顶部有本地预览提示。服务只监听本机，网页仅能请求公开页面和 assets，不能读取配置、数据库、源码目录或 Git。

预览与正式页面共用 `assets/lib/` 下的脚本、样式和字体。升级依赖时请同步修改版本目录和 `_config.yml` 中的版本与完整性校验值。论文卡片使用 `assets/img/thumbs/` 下的 WebP 缩略图，显示宽度为 240 像素，建议按原比例导出 480 像素宽的缩略图并填写实际宽高。

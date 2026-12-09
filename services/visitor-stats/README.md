# 访客统计部署

这是独立的 Cloudflare Worker + D1 服务，不改变现有网站托管。只有 About 加载统计脚本；浏览器在空闲时向 `/stats` 发送一个小型 POST，返回累计值和本次访问的统计结果。没有地图、第三方 SDK、字体或 IP 定位 API。

## 一次性接入（PowerShell）

所有命令都要在本服务目录执行，不能在用户目录 `~` 下直接运行，否则找不到 `schema.sql` 和 `wrangler.jsonc`。如果使用 Git Bash，先执行 `cd /d/repo/mvrjustid.github.io/services/visitor-stats`；PowerShell 使用下面的 Windows 路径。

本地需要 Node.js 22 或更新的 LTS。先在 Cloudflare 控制台确认配置里的 `account_id` 是你要使用的 **Account ID**（不是 Zone ID）。当前按你提供的账号 ID 填写。

```powershell
cd D:\repo\mvrjustid.github.io\services\visitor-stats
npx wrangler@4 login
npx wrangler@4 d1 create chongyang-visitor-stats
```

登录命令会打开浏览器完成授权，不需要创建 API Key。将创建数据库命令返回的 `database_id` 填进 `wrangler.jsonc` 的 `REPLACE_WITH_DATABASE_ID`，再执行：

```powershell
npx wrangler@4 d1 execute chongyang-visitor-stats --remote --file=schema.sql
npx wrangler@4 deploy
```

将部署输出的 HTTPS 地址加上 `/stats`，填入网站根目录 `_config.yml`：

```yaml
visitor_stats_endpoint: "https://chongyang-visitor-stats.<你的子域>.workers.dev/stats"
```

提交并部署网站后，打开 About，首次访问时 Network 应只看到一个 `/stats` POST，无 OPTIONS 预检。成功获取统计后，同一浏览器使用 24 小时本地缓存，期间刷新或重新打开页面都不会再次请求或计数。没有后台轮询：缓存过期后，下一次访问 About 才会请求。workers.dev 在不同网络的可达性可能不同；如需要，可在 Worker Settings → Domains & Routes 绑定你拥有的 `stats.wangchongyang.ai`，将 endpoint 改为其 `/stats` 地址。无论使用哪个 API 域名，`ALLOWED_ORIGINS` 填的是**网站的源**。

如果使用其他网站域名或 Cloudflare Pages 预览域名，须把对应的完整源（如 `https://example.pages.dev`，无末尾斜杠）加入 `ALLOWED_ORIGINS`，再部署 Worker。不要使用 `*`。本地测试可临时添加 `http://localhost:4000`，测试完移除。

## 如需 API Token（无浏览器或 CI）

Cloudflare → My Profile → API Tokens → Create Token → Create Custom Token：

- Account → Workers Scripts → Edit
- Account → D1 → Edit
- Account → Account Settings → Read（Wrangler 账号识别）
- Account Resources → Include → 指定当前账号；不选所有账号。

这个方案部署到 workers.dev，不需要 Zone 权限。若让 Wrangler 管理自定义域路由，才需要额外的对应 Zone → Workers Routes → Edit；也可直接在控制台绑定域名。

只在本地终端或 CI Secrets 配置 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`。使用令牌时可以跳过 `wrangler login`。不要使用 Global API Key，也不要把令牌放进 `_config.yml`、JavaScript、Git 或聊天。Account ID 和公开接口地址可以提交，API Token 不可以。

官方参考：[Wrangler 环境变量](https://developers.cloudflare.com/workers/wrangler/system-environment-variables/)、[D1 初始化](https://developers.cloudflare.com/d1/get-started/)、[API Token 创建](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)。

## 数据口径和限制

- 统计从服务启用后开始，无法回填启用前的流量。
- 一次访问指同一浏览器在滚动 24 小时窗口内访问 About。24 小时后再次访问才会新增一次，并非按自然日零点重置。不等于独立人数，也不统计只访问其他页面的访客。历史累计保留，旧版的 30 分钟记录不会重新计算。
- 页面展示的全站累计值最多可能滞后 24 小时；其他新访客仍会各自记录一次。浏览器不允许存储、清除缓存或接口请求失败时，无法保证跨次访问复用这份缓存。
- 浏览器保留随机会话 ID 及汇总缓存；没有跟踪 Cookie。D1 只保存随机 ID、时间及洲/地域分类，ID 每天清理、保留不超过约 48 小时，累计值长期保存。不保存 IP、精确位置或浏览历史。
- 请求本身仍由 Cloudflare 处理；地域依据请求的 `cf.country`、`cf.continent`，IP 出口、VPN 和定位误差会影响分类。免费层配额以 Cloudflare 当前说明为准。
- 两组列表是同一批访问的两个视角，请勿相加。洲际按洲；地域中 CN、HK/MO/TW、其他亚洲、北美、AU、其他欧洲、GB 互斥，剩余归入“其他地域”。未知洲单列。
- 常见爬虫会跳过计数。公共匿名统计不是防作弊系统：清理浏览器存储、不同设备或刻意伪造请求会影响计数。
- 接口失败最多等待 5 秒，无重试或轮询。有缓存时保留缓存值，否则显示不可用；未配置接口时不发请求，数值用 `—`，不会把未接入误显示为 0。

## 验证

```powershell
npx wrangler@4 d1 execute chongyang-visitor-stats --local --file=schema.sql
npx wrangler@4 dev
```

本地 `request.cf` 可能为空，此时进入未知洲/其他地域；生产地理信息只在 Cloudflare 边缘有效。自动化测试位于根目录 `tests`，不随 Jekyll 发布。

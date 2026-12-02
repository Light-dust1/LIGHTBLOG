# LIGHTBLOG 创世

这是一个可独立安装的 Halo 主题，包含沉浸式首页、访客控制台、博客与个人栏目，以及管理台的「创世内容」入口。

## 安装与预览

在本目录运行以下 PowerShell 命令。生成的 ZIP 可以从 Halo 管理台的「主题 → 切换主题 → 本地上传」安装。

```powershell
$zip = Join-Path $env:TEMP 'theme-lightblog-creation.zip'
Compress-Archive -Path theme.yaml, settings.yaml, templates, ui-plugin -DestinationPath $zip -Force
```

从主题列表中预览「LIGHTBLOG 创世」，或将其设为当前主题。主题设置中的「沉浸式首页」允许编辑简介、四张封面及其名称。首次打开默认使用第一张封面，同一标签页刷新时随机换景。

已有安装可从「主题管理 → 上传安装 / 升级」上传新版。启用主题后刷新管理台，进入「内容 → 创世内容」。主题表单使用 Halo 原生设置，文章与相册内容保存在 Halo 内容库中。

## MySQL 部署

从仓库根目录先运行 `./gradlew :ui:doBuild`，再运行 `./gradlew :application:bootJar`。交付物包括 `application/build/libs` 生成的 Halo JAR，以及按上文打包的创世主题 ZIP。为本站创建一个 `utf8mb4` 数据库，再用 JDK 21 启动 JAR。

| 应用设置 | 用途 |
| --- | --- |
| `SPRING_PROFILES_ACTIVE=mysql` | 启用 Halo 的 MySQL 配置。 |
| `SPRING_R2DBC_URL` | 指向本站专用的 MySQL 数据库，格式为 `r2dbc:pool:mysql://数据库主机:3306/库名`。 |
| `SPRING_R2DBC_USERNAME`、`SPRING_R2DBC_PASSWORD` | 由服务运行环境提供本站的数据库账号和密码。该账号需要在本站数据库内完成初始化和日常读写。 |
| `HALO_WORK_DIR` | 指向独立的持久化目录，用于保存主题和本地附件等文件。备份与迁移时同时保存该目录及数据库。 |
| `HALO_EXTERNAL_URL` | 填写访客访问的站点地址，包含 `https://` 和域名。 |

如果 TLS 由反向代理处理，代理需传递公开的 `Host`，并用实际连接信息覆盖 `X-Forwarded-Host`、`X-Forwarded-Proto`、`X-Forwarded-Port` 和 `X-Forwarded-For`。在目标域名的 `/system/setup` 完成首次设置，再从管理台安装并激活主题。重启服务后复查首页、预先发布的文章和主题设置，再核对旧链接、静态资源与缓存、地区代理及真实同步源。每个环境的验收结果见 `tests/ALIGNMENT.md`。

## 配置前台栏目

| 页面 | 管理方式 |
| --- | --- |
| 滚动首页与访客控制台 | 在主题设置中排列首页区段，选择图片和视频，编辑展厅入口。入口也会出现在访客控制台。可为更新日志和抽取机分别选择分类。 |
| 日常博客 | 新建独立页面，别名可用 `blog`，选择「日常博客」模板。往期内容可进入归档。在 Halo「文章」中发布或撤下文章后，内置搜索随公开索引更新。访客可按标题或正文搜索，使用方向键和回车打开文章。 |
| 成长记录与项目 | 为文章建立分类，在分类设置中分别选用「成长时间轴」或「项目星空」模板，再在主题设置中绑定分类。项目正文的标题会生成阅读器目录，代码块可复制。在文章编辑器的「设置 → 元数据」填写项目原作者、主页、源仓库、文档、演示和许可。 |
| 创造纪事双语阅读 | 在「创世内容 → 展厅与信封」绑定更新日志分类。单独发布译文后，在原文「设置 → 元数据 → 创造纪事 · 英文译文」中选择它。可将译文放在时间轴分类之外。英文模式展示公开译文的标题、摘要与正文，缺少译文时沿用原文。 |
| 成长时间轴卡片 | 在纪事文章的「设置 → 元数据」选择设计手记、功能生长或幕后工程，可填写独立短标题和导语。留空时使用文章标题与摘要。选择一张留影，填写图注和替代文字，竖版还可填写引文和落款。英文短标题、导语和图注在对应译文中填写。阅读时长按公开原文每 300 字估算。 |
| 关于我、浮光集 | 在独立页面选择「浮光集」或「关于我与项目」模板。在个人栏目设置中绑定相册、碎语和项目分类。 |
| 友链与留言 | 建立一个友链菜单，在主题设置中选中它，独立页面选择「友链与留言」。友链申请板使用 Halo 评论存储和审核，支持公开昵称、私密邮箱、表情和楼中楼回复。 |
| 视频与追番 | 在「创世内容 → 个人栏目设置」维护 B 站空间、投稿和追番。可填写同站投稿同步接口。在所属分类中发布的文章也可单独展示，独立页面使用「哔哩与追番」模板。 |

栏目发布后，在 Halo 主菜单添加相应的独立页面或分类。展厅支持站内路径和 HTTPS 地址，默认提供奇想馆、日常博客和创造纪事三个入口。发布前用自己的域名、附件和内容验证链接。迁移服务器时一并迁移数据库和 Halo 工作目录。

「创世内容」内可直接打开文章草稿箱。栏目绑定分类后，有文章管理权限的账号可从对应栏目新建草稿，新编辑器会预选该分类。相册、碎语和通用新建文章分别恢复各自的本地草稿。栏目预选需要使用本仓库构建的 Halo JAR。

首页导航默认提供关于我、浮光集、视频与友链四个内置栏目，可以在「个人栏目内容」改为已发布页面的地址。首页展厅和访客控制台共用入口配置。内置栏目从已绑定的 Halo 分类和菜单读取内容。在「创世内容 → 个人栏目设置 → 友链留言内容来源」选择已发布、允许评论的独立页面，内置友链栏目即使用该页的申请板。使用「友链与留言」模板的独立页面自动使用自己的申请板。在「设置 → 评论」控制访客提交和审核，在「评论」审核申请及回复。

博客导航的「Link」读取同一份友链卡片或菜单，并显示绑定页面的留言。「Moments」从碎语分类读取已发布文章，按发布日期倒序每页展示八篇。

在「主题设置 → 博客阅读」填写作者署名和博客开站日期，可更新博客侧栏署名、运行时间和页脚年份。未填开站日期时，页脚显示当年。

在「主题设置 → 博客阅读」可填写通用许可。在文章编辑器的「设置」里可隐藏版权区块，或填写单篇署名、作者链接、来源链接和版权声明。分享按钮使用当前文章的公开永久链接，预览元数据包含标题、摘要和封面。

博客导航的「追番」读取「我的追番」，按想看、在看和已看分栏，每页十条。原有条目没有状态时归入在看。简介、地区、播放量、关注数、硬币、弹幕和评分可在同一处填写，主站仍可展示原有的追番进度。

博客导航的「相册」使用相册分类的名称、描述和封面作为分组信息。每篇已发布的分类文章生成一本相册，使用文章封面或首张照片。相册页按正文中的图片顺序排列，点击照片可放大查看。

博客使用 Waline 的评论界面和 Halo 的账户、评论存储及审核。文章与相册详情使用各自文章的评论。在「创世内容 → 个人栏目设置」可为追番、相册入口、相册分组绑定独立页面。访客提交权限在 Halo「设置 → 评论」管理。评论支持粘贴公开的 Markdown 图片链接，有附件上传权限的账号也可从编辑器直接上传图片。评论管理员可以在前台处理当前文章的已公开、待审核和已隐藏留言，也可以在 Halo 管理台「评论」集中审核。

「说说」每张卡片使用对应文章的评论。可在文章编辑器的「设置」中启停该条评论，在 Halo 管理台「评论」审核。访客从卡片点开评论，可以切换到另一条说说。需要登录时，登录完成后会返回原分页并打开对应的评论串。

博客图片在进入视口时开始加载。关闭 JavaScript 时，正文和封面的原图由页面直接提供。0.51.0 的服务端图片处理由本仓库构建的 Halo 提供，部署时请同时更新 Halo JAR 和主题安装包。

桌面封面选择器使用四片扇叶，小屏使用四张可点选的画卡。首页支持手动播放背景音、翻阅展厅、打开来信和查看本次抽取记录。右下角「问问博客」提供文章关键词查找和封面画集两个模式。查找范围为最近 24 篇公开文章。顶栏每 30 秒测量一次同站请求的往返时间。默认请求主题自带的 network.json，显示「本地」或「访客」。上线时若已有地区服务，可在「沉浸式首页 → 访客网络信息接口」填写同源路径。接口以 JSON 返回地区 regionLabel 和可选的已脱敏地址 ipMasked。请求失败时保留上次的地区，延迟显示 --ms。

博客归档按文章发布时间分年展示，侧栏可以直接进入最近八个有文章的月份。分类页沿用 Halo 管理台中的父子关系。文章的标签决定标签云字号和阅读页中的相关推荐。共同标签越多的文章排在越前，最多展示六篇。文章置顶会在博客首页显示图钉。

博客文章的可见日期和归档月份按北京时间计算，页面的机器可读时间使用 UTC。部署时使用本仓库构建的 Halo JAR，以便归档按发布时间筛选跨年和跨月文章。

博客首页和索引页的「网站信息」显示公开文章数、运行时间、本站总字数、独立访客数、Halo 累计浏览量和最近一次公开文章更新。最新文章卡按发布时间排序。在「主题 → 博客阅读」可指定开站日期，留空时使用最早的公开文章。本站总字数由本仓库构建的 Halo 按公开发布的正文计算。可在同处填写公开的同站统计接口，返回 `{"wordCount": 78912, "uniqueVisitors": 42}`。可单独提供独立访客数，或同时覆盖总字数。独立访客数缺省或异常时显示「—」。

## 首页动效与构建

创世主题的换景、访客控制台和滚动区段适配自提供的 `taozhiyy-master/main/src/components`。设计与交互来源见[参考站](https://taozhiyy.top/)和其说明列出的[原始首页项目](https://github.com/adrianhajdin/award-winning-website)。五段默认展厅短片来自参考站公开提供的 `main/videos/feature-1.mp4` 至 `feature-5.mp4`，已随包保存。自定义展厅卡片使用管理台选择的图片和视频。发布方可根据自己的素材授权替换默认短片。签名字形来自参考源码内的 Pacifico Regular。站名、导航、文章与分类从 Halo 获取。抽取机默认展示首页教程、Butterfly 文档和壁纸。在「创世内容 → 首页抽取机」可替换前两档奖品、启用随机文章，并分别设置壁纸原图和预览图。普通壁纸号码 666–998 优先请求配置的接口，失败时使用本地壁纸池或首页封面。999 只检查接口，会附加查询参数 source=api。接口以 JSON 返回 item.url 和可选的 item.previewUrl，跨域接口需允许站点读取。点击奖品图片可打开原图并通过浏览器保存。

在主题目录运行 `npm --prefix frontend ci` 和 `npm --prefix frontend run build` 可以重建随安装包分发的 JS 与 CSS。部署服务器直接安装主题 ZIP。运行时使用包内的 React 和 GSAP。奇想馆单独加载 Three.js，可在展馆与目录之间切换。到「主题设置 → 个人栏目内容」选择项目、相册、碎语和视频分类，选择友链菜单，编辑简介和座右铭，按 BV 号录入可弹窗播放的投稿及追番进度。博客采用 Butterfly 排版和 Halo 的文章、标签与分类。素材说明和许可证位于安装包的 templates/assets/licenses。

## 浮光集的相册和碎语

在「创世内容 → 个人栏目设置」选择相册分类。该分类中的公开文章会出现在相册架上。用文章编辑器插入或移动图片即可调整相册顺序。卡片标出正文照片总数，优先展示文章封面，缺省时使用首张正文照片。其他分类的文章也可单独选择「摄影相册」模板。

在碎语分类发布文章后，访客会看到发布日期、正文各段和配图。首个标签用于标记类型，未加标签时显示文章标题。图片优先取文章封面，再取正文首图。

需要沿用参考站的旧地址时，新建别名为 `gallery` 和 `moments` 的独立页面，选用「浮光集旧入口」并发布，两处均会跳转到浮光集。

## 旧链接迁移

可用参考博客锁定的 Hexo 依赖在本机导出迁移包。在仓库根目录执行以下命令，末尾可按需附上指定的文章文件名。

```powershell
node themes/lightblog-creation/tools/export-hexo-posts.mjs --bundle 'D:/Desktop/taozhiyy-master/blog' 'https://bistutzyy.github.io/' > hexo-migration.json
```

迁移包中的 `categories` 和 `tags` 是 Halo 分类及标签记录，`posts[].draft` 是文章草稿请求。导入已有站点时，先按别名核对分类、标签和文章是否已存在，有同一分类或标签时将草稿中的对应标识映射到现有记录。使用现有 Halo 接口创建待导入的分类、标签和草稿，再从文章列表核对并发布。导出命令只生成本地文件。

发布文章后，将 `legacyPaths` 中的地址逐行粘贴到旧链接迁移表单。迁移包内文章互链会使用这些站内地址。导出草稿沿用参考站的文章别名和日期，旧入口会打开 Halo 按当前永久链接设置生成的阅读地址。

在「创世内容 → 旧链接迁移」点击「发布旧入口」可批量补齐旧版首页栏目、相册、博客列表和创造纪事的固定路径。此操作需要独立页面管理权限，每次只提交尚未占用的地址。前台核验可打开 `/gallery`、`/projects` 和 `/build/articles`。

需要沿用站长工作台书签时，可在「旧链接路径」单独提交 `/app`。这个地址会打开本站的「创世内容」，登录和操作权限由 Halo 原生管理台校验。

要启用可安装的站长应用，在主题设置的「站长应用」填写自己的独立 HTTPS 主机名，然后在该域名的现有反向代理配置中提供以下路径。示例用 `halo_backend` 指代已配置的 Halo 上游，其他请求仍按该域名现有的 Halo 反代转发。

```nginx
if ($request_uri = "/") { return 302 /app; }

location = /manifest.webmanifest {
    proxy_pass http://halo_backend/themes/theme-lightblog-creation/assets/owner-app/manifest.webmanifest;
    proxy_hide_header Content-Type;
    add_header Content-Type application/manifest+json;
}

location ~ ^/(sw\.js|owner-app\.css|pwa-icon-(192|512)\.png)$ {
    rewrite ^ /themes/theme-lightblog-creation/assets/owner-app$uri break;
    proxy_pass http://halo_backend;
}
```

用浏览器打开该域名的 `/app`，即可通过浏览器菜单安装。应用从 `/app` 启动，点击「打开创世内容管理台」走 Halo 登录。首次联网打开后，离线启动会显示重连入口。清单提供留言板和投稿入口，沿用「旧链接迁移」发布的 `/guestbook` 和 `/bili`。

旧文章、相册详情和索引地址也可以批量发布。在「旧链接路径」每行粘贴一条以 `/` 开头的路径，例如 `/blog/2025/08/28/文章别名/`、`/gallery/tide-portrait/` 或 `/blog/categories/相册/`。普通和百分号编码的中文地址会合并，查询参数与锚点会从待发布的别名中去除，访客访问时携带的参数和锚点会随跳转保留。页面会指出无法识别的行，已占用的路径会保留。

也可在 Halo 新建独立页面，在「设置」的别名填入旧路径，选择「旧链接跳转」模板并公开发布。Halo 会归一化来访地址，因此别名 `build` 同时接收 `/build` 和 `/build/`。

| 旧入口 | 解析方式 |
| --- | --- |
| `about`、`bili`、`friends`、`guestbook`、`glimmer`、`gallery`、`moments`、`projects/`、`blog` | 打开对应的 Halo 内置栏目。 |
| `link`、`shuoshuo` | 分别打开日常博客的友链页和说说页。 |
| `bangumis`、`bangumis/index.html` | 打开博客追番列表。 |
| `blog/page/<页码>`、`blog/archives`、`blog/tags`、`blog/categories` | 进入日常博客分页或 Halo 的对应索引。归档保留年份、月份和页码，标签与分类保留别名和页码。 |
| `blog/YYYY/MM/DD/<文章别名>`、`YYYY/MM/DD/<文章别名>` | 用公开文章的发布日期与别名匹配新版阅读页。支持末尾的斜杠和单独发布的 `index.html` 别名。 |
| `blog/gallery`、`gallery/anime`、`blog/gallery/anime` | 打开博客相册入口或分组。 |
| `gallery/anime/<文章别名>`、`blog/gallery/anime/<文章别名>` | 在相册分类查找已发布文章并打开博客照片页。 |
| `build/`、`build/archives`、`build/articles` | 分别打开时光轴、归档和文章目录。 |
| `build/post/<别名>` | 通过文章别名找到公开纪事，打开阅读页。 |
| `gallery/<别名>`、`about/projects/<别名>` | 从相册或项目绑定分类查找公开文章。缺少匹配时回到所属栏目。 |
| `about/projects/opencheck`、`showcase/opencheck.html` | 打开 OpenCheck 作品页，遵循主题的展示开关。 |

文章详情旧链接的最后一段应与导入后 Halo 文章的别名一致。日期旧链接还要求 Halo 归档中的发布日期与原路径相同。建立中文别名时填写中文原文。跳转保留预览主题、来源参数和页面锚点。网络异常时，旧地址提供所属栏目入口，可刷新重试。

## B 站投稿与追番同步

在「创世内容 → 个人栏目设置 → B 站投稿同步接口」填写同站公开 JSON 地址，例如 `/api/v1/bili/videos`。可在服务器反向代理该路径到自己的同步服务。填写个人空间地址后，主题会核对接口返回的 UID。同步成功后使用服务返回的投稿；同步失败但还有上次快照时，继续显示快照和失败提示。接口离线、首次同步未完成或数据校验失败时，显示管理台收录的投稿。

「追番同步接口」可填写同站路径 `/api/v1/bangumi/list`。个人栏目在打开页面和手机端点击「收起并刷新」时读取。接口离线、返回空列表或数据校验失败时，展示「我的追番」里已收录的条目。接口可返回数组或 `{ "items": [...] }`，每条包含 `id`、`title`，并可提供 `watched`、`total`、`latestEpisode`、`linkUrl` 和 `coverUrl`。若接口返回 `/api/v1/acg/image/` 下的海报地址，反代同时应提供这个图片路径。

接口应返回 `owner`（`uid`、`name`）、`ready`、`syncedAt` 和 `items`。`ready` 为真时需提供有效同步时间。每条投稿需有唯一 `bvid`、`title` 和 `publishedAt`，可选 `description`、`duration` 与 `cover`。封面支持 B 站图片域名或同站 `/api/v1/acg/image/` 缓存路径。可选 `sync` 用 `state`、`reason` 和 `attemptedAt` 报告同步状态。

## 留言身份与地区

0.20.0 的留言卡读取配套 Halo 后端公开的 `siteOwner` 和 `ipRegion`。新留言与回复在提交时记录身份。超级管理员以账户身份发布时显示「站长」，普通账户和使用邮箱昵称的访客各自使用对应样式。历史留言缺少提交时的身份或地区记录时，沿用已有账户类型并显示「未知地区」。

服务器使用反向代理提供地区时，在 Halo 的应用配置中把 `halo.comment-region-proxies` 设为代理与 Halo 建立连接时使用的 IP 地址列表。代理须覆盖或移除来访请求中的 `X-Halo-Comment-Region`，填写由代理确定的省市名称，中文可使用 UTF-8 百分号编码。未配置可信代理时，直连内网显示「本地」，其他来源、缺失或无效地区显示「未知地区」。留言时间统一按 UTC+8 显示。站长在 Halo「评论」管理留言和回复。

## 关于我与作品管理

在「创世内容 → 个人栏目设置」可维护「关于我」的多行简介、座右铭、技术说明和 OpenCheck 展示开关。技术说明按行编排，每个工具可选配图标。选择「项目分类」后，已发布的分类文章会出现在作品展示集。独立页面选用「关于我与项目」模板时，作品详情的返回链接会指向该独立页面。

服务器状态面板可以接入本站公开的 JSON 接口，每 10 秒刷新一次。接口可提供 `status`、`cpuPercent`、`cpuCores`、`memory.usedMB`、`memory.totalMB`、`memory.usedRatio`（0 到 1）、`uptime`、`uptimeSecs`、`os`、`arch`，以及 Java 的 `runtime` 和 `threads` 或 Go 的 `goVersion` 和 `goroutines`。管理员可以将服务部署在同域路径下，并在「关于我 · 公开服务器状态接口」中填写该路径。留空时面板显示配置提示。

### 在部署主机上采集 Halo 指标

安装包之外的辅助工具 `tools/ServerStatusSnapshot.java` 可用 Java 21 运行。给它传入 **Halo JVM 的 PID** 和一个已存在的输出目录中的 JSON 文件路径。使用启动 Halo 的同一套 Java，在能看到该进程的主机或容器环境中执行。

```sh
java themes/lightblog-creation/tools/ServerStatusSnapshot.java "$HALO_PID" "$STATUS_DIR/server-status.json" --watch
```

工具每五秒写出一份快照，并用同目录原子替换，避免并行读取到半份 JSON。Halo 进程退出后，写出 `offline` 并退出。省略 `--watch` 时只采一次。CPU 和内存反映采集进程所在的运行环境，运行时长来自指定的 Halo 进程，Linux 可补充该进程的线程数。输出只包含前台所用的指标。

将该文件通过现有反向代理以同站静态 JSON 提供，例如 `/server-status.json`。只映射输出文件，并为响应设置 `Cache-Control: no-store`。再在「创世内容 → 个人栏目设置 → 关于我 · 公开服务器状态接口」中填写该地址。部署流程重启 Halo 时应使用新的 PID 启动采集器。

## 测试

```powershell
node --test tests/*.test.mjs
```

## 首页与栏目封面

首页与扇面使用参考站的四张 WebP 原图，打包在 `templates/assets/immersive/hero-1.webp` 至 `hero-4.webp`。管理台「沉浸式首页」可以逐张替换。栏目备用插画使用另一组素材。海岸夜风、山城灯会、晴窗画室和星夜琴声分别对应 `tide-portrait`、`festival`、`atelier` 和 `comet`。构图以人物近景为中心，在左上保留深色空间容纳标题。可在「沉浸式首页 → 背景音乐」替换默认音轨；同一标签页在首页和个人栏目间切换时会续播。

文章卡片的四幅风景插画使用内置 ImageGen 生成。大图和缩略图位于 `templates/assets/covers/`。

共用提示词

> Original full-bleed web hero background, wide landscape 16:9, beautiful painterly animated-film environment with subtle analog grain and atmospheric depth, crisp where it matters, no lettering, no logo, no borders, no UI. Keep the left third quieter and darker for website type. Main spectacle near the center-right, survives a portrait crop centered around 65%. No existing characters or recognizable IP.

- `01` Midnight above a coastal observatory. A lone cloaked young traveler stands small on a rocky promontory overlooking a vast teal bay under a radiant white crescent moon. Turquoise surf, dark indigo lush ridges, delicate stars and subdued cyan glow, wind-swept grass in the foreground. Dramatic but serene, refined inks and softly stippled light.
- `02` Late autumn in a mountaintop city of tiered terracotta roofs and narrow bridges. One tiny traveler pauses at a stone balcony overlooking amber lanterns and glowing clouds. Deep muted plum shadows, burnished orange horizon, old stone and saffron trees. Golden-hour graphic composition, evocative animated-film landscape.
- `03` A luminous jade greenhouse garden after rain, a winding stone path, layers of feathery ferns, ancient glass arches and a tiny traveler far away where a ray of light pierces the fog. Misty malachite, deep pine shadows and pale green morning light. Painterly, intimate yet monumental environmental art.
- `04` A violet blue highland under a clear meteor sky. A tiny traveler sits beside a warm camp light near a glacial tarn, with a far peach dawn on the right and a lilac Milky Way above. Deep ultramarine and indigo in the foreground, restrained violet glow and stars. Cinematic animated-film landscape.

在「主题设置 → 个人栏目内容」可维护 B 站空间名称、空间地址与番剧的最新播出集数。独立页面可选用「留言小纸条」模板，默认栏目入口使用同组设置中的「留言小纸条内容来源」。普通留言区目前暂停提交。拥有 Halo 评论管理权限的账号可以在小纸条页面查看待审核和隐藏留言、脱敏 IP 和八位 UA 摘要，并直接隐藏或删除留言与回复。UA 摘要由浏览器在 HTTPS 或本机环境计算。跨页面集中审核可在 Halo 的「评论」中操作。

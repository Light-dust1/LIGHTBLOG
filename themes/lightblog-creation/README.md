# LIGHTBLOG 创世

这是一个可独立安装的 Halo 主题，包含沉浸式首页、访客控制台、博客与个人栏目，以及管理台的「创世内容」入口。

## 安装与预览

在本目录运行以下 PowerShell 命令。生成的 ZIP 可以从 Halo 管理台的「主题 → 切换主题 → 本地上传」安装。

```powershell
$zip = Join-Path $env:TEMP 'theme-lightblog-creation.zip'
Compress-Archive -Path theme.yaml, settings.yaml, templates, ui-plugin -DestinationPath $zip -Force
```

从主题列表中预览「LIGHTBLOG 创世」，或将其设为当前主题。主题设置中的「沉浸式首页」允许编辑简介、四张封面及其名称。第一张是新访客的默认封面，已选封面会保存在访客的浏览器中。

已有安装可从「主题管理 → 上传安装 / 升级」上传新版。启用主题后刷新管理台，进入「内容 → 创世内容」。主题表单使用 Halo 原生设置，文章与相册内容保存在 Halo 内容库中。

## 配置前台栏目

| 页面 | 管理方式 |
| --- | --- |
| 滚动首页与访客控制台 | 在主题设置中排列首页区段，选择图片和视频，编辑展厅入口。入口也会出现在访客控制台。可为更新日志和抽取机分别选择分类。 |
| 日常博客 | 新建独立页面，别名可用 `blog`，选择「日常博客」模板。该页展示最近 12 篇文章，往期内容可进入归档。已安装搜索组件时显示搜索按钮。 |
| 成长记录与项目 | 为文章建立分类，在分类设置中分别选用「成长时间轴」或「项目星空」模板，再在主题设置中绑定分类。文章置顶和发布沿用 Halo。 |
| 关于我、浮光集 | 在独立页面选择同名模板或「关于我与项目」。页面正文可编辑个人介绍。新建相册文章时选择「摄影相册」，正文内上传、排列图片，文章封面作相册封面。相册、项目及碎语通过主题设置中的分类聚合。 |
| 友链与留言 | 建立一个友链菜单，在主题设置中选中它，独立页面选择「友链与留言」。访客留言使用 Halo 的评论组件及后台审核。 |
| 视频与追番 | 在所属分类中发布文章，正文插入视频或播放链接。在独立页面选择「哔哩与追番」。 |

栏目发布后，在 Halo 主菜单添加相应的独立页面或分类。展厅支持站内路径和 HTTPS 地址，默认入口指向本站已有文章和归档。发布前用自己的域名、附件和内容验证链接。迁移服务器时一并迁移数据库和 Halo 工作目录。

## 测试

```powershell
node --test tests/*.test.mjs
```

## 封面生成提示词

四张封面使用内置 ImageGen 生成。大图和缩略图位于 `templates/assets/covers/`。

共用提示词

> Original full-bleed web hero background, wide landscape 16:9, beautiful painterly animated-film environment with subtle analog grain and atmospheric depth, crisp where it matters, no lettering, no logo, no borders, no UI. Keep the left third quieter and darker for website type. Main spectacle near the center-right, survives a portrait crop centered around 65%. No existing characters or recognizable IP.

- `01` Midnight above a coastal observatory. A lone cloaked young traveler stands small on a rocky promontory overlooking a vast teal bay under a radiant white crescent moon. Turquoise surf, dark indigo lush ridges, delicate stars and subdued cyan glow, wind-swept grass in the foreground. Dramatic but serene, refined inks and softly stippled light.
- `02` Late autumn in a mountaintop city of tiered terracotta roofs and narrow bridges. One tiny traveler pauses at a stone balcony overlooking amber lanterns and glowing clouds. Deep muted plum shadows, burnished orange horizon, old stone and saffron trees. Golden-hour graphic composition, evocative animated-film landscape.
- `03` A luminous jade greenhouse garden after rain, a winding stone path, layers of feathery ferns, ancient glass arches and a tiny traveler far away where a ray of light pierces the fog. Misty malachite, deep pine shadows and pale green morning light. Painterly, intimate yet monumental environmental art.
- `04` A violet blue highland under a clear meteor sky. A tiny traveler sits beside a warm camp light near a glacial tarn, with a far peach dawn on the right and a lilac Milky Way above. Deep ultramarine and indigo in the foreground, restrained violet glow and stars. Cinematic animated-film landscape.

# 全站对齐验收记录

前台参照提供的 taozhiyy 源码和运行站点，业务内容由当前 Halo 维护。AI 助手、AI 广场及 AI 流量模块不参加验收。管理台需要覆盖前台所需内容和配置，使用 Halo 的界面。当前版本处于逐项复核阶段。

| 范围 | 参考源码入口 | 尚需覆盖或补验的行为 |
| --- | --- | --- |
| 首页首屏与换景 | main/src/components/Hero、HeroWordmark、cover-picker | 已核对四张原图、四个视口布局、键盘、取消和重试。桌面核对扇叶高亮、穗摆、投影九个时刻、花瓣及选中后换景；手机已验证触屏换景。两端核对封面滚动裁切与反向滚动，同字签名逐笔采样。 |
| 首页滚动与展厅 | About、Features、Story | 已测默认五页档案翻页、循环和跳转，桌面与手机的明信片固定、铺满、释放、反向滚动、卡片布局、视频进入与离开及信封显现，桌面已测倾斜与复位。已用触摸滑动触发信封，验证滚回页首后保持展开、轻触跳转。已在独立 Halo 保存并调换两张自定义展厅卡，核对首页、影像档案、访客控制台的顺序和编号，以及信封的自定义目的页。 |
| 抽取机 | Contact、contactLotteryState、wallpaperGiftLoader | 已在 1440 和 390 宽度对照前两抽、转动中重复点击、号码边界、说明书、历史八条与重放、竖图适配和控件样式。已打开原图并核对解码尺寸。壁纸接口超时、异常和 999 专用分支已测。在独立 Halo 安装包上验证创世内容入口、奖品设置保存、刷新和前台抽取。 |
| 全局导航及访客控制台 | layouts/SiteLayout、Navbar、VisitorNetworkBadge、site-console、Footer | 已在 1440 和 390 宽度对照顶栏滚动隐藏与返回、移动菜单和遮罩、桌面弹窗焦点、换肤与轮换、分享、音乐开关、打开扇面和抽取机。四个个人栏目已测滚动配色、页脚高度和跨栏目续播。已用可控响应对照每 30 秒的网络刷新、脱敏地址和断线显示。已验证自定义社交链接保存并显示于页脚。上线后的真实地区服务仍需复验。 |
| 关于与作品详情 | pages/AboutSitePage、AboutProjectPage、public/about-preview.html、public/showcase | 已对照四个宽度的个人卡布局、作品卡悬停及键盘进入、三行跑马灯、服务器状态刷新与失败恢复。OpenCheck 详情首屏在 390、599、600、1440 像素宽度下截图逐像素相同。已实测作品发布与撤下、独立页正文、详情返回、无效地址以及管理台开关。预览站尚未接入真实服务器指标。 |
| 浮光集与相册 | pages/GlimmerPage、GalleryAlbumPage、data/galleryAlbums、data/moments | 已在 390、800、1440 像素宽度对照首屏标题、前两张相册卡的位置和尺寸、指针移入、键盘进入、相册封面、照片栏数和返回。用 Halo 已发布正文验证四张照片的数量和顺序、三行碎语及配图，验证失效相册回到展架。在独立实例发布旧入口页面后，已验证 /gallery、/moments 跳转。当前预览展示内置相册，碎语由绑定分类供稿。 |
| 投稿与追番 | BiliHubPage、MyBiliVideos、AcgNavigation、acg-api/owner_videos* | 已对照两个宽度的卡片和海报尺寸、手机展开收起与刷新。七条测试投稿已验证分页和播放器焦点恢复。已在隔离 Halo 管理台保存投稿和追番记录，匿名访客端显示两项内容。真实 B 站投稿更新仍需验证。 |
| 友链与留言 | FriendsPage、FriendsApplicationBoard、GuestbookPage、EmojiPicker | 普通留言区已对照匿名表单、维护提示和表情。已用测试数据检查分页和失败重试。友链申请板在 390、800、1440 宽度对照表单、表情选择器、七条留言分批显示、楼中楼折叠和登录提示。独立 Halo 实测匿名申请、审核前后可见性、邮箱脱敏、登录者两级回复和管理台绑定。Halo 公共评论仅提供作者类型，独立的站长徽标和留言所在地仍待对齐。 |
| 登录与站长入口 | pages/LoginPage、pwa/appAccessGate、AppConsolePage | 公共登录呈现、返回来源，站长操作对应 Halo 管理功能 |
| 奇想馆 | previews/project-gallery/src 的 main、scene、space-navigation、catalog、detail 及阅读器样式 | 介绍页在 390、800、1440 宽度逐项对照章节、几何尺寸、两种主题、目录点击、手机选择器、滚动高亮及两种返回行为。减少动态时三个宽度的最终截图逐像素相同。正常动效下，390 和 800 宽度的截图仅在封面图像范围内有采样差异，1440 宽度截图相同。封面与缩略图字节已核对，字体随包发布。独立 Halo 实测编辑器项目元数据、分类绑定、13 件作品的星空键盘浏览、启停环看、目录翻页与检索、正文标题和列表、许可与演示链接、复制原始代码、正文加载失败后重试。作品由绑定分类供稿。 |
| 创造纪事 | build/src/App、Layout、HomePage、ArchivesPage、ArticlesPage、PostPage | 时间轴、检索、排序、目录、按年归档、双语、文章详情及代码复制 |
| 日常博客首页与阅读 | blog/_config.butterfly.yml、themes/butterfly/layout/index、post、includes | 阅读页已在 1440 与 390 宽度对照目录点击、高亮、阅读进度、简繁切换、深色模式保留和回顶。已验证桌面阅读模式与栏宽、手机侧栏菜单、代码折叠和图片缩放。用七篇跨年文章验证上一篇通向更新文章、下一篇通向更早文章，共同标签数量决定推荐优先级，最多六条。推荐卡在 390、720、1440 宽度对照尺寸和桌面悬停摘要。验证管理端置顶后博客首页显示图钉，无封面时正文卡使用整栏。博客搜索仍待对齐。 |
| 博客索引 | themes/butterfly/layout/archive、category、tag、page | 归档每年一个标题；实测按年、月筛选的计数和分页，侧栏月份可跳转。已在 390、800、1440 宽度对照归档、分类树、标签云、分类和标签详情的布局及手机导航。使用 Halo 发布数据核验子分类计数、稀有和常用标签字号、空分类、首页与索引的跨页跳转。 |
| 博客搜索 | themes/butterfly/layout/includes/third-party/search/docsearch.pug、header/nav.pug | 参考站线上旧参数 indexName 与 DocSearch 5.2.0 不兼容。compare_blog_search.py 在测试浏览器内修正为 indices，用相同数据对照 390、800、1440 宽度的入口、弹窗、匹配行、高亮、无结果和清除。独立 Halo 验证标题和正文搜索、回车进入文章、历史记录和撤下后不可检索。本地模拟断线和恢复。 |
| 管理台 | Halo 创世内容、主题设置、文章、独立页面、分类、菜单、评论 | 设置保存与刷新、附件替换、排序、分类绑定、发布与撤下、权限、升级保留已有数据 |
| 服务器安装 | theme.yaml、settings.yaml、templates、ui-plugin | 本地安装包回放，再验证服务器环境的路径、资源、缓存和升级 |

运行 inventory_reference.py 可生成源文件标识和行数。运行 audit_public_pages.py 可采集桌面和手机下各入口的 HTTP 状态、浏览器异常和关键节点。缺少映射的入口标记为 unmapped。节点存在、HTTP 200 和数据条数均不足以证明交互一致。compare_home.py 检查四个视口和封面加载重试。compare_home_motion.py 校验扇面动画和签名采样，指定 --output 时会把同一画面的桌面截图逐像素比对。compare_home_stages.py 检查明信片、卡片和信封。

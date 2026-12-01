# LIGHTBLOG 创世

这是一个可独立安装的 Halo 主题，包含沉浸式首页、封面选择器，以及现有文章和独立页面的阅读模板。

## 安装与预览

在本目录运行以下 PowerShell 命令。生成的 ZIP 可以从 Halo 管理台的「主题 → 切换主题 → 本地上传」安装。

```powershell
$zip = Join-Path $env:TEMP 'theme-lightblog-creation.zip'
Compress-Archive -Path theme.yaml, settings.yaml, templates -DestinationPath $zip -Force
```

从主题列表中预览「LIGHTBLOG 创世」，或将其设为当前主题。主题设置中的「沉浸式首页」允许编辑简介、四张封面及其名称。第一张是新访客的默认封面，已选封面会保存在访客的浏览器中。

## 测试

```powershell
node --test tests/cover-picker.test.mjs
```

## 封面生成提示词

四张封面使用内置 ImageGen 生成。大图和缩略图位于 `templates/assets/covers/`。

共用提示词

> Original full-bleed web hero background, wide landscape 16:9, beautiful painterly animated-film environment with subtle analog grain and atmospheric depth, crisp where it matters, no lettering, no logo, no borders, no UI. Keep the left third quieter and darker for website type. Main spectacle near the center-right, survives a portrait crop centered around 65%. No existing characters or recognizable IP.

- `01` Midnight above a coastal observatory. A lone cloaked young traveler stands small on a rocky promontory overlooking a vast teal bay under a radiant white crescent moon. Turquoise surf, dark indigo lush ridges, delicate stars and subdued cyan glow, wind-swept grass in the foreground. Dramatic but serene, refined inks and softly stippled light.
- `02` Late autumn in a mountaintop city of tiered terracotta roofs and narrow bridges. One tiny traveler pauses at a stone balcony overlooking amber lanterns and glowing clouds. Deep muted plum shadows, burnished orange horizon, old stone and saffron trees. Golden-hour graphic composition, evocative animated-film landscape.
- `03` A luminous jade greenhouse garden after rain, a winding stone path, layers of feathery ferns, ancient glass arches and a tiny traveler far away where a ray of light pierces the fog. Misty malachite, deep pine shadows and pale green morning light. Painterly, intimate yet monumental environmental art.
- `04` A violet blue highland under a clear meteor sky. A tiny traveler sits beside a warm camp light near a glacial tarn, with a far peach dawn on the right and a lilac Milky Way above. Deep ultramarine and indigo in the foreground, restrained violet glow and stars. Cinematic animated-film landscape.

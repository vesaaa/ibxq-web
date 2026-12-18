# ibxq-web

IBXQ 工作室官网：<https://ibxq.com>

纯静态站点，没有构建步骤，直接部署在 Cloudflare Pages。

首页是一栋傍晚七点的房子：一家五口各在一个房间里，每人在用一款我们的软件。访客在屋外拖动环绕、缩放，点亮着的窗户进入房间；房间里是固定机位，只能小范围环视，旁边的面板介绍这款产品。

## 目录

| 文件 | 说明 |
|---|---|
| `index.html` | 页面本身：样式、界面、全部文字（「关于」里的产品介绍、理念、联系方式） |
| `house/js/` | 三维场景，原生 ES 模块，入口是 `main.js` |
| `house/assets/` | 场景用的图：产品图标、屏幕上的真实产品截图和录屏、`tex/` 里的材质照片 |
| `house/poster.jpg` | 房子的静态图：加载时垫在下面，图文版里当主图 |
| `vendor/three.module.min.js` | three.js 0.160.1，放在本地，不依赖外部 CDN |
| `fonts/` | 只包含站点用到的字的字体子集，由脚本生成 |
| `og.jpg` | 分享链接时显示的预览图（1200×630），是首页的截图 |
| `favicon.*`、`apple-touch-icon.png`、`brand/` | 网站图标和标志，由 `scripts/build-brand.py` 生成。**仍是旧版的标志**，首页改版时没有动 |
| `_headers` | Cloudflare Pages 的缓存和安全响应头 |
| `scripts/build-fonts.py` | 重新生成字体子集 |

`house/js/` 里各文件：

| 文件 | 内容 |
|---|---|
| `main.js` | 启动、画质档位、屋外环绕、进出房间、界面 |
| `house.js` | 房子外壳：墙、屋顶、门窗、阳台、露台 |
| `rooms.js` | 五个房间的家具、机位和人物动作 |
| `people.js` | 人物（分段刚体，没有骨骼蒙皮） |
| `screens.js` | 各个屏幕上的内容 |
| `yard.js` | 院子、植物、天空、路灯；天气和小动物（默认关闭） |
| `lighting.js` | 灯光和阴影 |
| `products.js` | 从 `index.html` 读出产品文案 |
| `util.js` | 贴图、几何合并等工具 |

## 页面怎么降级

`index.html` 本身是一个普通的图文页（`<html class="static">`）：一张房子的图，加上全部文字。

- 脚本能运行时，这个类名立刻被去掉，三维场景接管，文字收进右上角的「关于」。
- 浏览器没有 WebGL、不支持 ES 模块，或者场景启动出错时，类名会加回去，访客看到图文页。
- 关掉脚本的浏览器和搜索引擎看到的也是图文页。

## 部署到 Cloudflare Pages

1. Cloudflare 后台 → Workers & Pages → 创建 → Pages → 连接到 Git，选择本仓库
2. 框架预设选「无」，构建命令留空，构建输出目录填 `/`
3. 部署完成后，在项目的「自定义域」里添加 `ibxq.com` 和 `www.ibxq.com`

之后每次推送到 `main` 分支都会自动发布。

## 本机预览

页面里的地址都从根目录写起，所以要在仓库根目录起服务：

```bash
python3 -m http.server 8765
```

然后打开 <http://127.0.0.1:8765/>。

地址后面可以加这些开关：

| 参数 | 作用 |
|---|---|
| `?debug` | 左下角显示画质档位、帧时间、draw call 数和三角面数 |
| `?q=low` / `mid` / `high` | 强制画质档位（默认按设备自动选） |
| `?room=vstv` | 打开后直接进某个房间：vstv / vitatome / vsterm / cloudroam / homealtar |
| `?view=40,12,28` | 屋外的起始机位：水平角、俯角（度）、距离 |
| `?labels=1` | 屋外在窗边标出人物和产品（默认不标，让访客自己探索） |
| `?ambient=1` | 打开随机天气和小动物（还没打磨，默认关闭）；可再加 `&weather=rain`、`&event=cat` |

## 修改文案

产品文案只写在一处：`index.html` 里「关于」下面的 `<article data-id="…">`。房间里的介绍面板从这里读，不用改两遍。

字体只包含站点上已有的字。改了 `index.html` 或 `house/js/` 里的文字后，重新生成字体，否则新加的字会显示成系统字体：

```bash
python3 scripts/build-fonts.py
```

脚本只用 Python 标准库，需要能访问 Google Fonts。字体文件按一年缓存，所以 `fonts.css` 里每个文件的地址带内容哈希，脚本会自动更新。

## 新增产品

1. 在 `index.html` 的「关于」里加一个 `<article data-id="新 id" data-who="谁" data-doing="在做什么">`。
2. 把图标放到 `house/assets/icon-<id>.png`。
3. 在 `house/js/house.js` 里给它一扇可以点的窗，在 `house/js/rooms.js` 里加房间和机位（`ROOM_CAMS`、`ROOM_SHIFT`）。只做第 1、2 步场景会启动失败并退回图文页。
4. 重新生成字体。

## 体量和验证情况

首次打开约下载 3.8 MB（未压缩计）：材质照片 1.8 MB，three.js 0.66 MB，屏幕截图约 0.6 MB，字体 0.27 MB，脚本 0.25 MB，静态图 0.2 MB。孩子房间里的游戏录屏（0.7 MB）进那个房间时才下载。

绘制量（`?debug` 可以看）：屋外 172–191 个 draw call、5.4–6.4 万个三角面；房间里 73–87 个、3.1–3.6 万面。

**只在无头 Chromium 的软件渲染（SwiftShader）下检查过**：桌面和手机尺寸、五个房间、「关于」、没有 WebGL 和关掉脚本两种图文页，控制台没有报错，没有站外请求。**没有在任何真机上测过**，帧率、发热和老手机上能不能流畅运行都还不知道；软件渲染下的帧时间没有参考价值。

## 来历

概念图、三轮方案和原型阶段的详细记录不在 `main` 上，在分支 `codex/redesign-mockups`（标签 `house-c-proto-2`）的 `concepts/` 和 `prototype/house-c/` 里。

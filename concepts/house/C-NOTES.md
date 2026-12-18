# 方案 C ｜ 七点钟的房子 · Seven O’Clock

蓝调暮色里，三层白墙橡木住宅剖开南立面，五间暖灯房里的一家五口各有自己的晚上。

入口壁灯照亮黄铜 IBXQ，二层木栏杆以连续的 × 呼应 Indie Build × Quality。水平拖拽限左右各 35°，松手回正，禁缩放。悬停亮起暖色窗框和人物、产品标签。点击后镜头用约 1.5 秒推进，产品面板在右侧展开，手机端从底部展开。点「返回」退回全景。

## 房间、点击动作与参考图

内置出图每次最多附 5 张。总览按产品合图，近景均附定稿 `C-overview.jpg` 和本行 `assets/` 原件。各次重出沿用相同参考图。

| 成品 | 位置与动作 | 产品参考文件 |
|---|---|---|
| [overview](C-overview.jpg) | 全景，五间暖灯房 | 下列 17 个文件按产品拼成 5 张原尺寸参考图 |
| [vstv](C-vstv.jpg) | 一层左客厅 · 爷爷，按遥控器换台，横幅转直播，显示频道条和字幕 | icon-vstv.jpg、screen-vstv-guide.jpg、screen-vstv-player.jpg、vstv-tv-banner.jpg |
| [vsterm](C-vsterm.jpg) | 二层左书房 · 爸爸，敲键盘，终端滚动后切到进程面板 | icon-vsterm.jpg、screen-vsterm-processes.jpg、screen-vsterm-terminal.jpg、vsterm-banner-logo.jpg |
| [cloudroam](C-cloudroam.jpg) | 二层右儿童房 · 孩子，随御剑转弯侧倾，三角翼轻晃 | icon-cloudroam.jpg、screen-cloudroam-ipad-1.jpg、screen-cloudroam-ipad-2.jpg |
| [homealtar](C-homealtar.jpg) | 阁楼佛堂 · 奶奶，合掌低头，屏上燃香，烛光摇曳 | icon-homealtar.jpg、screen-homealtar-1.jpg、screen-homealtar-2.jpg |
| [vitatome](C-vitatome.jpg) | 一层右餐厨 · 妈妈，拍化验单，逐项显示指标并绘出趋势线 | icon-vitatome.jpg、screen-vitatome-explain.jpg、screen-vitatome-trend.jpg |

## 重出记录

首版逐字拼接 [MINE.md](C-DESIGN.md) 共同风格与对应英文段落。以下每次在上一版末尾追加一句，均采用末版。

- **overview（2 次）** ① Angle the child and mother so the viewer can see the golden CloudRoam sword flight on the iPad and the green Vitatome trend chart on the phone over their shoulders, and show the orange V and white VsTV wordmark on the TV over an aurora landscape with a slim channel bar. ② Keep the TV channel bar free of garbled lettering by showing only “003” and “14:00–15:00”, with no channel name or station logo.
- **vstv（1 次）** Use a 1536×1024 landscape 3:2 frame from behind his right shoulder with Grandpa on the left and the whole TV visible.
- **vsterm（1 次）** Show Sessions and Files on the left, with only short clean ASCII log lines such as “server ready” in the terminal to prevent garbled text.
- **cloudroam（1 次）** The second-floor bedroom must have a flat horizontal ceiling with no sloping rafters.
- **homealtar（1 次）** Frame the scene in landscape 3:2 at exactly 1536×1024 pixels, keeping the cushion and oil lamp fully visible.
- **vitatome（2 次）** ① Use only “总胆固醇”, the years 2023–2026, the chart values and “近四年逐年上升” on the phone to avoid garbled text. ② Angle the 3:2 shot down toward the dining table so the living room and its TV stay outside the frame.

## 成品自查与贴图

- 六张均为 1536×1024。五人房间、衣着相符，未见明显乱码、爱心、真实台标或卡通化人物。总览枫树仍带红叶，餐桌伸出剖面，台阶缺刻字，风向标多了公鸡、尾羽缺 ×。客厅近景灯架变为三脚，餐桌上纸张位置略变。
- 总览电视右上角 VsTV 缺信号弧，需换 `vstv-tv-banner.jpg`，书房 Dock 太小，需贴 `icon-vsterm.jpg`。近景电视左上横幅和 MacBook 图标可辨，终端按提示用深色，原截图为浅色，进程数字仅示意。
- 其余三屏靠内容识别，未单列应用标志。儿童 iPad 更像图标插画，阁楼平板省略底栏，餐厨手机省略历史列表且解读下有占位线。上线时这三屏在两种景别均宜换用真实游戏画面、供奉页和趋势页。

**three.js 难点**　① 在 Blender 烘焙室内暖光和剖面阴影，保留电视、设备屏幕、烛光的动态发光，控制手机负载。② 五人低面数骨骼动画要让手指、视线与道具对齐，并与屏幕变化同步。

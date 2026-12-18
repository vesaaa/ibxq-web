# 交接：方案 C 原型 → 画质打磨阶段（2026-12-18）

新会话先读这份文件，再读同目录的 `README.md` 和 `concepts/house-v2/DESIGN-C.md`。

## 背景

- **仓库**：vesaaa/ibxq-web，IBXQ 工作室官网 ibxq.com。纯静态站，Cloudflare Pages，没有构建步骤。
- **分支**：所有工作在 `codex/redesign-mockups` 上，**不推 main**。
- **新首页的创意**由用户本人提出：一栋 2–3 层的房子，一家五口各自在用一款产品：
  - 爷爷在客厅看电视：VsTV
  - 妈妈在餐厅看化验单：Vitatome 健康一生
  - 爸爸在书房用 MacBook：VsTerm
  - 孩子在飘窗上用 iPad 玩飞行游戏：CloudRoam 云游
  - 奶奶在阁楼祷告：HomeAltar 神前
- **方案**：用户在三轮概念图里选定了方案 C「七点钟的房子」。
- **当前原型**：`prototype/house-c/`（提交 ff30aff），用户看过，交互和布局**基本符合需求**。

## 这一阶段要做什么（用户原话的意思）

- **外面的宠物、道具和天气先不做，先把基础做好。**
  - 做法：把天气固定为晴，关掉猫、鸟、飞机这些随机事件和落叶、雨。代码先保留，加开关关掉，不要删。
- **整体美感和细节离原型图差太远**，这是这一阶段的重点。
  - 目标画面：`concepts/house-v2/C-ext-1/2/3.jpg`（室外三个方向），`C-room-*.jpg`（五个房间机位）。
  - 风格要"尽可能真实，不要卡通"。

差距最大的地方，按重要性排：

1. **人物**：现在是胶囊体和球拼的（`js/people.js`），近景像玩偶。应换成真实比例的低面数模型，沿用现有关节命名（`hipL/R`、`kneeL/R`、`spine`、`head`、`shL/R`、`elL/R`、`wrL/R`），这样 `rooms.js` 里的动作代码不用改。房间模式只露肩、手、后脑，所以这几处最要紧。
2. **材质和光照**：
   - 现在的贴图全是程序生成的，抹灰、屋面、木材、碎石都偏假。
   - 墙面在蓝调时刻应该是暖白色，现在偏灰蓝。
   - 室内光太平，没有原型图那种暖光层次和窗光溢出。
3. **建筑细节**：原型图里有这些，原型都还没做或做得粗：
   - 窗框厚度、窗台、门头雨棚
   - 檐口和封檐板
   - 屋面锁边
   - 落水管
   - 门把手、壁灯
   - 阳台的 × 形栏杆比例
4. **植物**：原型图里鸡爪槭的树形、灌木、远景树林都更真实，现在是卡片拼簇和块状体。
5. **已知小问题**：
   - 客厅机位右上角有一块偏蓝的面。
   - 从东侧看，妈妈的位置偏里，不太显眼。

## 必须遵守

- 不改 `index.html`、`brand/`、`fonts/`、`_headers` 等现有文件。
- 不加统计脚本、外部字体或任何第三方 CDN 请求。资源全部放在仓库内，three.js 用 `vendor/three.module.min.js`（r160）。
- 不出现"爱伴星球"字样、爱心、行星轨道。不用拼音解释 I、B、X、Q。
- 产品文案逐字取自 `index.html` 的产品卡片（已在 `js/products.js`），不要编造功能。
- 室外不自动旋转。镜头不进房间；只有点了窗户才过渡进去，进去后是固定机位，只能小范围环视（左右 ±25°，上下 ±10°）。
- 性能优先：环境动效有独立的规则，见 `concepts/house-v2/AMBIENT-PERF.md`。
  - 原型当前的绘制量：室外约 150 个 draw call，室内 55–80 个。
  - 打磨画质时要盯住这两个数，加的东西要说明代价。
- 屏幕一律用真实产品截图或录屏（`assets/`）。不要用私人化验单照片。
- README 里如实写明哪些验证过、哪些没做。

## 可以找 Codex 帮忙的部分

用户说过，精细的东西可以让 Codex 辅助，比如人物模型、可平铺的照片质感贴图、单张参考图。

- **运行位置**：Codex 在局域网的 Mac 上跑：

  ```bash
  ssh -i ~/.ssh/id_ed25519_mac vesaa@192.168.1.171
  ```

  命令行程序在 `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`。
- **运行方式**：

  ```bash
  codex exec -s workspace-write -c model_reasoning_effort=high --skip-git-repo-check -C <dir> -o last.txt - < PROMPT.md > codex.log 2>&1; echo $? > .done
  ```

  - 用 nohup 后台启动。
  - 每个任务一个目录，放在 `~/codex-tech/<任务名>`。
  - Codex 自带的 image_gen 出图是 1536×1024。
- **用量限制**：ChatGPT Plus 有用量上限，5 小时一个窗口。2026-12-18 晚上曾撞到上限，开工前先确认已经恢复。
- **人物 glb 的经验**：可参考记忆里 Cloudroam 的角色模型规则（根节点、关节命名、JPEG 贴图）。

## 怎么看和怎么验证

- **本机预览**：在仓库根目录运行下面这条命令，然后打开 `http://127.0.0.1:8765/prototype/house-c/?debug`。

  ```bash
  python3 -m http.server 8765 --bind 0.0.0.0
  ```

  用户在局域网里用 `http://192.168.1.66:8765/prototype/house-c/` 打开。
- **截图检查**：用 playwright-core 驱动系统的 `/usr/bin/chromium`，参数：

  ```
  --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --autoplay-policy=no-user-gesture-required
  ```

  - `window.__house.enterRoom('vstv')` 进入房间，`exitRoom()` 退出。
  - `__house.orbit.theta` / `.phi` / `.r` 控制室外机位。
  - `?debug` 模式下可以设置 `window.__peek = [[x,y,z],[lx,ly,lz]]` 把镜头固定在某处。
  - 之前的脚本在会话临时目录里，可能已经被清掉，需要时重写。
- **帧时间不可信**：服务器没有 GPU，SwiftShader 下的帧时间没有参考价值，只看 draw call 数和三角面数。真机测试要请用户打开 `?debug` 截图发回来。

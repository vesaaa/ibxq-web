# 方案 C（Claude 设计）：七点钟的房子 · Seven O'Clock

一句话：日落后的蓝调时刻，一栋三层白墙木饰的现代小楼，正面外墙被干净地剖开，五扇暖灯下是一家五口各自的晚上。

## 房子

- 窄长的三层现代住宅，坐落在安静的郊区小路边，前面有一小块碎石庭院、一棵落叶的鸡爪槭和一排低矮的灌木。
- 材料：白色石灰抹灰外墙、温暖的橡木竖向格栅、深灰色直立锁边金属坡屋顶、细黑铝框的大玻璃窗、灰色石材台阶。
- **正面（南）外墙整面剖开**，像建筑剖面模型：剖切面露出真实的墙体厚度（抹灰层、保温层、砖），楼板也露出厚度和木地板的截面。这个剖面本身就是在讲「看得见的做工」。
- 分层：
  - **一层左**：客厅。爷爷坐在深绿色布艺单人沙发里，面前墙上挂着电视，正在播放 VsTV。
  - **一层右**：开放式餐厨。妈妈坐在长橡木餐桌前，桌上摊着几张化验单、一个牛皮纸文件袋、一副眼镜、一杯茶，手里的手机上是 Vitatome 的趋势图。
  - **二层左**：书房。爸爸坐在书桌前用 MacBook，屏幕上是 VsTerm 深色窗口，旁边一盏黄铜台灯、一排书架。
  - **二层右**：儿童房。小朋友盘腿坐在床上，双手横握 iPad 玩 CloudRoam，天花板上挂着一架木制三角翼模型。
  - **三层（坡屋顶下的阁楼）**：小佛堂。屋顶开一扇天窗。奶奶跪在蒲团上，双手合十。面前的矮木几上用支架立着一台平板，屏幕上是 HomeAltar 的佛像和烛光，平板旁边放着一盏真的小油灯和一枝花。
- 二层外有一个小阳台，栏杆是交叉斜撑的木格栅，形成连续的 × 形，呼应「Indie Build × Quality」中间的 ×。

## IBXQ 怎么出现

- 一层入口旁的白墙上装一组拉丝黄铜立体字 **IBXQ**，像门牌，有一盏小壁灯照着它。
- 入口石台阶的立面上刻一行小字 **Indie Build × Quality**。
- 二层阳台的 × 形木栏杆。
- 屋脊尽头是一只细铁风向标，指向箭头的尾羽是一个小小的 ×。

## 交互

- **拖拽**：只能水平旋转，左右各约 35°，房子始终保持正面朝向观众。松手后镜头缓缓回到正面。不能缩放，不能翻到房子背面。
- **悬停**：房间的窗框发出一圈暖光描边，同时显示人物和产品名的标签。
- **点击房间**：镜头约 1.5 秒推进到这个房间，停在近景机位上，房间里的互动开始播放。右侧（手机上是底部）弹出产品面板。点「返回」退回全景。
- 每个房间点进去后的互动：
  - **客厅 · VsTV**：电视先闪出 VsTV 的开机横幅，接着秒开直播画面。爷爷按遥控器换台，屏幕底部出现频道条，画面上有实时字幕。
  - **书房 · VsTerm**：MacBook 上的终端开始滚动输出，侧边栏切到进程面板。爸爸的手在键盘上敲。
  - **儿童房 · CloudRoam**：iPad 画面变成主角御剑穿过云海。小朋友身体跟着左右倾斜，三角翼模型轻轻晃动。
  - **小佛堂 · HomeAltar**：屏幕上的香被点燃，升起一缕烟，烛光摇曳。奶奶缓缓低头拜下，天窗里透进一点月光。
  - **餐厨 · Vitatome**：妈妈把手机对准一张化验单拍照，屏幕上逐项出现指标，趋势折线从左到右画出来。

## three.js 实现上最难的两点

1. 剖切面和室内暖光要做出真实感，又不能把手机跑垮。需要在 Blender 里把室内光照烘焙进贴图，实时光只留电视、屏幕、烛光三处自发光。
2. 五个真人比例的角色加各自的小动作，需要带骨骼的低面数人物模型和动画片段（打字、拜、倾斜身体、按遥控器、拍照），这是工作量最大的部分。

---

## 出图提示词（英文，逐字使用，不要改写设计）

全部图片的共同风格：
> Photorealistic architectural visualization, the look of a high-end V-Ray / Unreal Engine 5 render or a real photograph. Physically based materials, soft global illumination, natural shadows, realistic human proportions and faces, subtle film grain, no cartoon, no low-poly, no toy look, no neon. No readable text other than what is specified. No hearts anywhere.

### C-overview（1536×1024）
> A three-storey narrow modern family house at blue hour just after sunset, seen from the front at a gentle three-quarter angle slightly above eye level, the whole house in frame with generous calm space around it and an empty dusky sky in the upper left. The entire front facade is removed like a clean architectural section cut: the cut edges show real wall thickness (white lime render, insulation, brick) and the floor slabs show their thickness with oak floorboards. Exterior: white lime-render walls, warm vertical oak slat screens on the side, dark grey standing-seam metal pitched roof with one skylight, slim black aluminium window frames, grey stone entrance steps, a small gravel front yard with a bare Japanese maple and low shrubs, a thin iron weathervane on the roof ridge. A small second-floor balcony has a continuous X-braced timber railing. Beside the front door, brushed brass 3D letters "IBXQ" are mounted on the white wall, lit by a small wall lamp. Inside, five warm lit rooms, each with one person: ground floor left, a living room where a grandfather sits in a dark green fabric armchair watching a wall-mounted TV showing a live TV channel; ground floor right, an open kitchen-dining room where a mother sits at a long oak table covered with medical lab report sheets, a kraft paper folder, glasses and a cup of tea, holding a smartphone; second floor left, a study where a father works on a MacBook with a dark terminal window on screen, a brass desk lamp and bookshelves; second floor right, a child's bedroom where a child sits cross-legged on the bed holding an iPad sideways, playing a flying game, with a wooden hang-glider model hanging from the ceiling; third floor attic under the sloping roof, a tiny quiet shrine room where a grandmother kneels on a round cushion with palms together before a low wooden table on which a tablet on a stand shows a golden Buddha with candlelight, next to a small real oil lamp and a single flower. Warm interior light against the cool blue dusk, realistic and calm.

### C-vstv（1536×1024）
> Close-up inside the same ground-floor living room, camera at seated eye level just behind and to the right of the grandfather in the dark green fabric armchair. He holds a TV remote. The wall-mounted TV shows a live TV app: a calm landscape broadcast, a slim channel bar along the bottom, live subtitles, and in the top-left corner the VsTV logo (an orange rounded-square outline with a white V inside, followed by the white word "VsTV") — match the attached VsTV banner and player screenshot. Warm table lamp, wooden side table with a teacup, the blue dusk visible at the cut edge of the room.

### C-vsterm（1536×1024）
> Close-up inside the same second-floor study, camera over the father's right shoulder. A MacBook Pro on an oak desk shows the VsTerm app: a dark window with a left sidebar of sessions and files, a terminal with green and white log lines, and a process panel — match the attached VsTerm screenshots and the VsTerm icon (dark rounded square with a teal V and three small coloured blocks) visible in the macOS Dock. Brass desk lamp, notebook, mug, bookshelf behind, his hands on the keyboard.

### C-cloudroam（1536×1024）
> Close-up inside the same second-floor child's bedroom, camera low beside the bed. The child sits cross-legged holding an iPad sideways in both hands, leaning slightly into a turn. The iPad screen shows the CloudRoam game: a small figure flying on a glowing sword above a golden sea of clouds at sunrise with a distant mountain peak — match the attached CloudRoam icon and iPad screenshots. The wooden hang-glider model hangs above, a soft bedside lamp, a few books.

### C-homealtar（1536×1024）
> Close-up inside the same attic shrine room under the sloping roof, camera low and to the side at the grandmother's level. She kneels on a round straw cushion, palms together, head slightly bowed. On a low dark wooden table, a tablet on a stand shows the HomeAltar app: a golden seated Buddha in a dim warm hall with candles and an incense burner with rising smoke — match the attached HomeAltar screenshots. Beside the tablet, a small brass oil lamp with a real flame and a single white flower in a vase. Moonlight falls through the skylight. Quiet, respectful, realistic.

### C-vitatome（1536×1024）
> Close-up at the same long oak dining table, camera slightly above, over the mother's shoulder. Several printed medical lab report sheets (blurred unreadable tables of numbers), a kraft paper folder labelled with small tabs for different family members, reading glasses and a cup of tea are spread on the table. She holds a smartphone showing the Vitatome app: a clean white screen with a rising trend line chart of one lab indicator over several years and a short explanation below — match the attached Vitatome screenshots. No hearts anywhere. Warm pendant light above the table.

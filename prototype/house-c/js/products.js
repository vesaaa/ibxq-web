// Product copy, taken word for word from the product cards in /index.html.
// `who` / `doing` describe the person in the house; `icon` names ./assets/icon-*.png.
export const PRODUCTS = {
  vstv: {
    name: 'VsTV', tag: '电视直播', icon: 'vstv', who: '爷爷', doing: '在客厅看电视',
    desc: ['给电视和盒子用的直播应用，安装包不到 10MB，秒开秒换台，没有广告。支持运营商组播、7 天回看、分屏同看和 AI 实时字幕；打开「只看精选」，长辈就不会再找不到台。'],
    specs: ['< 10MB', '7 天回看', 'AI 字幕'],
    url: 'https://www.vstvapp.com/', urlText: 'vstvapp.com ↗',
  },
  vitatome: {
    name: 'Vitatome', tag: '健康一生', icon: 'vitatome', who: '妈妈', doing: '在整理家人的化验单',
    desc: ['拍下化验单和体检报告，AI 帮你读懂每一项指标，按年份看出变化趋势。还能给父母和孩子分别建档，全家的健康记录放在一处，再也不怕纸质单子丢了。'],
    specs: ['AI 解读', '年度趋势', '家庭档案'],
    url: 'https://www.vitatome.com/', urlText: 'vitatome.com ↗',
  },
  vsterm: {
    name: 'VsTerm', tag: 'SSH 终端', icon: 'vsterm', who: '爸爸', doing: '在书房看服务器',
    desc: ['跨平台 SSH 终端，用 Rust 原生开发，不是 Electron。终端、SFTP 文件和传输在同一条会话里完成，还内置进程、容器、磁盘、网络路由和安全检查等运维面板，不用来回切工具。'],
    specs: ['Rust 原生', 'SFTP', '运维面板'],
    url: 'https://www.vsterm.com/', urlText: 'vsterm.com ↗',
  },
  cloudroam: {
    name: 'CloudRoam', tag: '云游', icon: 'cloudroam', who: '孩子', doing: '在飘窗上玩飞行游戏',
    desc: ['iPhone 上的飞行游戏。御剑飞行、骑魔法扫把、驾三角翼，换着方式在云端飞；全球各地都能到达。'],
    specs: ['御剑飞行', '魔法扫把', '三角翼', '全球可达'],
    url: null,
  },
  homealtar: {
    name: 'HomeAltar', tag: '神前', icon: 'homealtar', who: '奶奶', doing: '在阁楼祷告',
    desc: ['世界很匆忙，心愿需要一个安放的地方。在你信奉的神面前，为自己、为家人上香、祈祷、许愿、添香油、求签。老君、佛祖、观音、财神、土地、关公、妈祖都在。', 'AI 时代，传统的信仰逐渐凋零。在自己的手机里留下一小块位置，让心灵有所寄托。'],
    specs: ['上香', '祈祷许愿', '添香油', '求签'],
    url: null,
  },
};
export const ORDER = ['vstv', 'vitatome', 'vsterm', 'cloudroam', 'homealtar'];

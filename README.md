# 罪恶海岸 Online · Vice Coast Online

[在线游玩](https://imjyuan.github.io/vice-coast-online/) · [按键与活动指南](CONTROLS.md) · [MIT 许可证](LICENSE)

![日落栈桥、摩天轮与北岬灯塔，游戏实景](docs/coast/cover.webp)

在海边醒来，找一间能看见海的公寓，把亲手拍下的灯塔挂在客厅。也可以和搭档开始八章剧情，沿着海滨大道驾车穿过整座城。

## 第一次到海岸

推荐在支持 WebGL 2 的桌面浏览器里使用键盘和鼠标。点击画面控制视角，按 `Esc` 调整画质、音量和操作设置。首次打开需要下载程序和约 7.27 MB 的模型分块。加载条显示已收数据量。网络中断后，保留当前页面，点「继续下载」只补缺失的部分。窗景和贴图会按需加载。

- **自由漫游**直接从海滨出发。按 `M` 搜索“酒店 台球”，选择一座楼里的球厅。走到门牌前按 `E`，进楼后按 `I`，选择目的层。想回地面就在电梯中选 `G`。
- **开始新游戏**进入米拉和凯的八章故事。空闲时长按 `Q`，移动鼠标选择角色。剧情与漫游分开存档，按 `P` 快速保存。在同一浏览器、同一站点继续游玩，清除站点数据也会清掉本地进度。
- **漫游手册**用 `J` 打开。按 `X` 看摄影委托，`B` 找快艇码头，`L` 追踪《末班船》，`C` 翻明信片。`G` 可以向身边的行人招手。

| 海边的米拉 | 北岬灯塔 |
| --- | --- |
| ![米拉实机近景](docs/coast/mira.webp) | ![北岬木桥与灯塔](docs/coast/beacon.webp) |
| 珊瑚水族室 | 九标计时赛 |
| ![楼上水族室](docs/coast/reef.webp) | ![快艇穿越浮标](docs/coast/regatta.webp) |

## 地图上有什么

- **177 处可进入的街道地址**。其中 175 处在门口按 `E` 进出，双层别墅和北岬灯塔可直接步行进入。145 栋多层建筑另有 914 个楼上空间。每层开放一处可游玩的室内，按需加载，复用 15 种主题并独立记录到访。窗户后面没有逐户划分单元房。另有 23 处酒店露台。
- **生活与探索**。在公寓换客厅布置、挂照片、煎松饼，去邮局接派送单、寄明信片，跟路人问路或跳舞。还有放映厅、水族室、台球厅、街机、健身、换装和摩天轮。
- **海湾与港口**。沙滩上的足迹会被潮水冲淡。长板、游泳和潜水之外，可以从南岸码头驾艇出海，在沙排场打比赛，或走过木桥，爬完北岬灯塔 96 级台阶，值一班夜岗。
- **城市行动**。开车、买枪、抢店，或在赌场玩二十一点、轮盘、老虎机和幸运转盘。通缉从一星到六星，追捕包括警车、特警、路障和直升机。医院里按 `E` 买药，每份 $150，最多带 5 份，徒步时按 `H` 恢复 60 点生命。
- **联机**。`O` 打开房间大厅，`T` 聊天。支持同层角色可见、换装和载具同步、玩家对战，以及占山为王、烫手山芋、检查点竞速和赏金猎人四种多人活动。GitHub Pages 提供静态客户端，公网联机需另配 WebSocket 中继。

## 本地运行

建议使用 Node.js 22.12 以上或 Node.js 24，已在 Node.js 24 上验证。项目使用 TypeScript、Three.js、Rapier、Vite 和 WebSocket。

```sh
npm ci
npm run dev
```

打开终端显示的地址，通常为 `http://localhost:5173/`。开发服务器带 `/ws` 中继，同一可信局域网内可使用终端显示的 Network 地址。请勿将开发服务器直接暴露到公网。

### 单文件离线游玩

```sh
npm run build
npm run offline
```

双击根目录的 `vice-coast-offline.html`，推荐使用桌面版 Chrome 或 Edge。游戏程序、模型、声音合成与贴图都在这个文件里，单人不需要本地服务器。网页和离线文件各自保存进度，移动或改名本地 HTML 可能影响浏览器读取存档。联机仍需要可访问的中继。

### 生产构建与联机

```sh
npm run build
npm run server
```

独立服务默认在 `http://localhost:3000/` 提供 `dist/` 和 `/ws`，可设置 `HOST` 和 `PORT`。`npm run preview` 用于预览静态构建。部署静态网站时发布 `dist/` 的内容，包括 `.nojekyll`。Vite 使用相对路径，支持 GitHub Pages 的仓库子目录。

公网多人游戏需要在自有服务器部署中继，用支持 WebSocket 升级的反向代理提供 HTTPS 和 WSS。在 `O` 大厅填写 `wss://你的域名/ws`，或者给游戏网址加上 `?ws=wss://你的域名/ws`。好友使用相同的中继和房间。公开服务请自行配置访问和流量限制。只玩剧情和自由漫游不需要中继。

## 资源与验证

网页运行资源放在 `public/models/cast/` 与 `public/models/atelier/`。Blender 5.3 制作了 12 个角色和 249 个环境、道具、交通工具部件。米拉和索尔分别提供动作，其他角色在网页端共享兼容动作以节省下载量。构建时用 Meshopt 优化网页副本，把 18 个模型从约 24.78 MB 压缩到约 7.27 MB，按最大 512 KiB 分块下载。所有三角面、骨骼、动画及内嵌图片都保留。坐标舍入误差小于 0.008 毫米，法线使用八面体编码。贴图和分块均按内容标记版本。仓库已含运行需要的资产，启动游戏无需安装 Blender 或重烘窗景。

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run smoke
npm run smoke:download
npm run smoke:doors
npm run smoke:floors
npm run smoke:explore
npm run smoke:beacon
npm run smoke:duo
```

可用 `CHROME_PATH` 指向现有 Chromium 可执行文件。专项测试读取生产构建，修改游戏后请先重新构建。`smoke:download` 模拟部分数据中断，检查重连后仅补齐缺失的分块。`smoke:doors` 和 `smoke:floors` 检查进出与交互点可达性，`smoke:explore` 检查导航和分档，`smoke:beacon` 检查登塔、读档和巡测，`smoke:duo` 会开两个本地浏览器连接测试中继。

更换 Blender 导出的原始 GLB 后可运行 `npm run models:pack` 做 Meshopt 压缩和解码校验。`models:vistas` 与 `models:windows` 供场景制作者重新拍摄窗景。更新资源后再构建。代码许可见 [LICENSE](LICENSE)。

# 罪恶海岸 Online · Vice Coast Online

基于 **Three.js + Rapier3D + TypeScript + WebSocket** 打造的浏览器 3D 开放世界与多人联机犯罪沙盒游戏。  
A browser-based 3D open-world crime sandbox & multiplayer game built with Three.js, Rapier physics, TypeScript, and WebSockets.

---

## 核心特色 · Features

- **霓虹海滨开放世界**：海滩大道、酒店别墅、游艇码头、24 小时昼夜循环与水面游泳/潜水（支持呼吸值与水下视觉）。
- **多人联机模式（支持局域网 & 跨网公网联机）**：
  - 内置 WebSocket 联机中继服务器（支持开发服一体化启动或独立部署 `npm run server`），支持自定义 `?ws=` 联机地址。
  - 实时位置/姿态/载具同步、联机文字聊天（`T`）、联机大厅房间系统（`O`）与玩家间 PvP。
  - 4 种 GTA Online 风格自由模式多人活动：**山丘之王（King of the Castle）**、**抢手货（Hot Property）**、**极速检查点（Checkpoint Rush）**、**赏金猎人（Bounty Hunt）**。
- **1~6 星警察通缉与枪战系统**：
  - 杀人（枪击、肉搏、开车撞杀）必定升星，星级越高追捕的警车、警察、SWAT 特警、路障钉刺带与武装直升机越多。
  - 3D 警车/特警车/全系枪械模型，持枪 NPC 与警察会开枪反击，主角中枪会扣血致死；击杀 NPC 必掉现金，持枪敌人阵亡必掉 3D 武器拾取物。
- **医院买药治疗体系**：
  - 取消自动回血，受伤后需前往地图红十字 **【医院】** 按 `E` 购药（`$150/份`，上限 5 份），徒步按 `H` 吃药恢复生命值。
- **可进入室内商店与抢劫玩法**：
  - 武器店（买全系枪械/弹药/防弹衣，或直接击杀/瞄准店员抢店洗劫现金与展示枪械）、24/7 便利店、加油站、餐厅、银行、珠宝行、安全屋、赌场（21 点 / 轮盘 / 老虎机 / 幸运大转盘）。
- **全地形自由驾驶 & 清晰中文化大地图**：
  - 解除马路限制，支持城市道路、人行道、海滩与广场全地形自由驾驶。
  - 小地图与全屏大地图（`M`）配备清晰中文地标图标与胶囊名牌，医院、武器店等核心地点一眼分辨。

---

## 快速运行 · Quick Start

```bash
npm install
npm run dev
```

启动后在浏览器打开 `http://localhost:5173` 即可游玩（点击画面锁定视角，`Esc` 暂停）。

### 联机服务器启动

- **同局域网联机**：运行 `npm run dev` 后，同一 Wi-Fi/局域网的朋友直接访问终端显示的 `Network` 地址即可。
- **跨网公网联机**：
  - 方式一：使用内网穿透工具（如 Cloudflare Tunnel / ngrok）映射 `5173` 端口；
  - 方式二：单独运行联机中继服 `npm run server`（默认端口 `8787`），客户端在联机大厅输入 `wss://你的域名/ws` 或通过 `?ws=wss://你的域名/ws` 参数连接。

---

## 常用按键 · Controls

| 按键 | 功能 |
| --- | --- |
| `W A S D` | 移动 / 驾驶 |
| `Shift` / `Space` / `C` | 冲刺 / 跳跃（水中上浮）/ 潜水 |
| `鼠标左键` / `鼠标右键` | 开火・近战 / 瞄准・格挡 |
| `Tab` / `1-6` / `R` | 武器轮盘 / 切枪 / 换弹 |
| `F` | 上车 / 下车 / 抢车 |
| `E` | 交互 / 进出商店 / 医院买药 / 买枪 |
| `H` | 吃药治疗（消耗 1 份药品，+60 生命值） |
| `M` | 打开 / 关闭全屏地图（左键设导航点） |
| `O` / `T` | 联机大厅 / 联机聊天 |
| `Esc` | 暂停菜单 |

---

## 开发脚本 · Scripts

```bash
npm run dev        # 启动开发服务器（含内置 WebSocket 联机中继）
npm run server     # 启动独立 WebSocket 联机服务器
npm run typecheck  # TypeScript 类型检查
npm test           # 运行 Vitest 单元测试
npm run build      # 构建生产静态包至 dist/
npm run preview    # 本地预览 dist/
```

---

## 开源协议 · License

本项目代码基于 [MIT License](LICENSE) 开源，仅供学习与非商业娱乐用途。

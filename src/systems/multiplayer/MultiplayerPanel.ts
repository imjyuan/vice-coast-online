import { el, setText, setVisible } from '../../ui/dom';
import './multiplayer.css';
import { inviteText, needsRelay, relayHint } from './invites';
import {
  getModeMeta,
  ONLINE_MODES,
  sanitizePlayerName,
  sanitizeRoomCode,
  type ActiveFreemodeEvent,
  type ChatEntry,
  type OnlineModeId,
  type PlayerNetState,
} from './protocol';
import type { ConnectionState } from './Transport';

export interface MultiplayerPanelCallbacks {
  onConnect(room: string, name: string, serverUrl?: string): void;
  onDisconnect(): void;
  onStartEvent(mode: OnlineModeId): void;
  onStopEvent(): void;
  onSendChat(text: string): void;
  onTeleportTo(playerId: string): void;
  onPlaceBounty(playerId: string): void;
  onModalToggle(open: boolean): void;
  onChatToggle(open: boolean): void;
}

/**
 * Owns the Online status pill, Freemode Event live scoreboard banner,
 * bottom-left live chat/kill feed (T key), and GTA Online Lobby Modal (O key).
 */
export class MultiplayerPanel {
  private readonly badgeEl: HTMLElement;
  private readonly badgeDot: HTMLElement;
  private readonly badgeText: HTMLElement;

  private readonly bannerEl: HTMLElement;
  private readonly bannerTitle: HTMLElement;
  private readonly bannerTimer: HTMLElement;
  private readonly bannerSubLeft: HTMLElement;
  private readonly bannerSubRight: HTMLElement;

  private readonly chatWrap: HTMLElement;
  private readonly chatLog: HTMLElement;
  private readonly chatInputRow: HTMLElement;
  private readonly chatInput: HTMLInputElement;

  private readonly modalEl: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly roomInput: HTMLInputElement;
  private readonly serverInput: HTMLInputElement;
  private readonly connectBtn: HTMLButtonElement;
  private readonly copyLinkBtn: HTMLButtonElement;
  private readonly stopEventBtn: HTMLButtonElement;
  private readonly playersListEl: HTMLElement;
  private readonly playersCountEl: HTMLElement;

  modalOpen = false;
  chatOpen = false;
  private lastConn: ConnectionState = 'disconnected';
  private lastRoom = 'VICE01';
  private lastPing = 0;
  private queuedEvent: OnlineModeId | null = null;

  constructor(
    initialRoom: string,
    initialName: string,
    initialServerUrl: string,
    private readonly cb: MultiplayerPanelCallbacks,
  ) {
    this.lastRoom = initialRoom;

    // 1. Top-left clickable Online Status Pill
    this.badgeEl = el('div', 'mp-badge');
    this.badgeDot = el('span', 'mp-dot');
    this.badgeText = el('span', undefined, '单机模式 · 按 O 联机');
    this.badgeEl.append(this.badgeDot, this.badgeText);
    this.badgeEl.addEventListener('click', () => this.setModalOpen(!this.modalOpen));

    // 2. Top-center Active Freemode Event Scoreboard Banner
    this.bannerEl = el('div', 'mp-event-banner');
    this.bannerEl.hidden = true;
    const head = el('div', 'mp-event-head');
    this.bannerTitle = el('span', 'mp-event-title', '');
    this.bannerTimer = el('span', 'mp-event-timer', '01:30');
    head.append(this.bannerTitle, this.bannerTimer);
    const sub = el('div', 'mp-event-sub');
    this.bannerSubLeft = el('span', undefined, '');
    this.bannerSubRight = el('span', undefined, '');
    sub.append(this.bannerSubLeft, this.bannerSubRight);
    this.bannerEl.append(head, sub);

    // 3. Bottom-left Chat & Kill Feed
    this.chatWrap = el('div', 'mp-chat-wrap');
    this.chatWrap.hidden = true;
    this.chatLog = el('div', 'mp-chat-log');
    this.chatInputRow = el('div', 'mp-chat-input-row');
    this.chatInputRow.hidden = true;
    this.chatInput = document.createElement('input');
    this.chatInput.type = 'text';
    this.chatInput.className = 'mp-chat-input';
    this.chatInput.placeholder = '输入聊天消息，按 Enter 发送，Esc 取消...';
    this.chatInput.maxLength = 160;
    this.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.chatInput.value.trim();
        this.chatInput.value = '';
        if (text) this.cb.onSendChat(text);
        this.setChatOpen(false);
      } else if (e.key === 'Escape') {
        this.chatInput.value = '';
        this.setChatOpen(false);
      }
    });
    this.chatInputRow.appendChild(this.chatInput);
    this.chatWrap.append(this.chatLog, this.chatInputRow);

    // 4. Online Lobby Modal (Key O)
    this.modalEl = el('div', 'mp-modal');
    this.modalEl.hidden = true;
    const card = el('div', 'mp-card');

    const header = el('div', 'mp-header');
    header.appendChild(el('div', 'mp-title', '罪恶海岸 Online · 联机大厅'));
    const closeBtn = el('button', 'mp-close-btn', '关闭 (O / Esc)');
    closeBtn.addEventListener('click', () => this.setModalOpen(false));
    header.appendChild(closeBtn);

    // Connection row
    const connRow = el('div', 'mp-connect-row');
    const nameField = el('label', 'mp-field', '你的昵称');
    this.nameInput = document.createElement('input');
    this.nameInput.value = initialName;
    this.nameInput.maxLength = 16;
    nameField.appendChild(this.nameInput);

    const roomField = el('label', 'mp-field', '房间号 (同房即可联机)');
    this.roomInput = document.createElement('input');
    this.roomInput.value = initialRoom;
    this.roomInput.maxLength = 12;
    roomField.appendChild(this.roomInput);

    const offline = location.protocol === 'file:';
    const required = needsRelay(location);
    const serverField = el('label', 'mp-field', required ? '联机中继地址（必填）' : '联机中继地址（默认使用当前站点）');
    this.serverInput = document.createElement('input');
    this.serverInput.value = initialServerUrl;
    this.serverInput.placeholder = required ? 'wss://你的域名/ws' : '留空使用当前服务器';
    this.serverInput.addEventListener('input', () => this.serverInput.setCustomValidity(''));
    const validServer = () => {
      this.serverInput.setCustomValidity(relayHint(location, this.serverInput.value.trim()));
      return this.serverInput.reportValidity();
    };
    serverField.appendChild(this.serverInput);

    this.connectBtn = el('button', 'mp-btn', '加入联机房间');
    this.connectBtn.addEventListener('click', () => {
      if (this.lastConn === 'connected' || this.lastConn === 'connecting') {
        this.cb.onDisconnect();
      } else {
        if (!validServer()) return;
        const room = sanitizeRoomCode(this.roomInput.value);
        const name = sanitizePlayerName(this.nameInput.value);
        this.roomInput.value = room;
        this.nameInput.value = name;
        this.cb.onConnect(room, name, this.serverInput.value.trim());
      }
    });

    const copyLabel = offline ? '复制房间号' : '复制邀请链接';
    this.copyLinkBtn = el('button', 'mp-btn secondary', copyLabel);
    this.copyLinkBtn.addEventListener('click', async () => {
      if (!offline && !validServer()) return;
      const room = sanitizeRoomCode(this.roomInput.value);
      const value = inviteText(location, room, this.serverInput.value.trim());
      try {
        await navigator.clipboard.writeText(value);
        this.copyLinkBtn.textContent = offline ? '房间号已复制' : '邀请已复制';
      } catch {
        window.prompt(offline ? '请手动复制房间号' : '请手动复制邀请链接', value);
      }
      setTimeout(() => { this.copyLinkBtn.textContent = copyLabel; }, 1600);
    });

    connRow.append(nameField, roomField, serverField, this.connectBtn, this.copyLinkBtn);

    // Freemode Events section
    const modesHeader = el('div', 'mp-section-title');
    modesHeader.appendChild(el('span', undefined, '自由模式联机玩法（Freemode Events）'));
    this.stopEventBtn = el('button', 'mp-btn danger', '结束当前活动');
    this.stopEventBtn.hidden = true;
    this.stopEventBtn.addEventListener('click', () => this.cb.onStopEvent());
    modesHeader.appendChild(this.stopEventBtn);

    const modesGrid = el('div', 'mp-modes-grid');
    for (const mode of ONLINE_MODES) {
      const mc = el('div', 'mp-mode-card');
      const top = el('div', 'mp-mode-top');
      top.append(
        el('span', 'mp-mode-name', `${mode.icon} ${mode.name} · ${mode.subtitle}`),
        el('span', 'mp-mode-reward', `奖金 $${mode.reward.toLocaleString()}`),
      );
      const desc = el('div', 'mp-mode-desc', mode.description);
      const launch = el('button', 'mp-btn', `发起【${mode.name}】`);
      launch.addEventListener('click', () => {
        if (this.lastConn !== 'connected') {
          if (!validServer()) return;
          const room = sanitizeRoomCode(this.roomInput.value);
          const name = sanitizePlayerName(this.nameInput.value);
          const serverUrl = this.serverInput.value.trim();
          if (this.lastConn !== 'connecting') this.cb.onConnect(room, name, serverUrl);
          this.queuedEvent = mode.id;
        } else {
          this.cb.onStartEvent(mode.id);
        }
        this.setModalOpen(false);
      });
      mc.append(top, desc, launch);
      modesGrid.appendChild(mc);
    }

    // Online players list section
    const playersHeader = el('div', 'mp-section-title');
    this.playersCountEl = el('span', undefined, '房间玩家列表 (0)');
    playersHeader.appendChild(this.playersCountEl);
    this.playersListEl = el('div', 'mp-players-list');

    const hint = el('div', 'mp-hint', offline
      ? '离线文件只复制房间号。联机时和朋友填写同一个中继地址和房间号。按 T 聊天。'
      : required
        ? '此站点提供游戏网页。联机需要另行部署中继，填入 WSS 地址后再复制邀请链接。按 T 聊天。'
        : '同一局域网内请用主机的网络地址打开游戏。加入同一房间后按 T 聊天，按 O 切换大厅。');
    card.append(header, connRow, modesHeader, modesGrid, playersHeader, this.playersListEl, hint);
    this.modalEl.appendChild(card);

    // Prevent key events inside inputs from leaking into game controls
    for (const inp of [this.nameInput, this.roomInput, this.serverInput]) {
      inp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); inp.blur(); this.setModalOpen(false); }
      });
    }

    document.body.append(this.badgeEl, this.bannerEl, this.chatWrap, this.modalEl);
  }

  setModalOpen(open: boolean): void {
    if (this.modalOpen === open) return;
    this.modalOpen = open;
    setVisible(this.modalEl, open);
    if (open && this.chatOpen) this.setChatOpen(false);
    this.cb.onModalToggle(open);
  }

  setChatOpen(open: boolean): void {
    if (this.chatOpen === open) return;
    this.chatOpen = open;
    setVisible(this.chatInputRow, open);
    if (open) {
      setVisible(this.chatWrap, true);
      setTimeout(() => this.chatInput.focus(), 10);
    } else {
      this.chatInput.blur();
    }
    this.cb.onChatToggle(open);
  }

  roomReady(): void {
    const mode = this.queuedEvent;
    this.queuedEvent = null;
    if (mode) this.cb.onStartEvent(mode);
  }

  updateConnection(state: ConnectionState, room: string, playerCount: number, pingMs: number): void {
    this.lastConn = state;
    this.lastRoom = room;
    this.lastPing = pingMs;
    this.badgeDot.className = `mp-dot ${state}`;
    if (state === 'connected') {
      setText(this.badgeText, `联机中 · ${room} (${playerCount}人 · ${pingMs}ms) · O大厅 / T聊天`);
      this.connectBtn.textContent = '断开联机';
      this.connectBtn.className = 'mp-btn danger';
      setVisible(this.chatWrap, true);
    } else if (state === 'connecting') {
      setText(this.badgeText, `正在连接 ${room}...`);
      this.connectBtn.textContent = '取消连接';
      this.connectBtn.className = 'mp-btn secondary';
    } else {
      this.queuedEvent = null;
      setText(this.badgeText, '单机模式 · 按 O 开启联机');
      this.connectBtn.textContent = '加入联机房间';
      this.connectBtn.className = 'mp-btn';
    }
  }

  appendChat(entry: ChatEntry): void {
    setVisible(this.chatWrap, true);
    const line = el('div', `mp-chat-line ${entry.kind}`);
    const sender = el('span', 'mp-chat-sender', `[${entry.senderName}]`);
    line.append(sender, document.createTextNode(entry.text));
    this.chatLog.appendChild(line);
    while (this.chatLog.children.length > 14) {
      this.chatLog.firstChild?.remove();
    }
    this.chatLog.scrollTop = this.chatLog.scrollHeight;
  }

  updatePlayersList(players: readonly PlayerNetState[], localId: string | null): void {
    if (this.lastConn === 'connected') {
      setText(this.badgeText, `联机中 · ${this.lastRoom} (${players.length}人 · ${this.lastPing}ms) · O大厅 / T聊天`);
    }
    if (!this.modalOpen) return;

    setText(this.playersCountEl, `房间玩家列表 (${players.length})`);
    this.playersListEl.innerHTML = '';
    if (players.length === 0) {
      this.playersListEl.appendChild(el('div', 'mp-player-row', '尚未加入房间，点击上方「加入联机房间」即可进入。'));
      return;
    }
    for (const p of players) {
      const isMe = p.id === localId;
      const row = el('div', 'mp-player-row');
      const status = !p.alive ? '阵亡' : p.driving ? '驾车中' : p.swimming ? '游泳中' : '步行';
      const bountyTag = p.bounty > 0 ? ` · 💀赏金 $${p.bounty}` : '';
      const meta = el('div', 'mp-player-meta');
      const dot = el('span', 'mp-dot connected');
      dot.style.background = p.color || '#35e6ff';
      meta.append(
        dot,
        el('strong', undefined, isMe ? `${p.name} (你)` : p.name),
        el('span', undefined, `${status} · 积分 ${Math.round(p.score)}${bountyTag}`),
      );
      const actions = el('div', 'mp-player-actions');
      if (!isMe) {
        const tp = el('button', 'mp-btn secondary', '传送到TA');
        tp.addEventListener('click', () => {
          this.cb.onTeleportTo(p.id);
          this.setModalOpen(false);
        });
        const bn = el('button', 'mp-btn danger', '悬赏 $2000');
        bn.addEventListener('click', () => this.cb.onPlaceBounty(p.id));
        actions.append(tp, bn);
      }
      row.append(meta, actions);
      this.playersListEl.appendChild(row);
    }
  }

  updateEventBanner(
    event: ActiveFreemodeEvent | null,
    players: readonly PlayerNetState[],
    localId: string | null,
    nowMs: number,
  ): void {
    setVisible(this.stopEventBtn, event !== null);
    if (!event) {
      setVisible(this.bannerEl, false);
      return;
    }
    setVisible(this.bannerEl, true);
    const meta = getModeMeta(event.mode);
    const remainSec = Math.max(0, Math.ceil((event.endsAt - nowMs) / 1000));
    const mm = String(Math.floor(remainSec / 60)).padStart(2, '0');
    const ss = String(remainSec % 60).padStart(2, '0');
    setText(this.bannerTitle, `${meta.icon} ${meta.name} · ${event.zoneName}`);
    setText(this.bannerTimer, `${mm}:${ss}`);

    const nameOf = (id: string | null) => players.find((p) => p.id === id)?.name ?? '无人';
    const myScore = localId ? Math.round(event.scores[localId] ?? 0) : 0;

    if (event.mode === 'koth') {
      const holder = event.holderId ? `👑 当前霸主：${nameOf(event.holderId)}` : '⚡ 据点争夺中，快冲进光圈！';
      setText(this.bannerSubLeft, holder);
      setText(this.bannerSubRight, `你的积分：${myScore}`);
    } else if (event.mode === 'hot_property') {
      const holder = event.holderId ? `💼 持有者：${nameOf(event.holderId)}` : '💼 公文包掉落中，快去抢夺！';
      setText(this.bannerSubLeft, holder);
      setText(this.bannerSubRight, `你的积分：${myScore}`);
    } else if (event.mode === 'checkpoints') {
      const prog = localId ? (event.playerProgress[localId] ?? 0) : 0;
      setText(this.bannerSubLeft, `🏁 检查点进度：${prog} / ${event.checkpoints.length}`);
      setText(this.bannerSubRight, `你的积分：${myScore}`);
    } else if (event.mode === 'bounty') {
      const targetName = nameOf(event.holderId);
      const sub =
        event.holderId === localId
          ? `💀 你正被全城悬赏 $${event.reward.toLocaleString()}！活到结束！`
          : `💀 悬赏目标：${targetName}（击杀赏金 $${event.reward.toLocaleString()}）`;
      setText(this.bannerSubLeft, sub);
      setText(this.bannerSubRight, `奖金 $${event.reward.toLocaleString()}`);
    }
  }

  dispose(): void {
    this.badgeEl.remove();
    this.bannerEl.remove();
    this.chatWrap.remove();
    this.modalEl.remove();
  }
}

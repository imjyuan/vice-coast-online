import type { ClientMessage, ServerMessage } from './protocol';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected';

export interface TransportCallbacks {
  onStateChange(state: ConnectionState, mode: 'ws' | 'local'): void;
  onMessage(msg: ServerMessage): void;
  onLatency(ms: number): void;
}

/**
 * Resilient multiplayer transport: connects via WebSocket (`/ws`) to the Vite / LAN server
 * and supports RTT ping tracking + clean reconnect/disconnect.
 */
export class MultiplayerTransport {
  private ws: WebSocket | null = null;
  private state: ConnectionState = 'disconnected';
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private manualClose = false;
  private url = '';
  private lastJoin: { room: string; name: string; color: string } | null = null;

  constructor(private readonly cb: TransportCallbacks) {}

  get connectionState(): ConnectionState {
    return this.state;
  }

  static defaultWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  connect(room: string, name: string, color: string, customUrl?: string): void {
    this.disconnect();
    this.manualClose = false;
    this.lastJoin = { room, name, color };
    this.url = customUrl?.trim() || MultiplayerTransport.defaultWsUrl();
    this.setState('connecting');

    try {
      const ws = new WebSocket(this.url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.ws !== ws) return;
        this.setState('connected');
        if (this.lastJoin) {
          this.send({ type: 'join', ...this.lastJoin });
        }
        this.startPing();
      });

      ws.addEventListener('message', (ev) => {
        if (this.ws !== ws || typeof ev.data !== 'string') return;
        try {
          const msg = JSON.parse(ev.data) as ServerMessage;
          if (msg.type === 'pong') {
            this.cb.onLatency(Math.max(1, Math.round(performance.now() - msg.t)));
            return;
          }
          this.cb.onMessage(msg);
        } catch {
          // Ignore malformed packet
        }
      });

      ws.addEventListener('close', () => {
        if (this.ws !== ws) return;
        this.stopPing();
        this.ws = null;
        this.setState('disconnected');
        if (!this.manualClose && this.lastJoin) {
          // Auto-retry once after 2.5s if dropped unexpectedly
          const retryJoin = this.lastJoin;
          setTimeout(() => {
            if (!this.manualClose && this.state === 'disconnected') {
              this.connect(retryJoin.room, retryJoin.name, retryJoin.color, this.url);
            }
          }, 2500);
        }
      });

      ws.addEventListener('error', () => {
        // Handled cleanly by close event
      });
    } catch {
      this.setState('disconnected');
    }
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  disconnect(): void {
    this.manualClose = true;
    this.stopPing();
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    this.setState('disconnected');
  }

  private startPing(): void {
    this.stopPing();
    this.send({ type: 'ping', t: performance.now() });
    this.pingTimer = setInterval(() => {
      this.send({ type: 'ping', t: performance.now() });
    }, 2500);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private setState(next: ConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.cb.onStateChange(next, 'ws');
  }
}

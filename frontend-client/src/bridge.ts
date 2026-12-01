export interface SessionDto {
  token: string;
  mode: string;
  customer: string;
  tier: string;
  purchasedMinutes: number;
  remainingMinutes: number | null;
  elapsedMinutes: number;
  amountInr: number;
  remainingBalanceInr: number | null;
  paused: boolean;
  lowTime: boolean;
  timerText: string;
}

export interface ClientState {
  view: 'locked' | 'home';
  pcName: string;
  canRegister: boolean;
  testMode: boolean;
  serverConnected: boolean;
  idleCountdown: string;
  statusMessage: string;
  wallpaperUrl: string;
  logoUrl: string;
  session: SessionDto | null;
}

export interface AppItem {
  id: string;
  title: string;
  category: 'Games' | 'Apps' | 'Mouse & Gear' | string;
  subtitle: string;
  iconDataUri: string;
  isRunning?: boolean;
}

export interface PosItem {
  id: number;
  name: string;
  category: string;
  price: number;
  stock: number;
  active: boolean;
}

export interface AvailableStation {
  id: number;
  name: string;
  stationType: string;
  ip: string;
  online: boolean;
}

export interface ChatMessage {
  id: number;
  pc: string;
  fromStaff: boolean;
  text: string;
  at: string;
}

export interface AudioVolumeState {
  volume: number;
  muted: boolean;
}

export interface RpcResult<T = unknown> {
  op: string;
  ok: boolean;
  error?: string;
  message?: string;
  amount?: number;
  data?: T;
}

export type HostEvent =
  | { type: 'state'; data: ClientState }
  | { type: 'tick'; data: SessionDto | null }
  | { type: 'apps'; data: AppItem[] }
  | { type: 'running'; data: string[] }
  | { type: 'countdown'; data: string }
  | { type: 'openStaffExit'; data: null }
  | { type: 'chat'; data: ChatMessage }
  | { type: 'posItems'; data: PosItem[] }
  | { type: 'toast'; data: { text: string; tone?: 'info' | 'warn' | 'ok' } }
  | ({ type: 'rpc' } & RpcResult);

interface NativeTopGHost {
  getInitialState(): Promise<string>;
  getInstalledApps(): Promise<string>;
  refreshApps(): Promise<string>;
  launchApp(id: string): Promise<string>;
  loginMember(user: string, pass: string): Promise<string>;
  registerMember(username: string, name: string, pass: string): Promise<string>;
  redeemTicket(code: string): Promise<string>;
  endSession(): Promise<string>;
  changePassword(user: string, oldPw: string, newPw: string): Promise<string>;
  staffExit(adminKey: string): Promise<string>;
  getPosItems(): Promise<string>;
  placeOrder(itemsJson: string, paymentMethod: string, note: string): Promise<string>;
  getAvailableStations(): Promise<string>;
  transferSession(toPc: string): Promise<string>;
  getChatHistory(): Promise<string>;
  sendChat(text: string): Promise<string>;
  getMasterVolume(): Promise<string>;
  setMasterVolume(volume: number, muted: boolean): Promise<string>;
  exitTestMode(): Promise<void>;
  notifyActivity(): Promise<void>;
}

declare global {
  interface Window {
    chrome?: {
      webview?: {
        hostObjects?: {
          topg?: NativeTopGHost;
        };
        addEventListener(type: 'message', listener: (ev: MessageEvent) => void): void;
        removeEventListener(type: 'message', listener: (ev: MessageEvent) => void): void;
      };
    };
  }
}

export function inr(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number.isFinite(val) ? val : 0);
}

const DEFAULT_STATE: ClientState = {
  view: 'locked',
  pcName: 'PC-01',
  canRegister: true,
  testMode: true,
  serverConnected: false,
  idleCountdown: '',
  statusMessage: '',
  wallpaperUrl: './assets/topg_wallpaper.png',
  logoUrl: './assets/topg_logo.png',
  session: null
};

const listeners = new Set<(ev: HostEvent) => void>();
const pendingRpc = new Map<string, Array<(res: RpcResult) => void>>();
let attached = false;

function ensureListener() {
  if (attached) return;
  const wv = window.chrome?.webview;
  if (!wv) return;
  attached = true;
  wv.addEventListener('message', (ev) => {
    try {
      const msg = (typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data) as HostEvent;
      if (!msg || !msg.type) return;
      if (msg.type === 'rpc') {
        const queue = pendingRpc.get(msg.op);
        if (queue && queue.length > 0) {
          const resolve = queue.shift()!;
          if (queue.length === 0) pendingRpc.delete(msg.op);
          resolve(msg);
        }
      }
      listeners.forEach((fn) => fn(msg));
    } catch {
      // Ignore malformed host message
    }
  });
}

function getNative(): NativeTopGHost | undefined {
  ensureListener();
  return window.chrome?.webview?.hostObjects?.topg;
}

function waitForRpc<T = unknown>(op: string, timeoutMs = 12000): Promise<RpcResult<T>> {
  return new Promise((resolve) => {
    const queue = pendingRpc.get(op) ?? [];
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      const q = pendingRpc.get(op);
      if (q) {
        const idx = q.indexOf(done);
        if (idx >= 0) q.splice(idx, 1);
      }
      resolve({ op, ok: false, error: 'Request timed out. Check counter server connection.' });
    }, timeoutMs);

    const done = (res: RpcResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(res as RpcResult<T>);
    };

    queue.push(done);
    pendingRpc.set(op, queue);
  });
}

export const topgBridge = {
  isWebView(): boolean {
    return Boolean(window.chrome?.webview?.hostObjects?.topg);
  },

  subscribe(fn: (ev: HostEvent) => void): () => void {
    ensureListener();
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },

  async getInitialState(): Promise<ClientState> {
    const host = getNative();
    if (!host) {
      const demoMode = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('demo') : null;
      if (demoMode === 'home') {
        return {
          ...DEFAULT_STATE,
          view: 'home',
          serverConnected: true,
          session: {
            token: 'demo-session',
            mode: 'Wallet',
            customer: 'shadow_op',
            tier: 'VIP',
            purchasedMinutes: 300,
            remainingMinutes: 259.25,
            elapsedMinutes: 40.75,
            amountInr: 40,
            remainingBalanceInr: 260,
            paused: false,
            lowTime: false,
            timerText: '04:19:15'
          }
        };
      }
      return { ...DEFAULT_STATE, serverConnected: true, testMode: false };
    }
    try {
      const raw = await host.getInitialState();
      return JSON.parse(raw) as ClientState;
    } catch {
      return DEFAULT_STATE;
    }
  },

  async getInstalledApps(): Promise<AppItem[]> {
    const host = getNative();
    if (!host) {
      return [
        { id: 'demo-val', title: 'VALORANT', category: 'Games', subtitle: 'Riot Games', iconDataUri: '', isRunning: true },
        { id: 'demo-cs2', title: 'Counter-Strike 2', category: 'Games', subtitle: 'Steam', iconDataUri: '', isRunning: false },
        { id: 'demo-apex', title: 'Apex Legends', category: 'Games', subtitle: 'Steam', iconDataUri: '', isRunning: false },
        { id: 'demo-gta5', title: 'Grand Theft Auto V', category: 'Games', subtitle: 'Epic Games', iconDataUri: '', isRunning: false },
        { id: 'demo-lol', title: 'League of Legends', category: 'Games', subtitle: 'Riot Games', iconDataUri: '', isRunning: false },
        { id: 'demo-fn', title: 'Fortnite', category: 'Games', subtitle: 'Epic Games', iconDataUri: '', isRunning: false },
        { id: 'demo-ghub', title: 'Logitech G HUB', category: 'Mouse & Gear', subtitle: 'Mouse & Gear', iconDataUri: '', isRunning: false },
        { id: 'demo-razer', title: 'Razer Synapse', category: 'Mouse & Gear', subtitle: 'Mouse & Gear', iconDataUri: '', isRunning: false },
        { id: 'demo-chrome', title: 'Google Chrome', category: 'Apps', subtitle: 'Browser', iconDataUri: '', isRunning: false },
        { id: 'demo-discord', title: 'Discord', category: 'Apps', subtitle: 'Voice & Chat', iconDataUri: '', isRunning: true }
      ];
    }
    try {
      const raw = await host.getInstalledApps();
      return JSON.parse(raw) as AppItem[];
    } catch {
      return [];
    }
  },

  async refreshApps(): Promise<AppItem[]> {
    const host = getNative();
    if (!host) return this.getInstalledApps();
    try {
      const raw = await host.refreshApps();
      return JSON.parse(raw) as AppItem[];
    } catch {
      return [];
    }
  },

  async launchApp(id: string): Promise<{ ok: boolean }> {
    const host = getNative();
    if (!host) return { ok: true };
    try {
      const raw = await host.launchApp(id);
      return JSON.parse(raw) as { ok: boolean };
    } catch {
      return { ok: false };
    }
  },

  async loginMember(user: string, pass: string): Promise<RpcResult> {
    const host = getNative();
    if (!host) return { op: 'loginMember', ok: false, error: 'WebView2 host bridge not active in browser preview.' };
    const pending = waitForRpc('loginMember');
    await host.loginMember(user, pass);
    return pending;
  },

  async registerMember(username: string, name: string, pass: string): Promise<RpcResult<{ username: string }>> {
    const host = getNative();
    if (!host) return { op: 'registerMember', ok: false, error: 'WebView2 host bridge not active in browser preview.' };
    const pending = waitForRpc<{ username: string }>('registerMember');
    await host.registerMember(username, name, pass);
    return pending;
  },

  async redeemTicket(code: string): Promise<RpcResult> {
    const host = getNative();
    if (!host) return { op: 'redeemTicket', ok: false, error: 'WebView2 host bridge not active in browser preview.' };
    const pending = waitForRpc('redeemTicket');
    await host.redeemTicket(code);
    return pending;
  },

  async endSession(): Promise<RpcResult> {
    const host = getNative();
    if (!host) return { op: 'endSession', ok: true, amount: 0 };
    const pending = waitForRpc('endSession');
    await host.endSession();
    return pending;
  },

  async changePassword(user: string, oldPw: string, newPw: string): Promise<RpcResult> {
    const host = getNative();
    if (!host) return { op: 'changePassword', ok: false, error: 'WebView2 host bridge not active.' };
    const pending = waitForRpc('changePassword');
    await host.changePassword(user, oldPw, newPw);
    return pending;
  },

  async staffExit(adminKey: string): Promise<RpcResult> {
    const host = getNative();
    if (!host) return { op: 'staffExit', ok: false, error: 'WebView2 host bridge not active.' };
    const pending = waitForRpc('staffExit');
    await host.staffExit(adminKey);
    return pending;
  },

  async getPosItems(): Promise<RpcResult<PosItem[]>> {
    const host = getNative();
    if (!host) {
      return {
        op: 'getPosItems',
        ok: true,
        data: [
          { id: 1, name: 'Monster Energy 350ml', category: 'Drinks', price: 125, stock: 12, active: true },
          { id: 2, name: 'Masala Maggi', category: 'Snacks', price: 60, stock: 8, active: true }
        ]
      };
    }
    const pending = waitForRpc<PosItem[]>('getPosItems');
    await host.getPosItems();
    return pending;
  },

  async placeOrder(
    items: Array<{ productId: number; qty: number }>,
    paymentMethod: string,
    note: string
  ): Promise<RpcResult> {
    const host = getNative();
    if (!host) return { op: 'placeOrder', ok: false, error: 'WebView2 host bridge not active.' };
    const pending = waitForRpc('placeOrder');
    await host.placeOrder(JSON.stringify(items), paymentMethod, note);
    return pending;
  },

  async getAvailableStations(): Promise<RpcResult<AvailableStation[]>> {
    const host = getNative();
    if (!host) {
      return {
        op: 'getAvailableStations',
        ok: true,
        data: [{ id: 2, name: 'PC-02', stationType: 'PC', ip: '192.168.1.102', online: true }]
      };
    }
    const pending = waitForRpc<AvailableStation[]>('getAvailableStations');
    await host.getAvailableStations();
    return pending;
  },

  async transferSession(toPc: string): Promise<RpcResult> {
    const host = getNative();
    if (!host) return { op: 'transferSession', ok: false, error: 'WebView2 host bridge not active.' };
    const pending = waitForRpc('transferSession');
    await host.transferSession(toPc);
    return pending;
  },

  async getChatHistory(): Promise<RpcResult<ChatMessage[]>> {
    const host = getNative();
    if (!host) return { op: 'getChatHistory', ok: true, data: [] };
    const pending = waitForRpc<ChatMessage[]>('getChatHistory');
    await host.getChatHistory();
    return pending;
  },

  async sendChat(text: string): Promise<RpcResult<ChatMessage>> {
    const host = getNative();
    if (!host) {
      return {
        op: 'sendChat',
        ok: true,
        data: { id: Date.now(), pc: 'PC-01', fromStaff: false, text, at: new Date().toISOString() }
      };
    }
    const pending = waitForRpc<ChatMessage>('sendChat');
    await host.sendChat(text);
    return pending;
  },

  async getMasterVolume(): Promise<AudioVolumeState> {
    const host = getNative();
    if (!host) return { volume: 80, muted: false };
    try {
      const raw = await host.getMasterVolume();
      return JSON.parse(raw) as AudioVolumeState;
    } catch {
      return { volume: 80, muted: false };
    }
  },

  async setMasterVolume(volume: number, muted: boolean): Promise<AudioVolumeState> {
    const host = getNative();
    if (!host) return { volume, muted };
    try {
      const raw = await host.setMasterVolume(volume, muted);
      return JSON.parse(raw) as AudioVolumeState;
    } catch {
      return { volume, muted };
    }
  },

  notifyActivity() {
    const host = getNative();
    if (host) void host.notifyActivity();
  },

  exitTestMode() {
    const host = getNative();
    if (host) void host.exitTestMode();
  }
};

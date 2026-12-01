import type { ChatMsgDto, OrderDto, ProductDto, StationDto } from '../types';
import { demoAdminApi } from './demoData';

export const DEMO_ADMIN_KEY = '__TOPG_DEMO__';

export function isStaticShowcaseHost(): boolean {
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const params = new URLSearchParams(search);
  return host.endsWith('.vercel.app') || params.get('demo') === '1';
}

export const inr = (n: number | null | undefined) =>
  '\u20B9' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const dur = (m: number | null | undefined) => {
  const mins = Math.max(0, Math.floor(m || 0));
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
};

export const timerFmt = (m: number | null | undefined) => {
  if (m == null) return '--:--';
  const sec = Math.max(0, Math.floor(m * 60));
  const hr = Math.floor(sec / 3600);
  const mn = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return (hr > 0 ? `${hr}:` : '') + String(mn).padStart(2, '0') + ':' + String(s).padStart(2, '0');
};

export const fdt = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '-';

export function parseOrderItems(itemsJson: string): string {
  try {
    const arr = JSON.parse(itemsJson) as Array<{ Qty?: number; qty?: number; Name?: string; name?: string }>;
    return arr.map((i) => `${i.Qty ?? i.qty ?? 1}x ${i.Name ?? i.name ?? ''}`).join(', ');
  } catch {
    return '';
  }
}

export function pillFor(p: StationDto): { key: 'Offline' | 'Available' | 'Paused' | 'LowTime' | 'Active'; label: string } {
  if (p.status === 'Offline') return { key: 'Offline', label: 'Offline' };
  if (p.status === 'Available') return { key: 'Available', label: 'Available' };
  if (p.status === 'Paused') return { key: 'Paused', label: 'Paused' };
  if (p.session?.remaining != null && p.session.remaining < 5) return { key: 'LowTime', label: 'Low Time <5m' };
  return { key: 'Active', label: 'Active' };
}

let audioCtx: AudioContext | null = null;
export function playOrderChime(enabled = true) {
  if (!enabled) return;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    const now = audioCtx.currentTime;
    const notes: Array<[number, number, number]> = [
      [880, 0, 0.14],
      [1174.66, 0.13, 0.22]
    ];
    for (const [freq, offset, durSec] of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + durSec);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + durSec + 0.02);
    }
  } catch {
    // ignore WebAudio restrictions prior to gesture
  }
}

export class BackendUnreachableError extends Error {
  constructor(message = 'Top G LAN server unreachable. Launch Interactive Demo to explore Counter OS.') {
    super(message);
    this.name = 'BackendUnreachableError';
  }
}

export async function adminApi<T = unknown>(
  adminKey: string,
  path: string,
  method = 'GET',
  body?: unknown,
  onUnauthorized?: () => void
): Promise<T> {
  if (adminKey === DEMO_ADMIN_KEY) {
    return demoAdminApi<T>(path, method, body);
  }

  let res: Response;
  try {
    res = await fetch('/api/admin' + path, {
      method,
      headers: {
        'X-Admin-Key': adminKey,
        'Content-Type': 'application/json'
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new BackendUnreachableError();
  }

  if (res.status === 401) {
    onUnauthorized?.();
    throw new Error('Unauthorized (wrong admin key).');
  }

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('text/html') || (res.status === 404 && !ct.includes('json'))) {
    throw new BackendUnreachableError();
  }

  const data = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    throw new Error(typeof data === 'string' && data ? data : `Request failed (${res.status})`);
  }
  return data as T;
}

export interface HubHandlers {
  onStatus: (connected: boolean) => void;
  onStationState: (station: StationDto) => void;
  onNewOrder: (order: OrderDto) => void;
  onOrderUpdated: (order: OrderDto) => void;
  onClientChat?: (msg: ChatMsgDto) => void;
  onPosItems?: (items: ProductDto[]) => void;
}

export function connectAdminHub(adminKey: string, handlers: HubHandlers): () => void {
  if (adminKey === DEMO_ADMIN_KEY) {
    handlers.onStatus(false);
    return () => {};
  }

  let ws: WebSocket | null = null;
  let retryTimer: number | null = null;
  let stopped = false;

  const connect = () => {
    if (stopped || !adminKey) return;
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    try {
      ws = new WebSocket(`${proto}${location.host}/hub?adminKey=${encodeURIComponent(adminKey)}`);
      ws.onopen = () => {
        ws?.send(JSON.stringify({ protocol: 'json', version: 1 }) + '\x1e');
        handlers.onStatus(true);
      };
      ws.onmessage = (ev) => {
        const parts = String(ev.data).split('\x1e');
        for (const part of parts) {
          if (!part) continue;
          try {
            const msg = JSON.parse(part) as { type: number; target?: string; arguments?: unknown[] };
            if (msg.type === 6) {
              ws?.send('{"type":6}\x1e');
              continue;
            }
            if (msg.type === 1 && msg.arguments?.[0]) {
              if (msg.target === 'StationState') handlers.onStationState(msg.arguments[0] as StationDto);
              else if (msg.target === 'NewOrder') handlers.onNewOrder(msg.arguments[0] as OrderDto);
              else if (msg.target === 'OrderUpdated') handlers.onOrderUpdated(msg.arguments[0] as OrderDto);
              else if (msg.target === 'ClientChat') handlers.onClientChat?.(msg.arguments[0] as ChatMsgDto);
              else if (msg.target === 'PosItems') handlers.onPosItems?.(msg.arguments[0] as ProductDto[]);
            }
          } catch {
            // ignore malformed frame
          }
        }
      };
      ws.onclose = () => {
        ws = null;
        handlers.onStatus(false);
        if (!stopped) retryTimer = window.setTimeout(connect, 3000);
      };
      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    } catch {
      handlers.onStatus(false);
      if (!stopped) retryTimer = window.setTimeout(connect, 3000);
    }
  };

  connect();
  return () => {
    stopped = true;
    if (retryTimer != null) window.clearTimeout(retryTimer);
    try {
      ws?.close();
    } catch {
      // ignore
    }
    handlers.onStatus(false);
  };
}

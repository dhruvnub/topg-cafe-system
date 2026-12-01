import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowRightLeft,
  Clock,
  Lock,
  MessageSquare,
  Pause,
  Play,
  Power,
  RotateCcw,
  Square,
  Ticket,
  Trash2,
  UtensilsCrossed,
  Wifi,
  X
} from 'lucide-react';
import type { ProductDto, StationDto, TicketDto } from '../types';
import { inr, pillFor, timerFmt } from '../lib/api';
import { DecryptedText, StatusBadge } from './ReactivePrimitives';

interface Props {
  station: StationDto | null;
  allStations: StationDto[];
  products: ProductDto[];
  syncedAt: number;
  nowMs: number;
  onClose: () => void;
  onApi: <T = unknown>(path: string, method?: string, body?: unknown) => Promise<T>;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function StationDrawer({
  station,
  allStations,
  products,
  syncedAt,
  nowMs,
  onClose,
  onApi,
  onRefresh,
  onToast
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  const [tier, setTier] = useState('WalkIn');
  const [customer, setCustomer] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [customAdd, setCustomAdd] = useState(30);
  const [transferTo, setTransferTo] = useState('');
  const [macInput, setMacInput] = useState('');
  const [msgText, setMsgText] = useState('');

  // F&B state
  const activeProds = products.filter((p) => p.active && p.stock > 0);
  const [prodId, setProdId] = useState<number>(activeProds[0]?.id ?? 0);
  const [qty, setQty] = useState(1);
  const [fnbPay, setFnbPay] = useState<'Cash' | 'UPI'>('Cash');

  // Ticket generation state
  const [tkMins, setTkMins] = useState(60);
  const [tkPay, setTkPay] = useState<'Cash' | 'UPI'>('Cash');
  const [genTicket, setGenTicket] = useState<TicketDto | null>(null);

  useEffect(() => {
    if (!station) return;
    setMacInput(station.macAddress || '');
    setGenTicket(null);
    const free = allStations.filter((x) => x.status === 'Available' && x.name !== station.name);
    setTransferTo(free[0]?.name ?? '');
    if (activeProds.length > 0 && !activeProds.some((p) => p.id === prodId)) {
      setProdId(activeProds[0].id);
    }
  }, [station?.name]);

  useEffect(() => {
    if (!station || !panelRef.current || !backdropRef.current) return;
    gsap.fromTo(backdropRef.current, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power2.out' });
    gsap.fromTo(
      panelRef.current,
      { x: 420, opacity: 0.4 },
      { x: 0, opacity: 1, duration: 0.28, ease: 'back.out(1.08)' }
    );
  }, [station?.name]);

  if (!station) return null;

  const animateClose = () => {
    if (!panelRef.current || !backdropRef.current) {
      onClose();
      return;
    }
    gsap.to(backdropRef.current, { opacity: 0, duration: 0.18, ease: 'power2.in' });
    gsap.to(panelRef.current, {
      x: 420,
      opacity: 0,
      duration: 0.2,
      ease: 'power2.in',
      onComplete: onClose
    });
  };

  const enc = encodeURIComponent(station.name);
  const pill = pillFor(station);
  const s = station.session;
  const isConsole = station.stationType === 'Console';
  const dtMin = station.status === 'Paused' ? 0 : Math.max(0, (nowMs - syncedAt) / 60000);
  const liveElapsed = s ? s.elapsed + dtMin : 0;
  const liveRem = s?.remaining != null ? Math.max(0, s.remaining - dtMin) : null;
  const freeTargets = allStations.filter((x) => x.status === 'Available' && x.name !== station.name);

  const runAction = async (fn: () => Promise<void>, successToast?: string) => {
    try {
      await fn();
      if (successToast) onToast(successToast);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed');
    }
  };

  return (
    <div
      ref={backdropRef}
      onClick={(e) => {
        if (e.target === backdropRef.current) animateClose();
      }}
      className="fixed inset-0 z-40 flex justify-end bg-black/65 backdrop-blur-[2px]"
    >
      <aside
        ref={panelRef}
        className="flex h-full w-full max-w-[440px] flex-col gap-3.5 overflow-y-auto border-l border-white/[0.08] bg-[#111318] p-5 shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2">
            <h3 className="font-mono-tabular text-xl font-extrabold text-[#F3F4F6]">{station.name}</h3>
            <StatusBadge status={station.stationType || 'PC'} />
            <StatusBadge status={pill.key} label={pill.label} />
          </div>
          <button
            onClick={animateClose}
            className="rounded-lg border border-white/10 bg-[#181B24] p-1.5 text-[#9CA3AF] hover:border-[#FF7A00]/50 hover:text-[#F3F4F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Session Live Telemetry */}
        {s ? (
          <div className="hairline rounded-xl bg-[#090A0D] p-4">
            <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
              <span>
                {s.customer} &bull; {s.tier} / {s.mode}
              </span>
              <span className="font-mono-tabular text-sm font-bold text-[#FF7A00]">{inr(s.amount)}</span>
            </div>
            <div className="mt-1.5 font-mono-tabular text-3xl font-extrabold tracking-tight text-[#F3F4F6]">
              {liveRem != null ? `${timerFmt(liveRem)} left` : `${timerFmt(liveElapsed)} used`}
            </div>
            {station.activeApp ? (
              <div className="mt-1.5 truncate text-xs text-[#FF922B]">
                Active: {station.activeApp}
                {station.activeTitle ? ` — ${station.activeTitle}` : ''}
              </div>
            ) : null}

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={() =>
                  void runAction(
                    () => onApi(`/pcs/${enc}/${station.status === 'Paused' ? 'resume' : 'pause'}`, 'POST'),
                    station.status === 'Paused' ? `${station.name} resumed` : `${station.name} paused`
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#181B24] px-3 py-2 text-xs font-bold text-[#F3F4F6] hover:border-[#FF7A00]/50"
              >
                {station.status === 'Paused' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {station.status === 'Paused' ? 'Resume' : 'Pause'}
              </button>

              <button
                onClick={() =>
                  void runAction(async () => {
                    const r = await onApi<{ amount: number }>(`/pcs/${enc}/stop`, 'POST');
                    onToast(`${station.name} stopped — Total ${inr(r.amount)}`);
                  })
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/15 px-3 py-2 text-xs font-bold text-[#F87171] hover:bg-[#EF4444]/25"
              >
                <Square className="h-3.5 w-3.5" />
                Stop &amp; Bill
              </button>
            </div>

            {s.mode === 'Fixed' ? (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={customAdd}
                  onChange={(e) => setCustomAdd(Number(e.target.value) || 30)}
                  className="w-20 rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
                />
                <button
                  onClick={() =>
                    void runAction(
                      () => onApi(`/pcs/${enc}/add-time`, 'POST', { minutes: customAdd }),
                      `+${customAdd}m added to ${station.name}`
                    )
                  }
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#181B24] px-3 py-1.5 text-xs font-bold text-[#F3F4F6] hover:border-[#FF7A00]/50"
                >
                  <Clock className="h-3.5 w-3.5 text-[#FF7A00]" />
                  Add Time (min)
                </button>
              </div>
            ) : null}

            {freeTargets.length > 0 ? (
              <div className="mt-2 flex items-center gap-2">
                <select
                  value={transferTo}
                  onChange={(e) => setTransferTo(e.target.value)}
                  className="flex-1 rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 text-xs text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
                >
                  {freeTargets.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} ({t.stationType})
                    </option>
                  ))}
                </select>
                <button
                  onClick={() =>
                    void runAction(
                      () => onApi(`/pcs/${enc}/transfer`, 'POST', { to: transferTo }),
                      `Transferred ${station.name} → ${transferTo}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181B24] px-3 py-1.5 text-xs font-bold text-[#F3F4F6] hover:border-[#FF7A00]/50"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5 text-[#FF7A00]" />
                  Transfer PC
                </button>
              </div>
            ) : null}
          </div>
        ) : station.status === 'Available' ? (
          <div className="hairline rounded-xl bg-[#090A0D] p-4">
            <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
              Start Counter Session
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#111318] px-2.5 py-2 text-xs font-semibold text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
              >
                <option value="WalkIn">WalkIn</option>
                <option value="Member">Member</option>
                <option value="VIP">VIP</option>
              </select>
              <input
                type="number"
                min={1}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value) || 60)}
                placeholder="Minutes"
                className="rounded-lg border border-white/10 bg-[#111318] px-2.5 py-2 font-mono-tabular text-xs text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
              />
            </div>
            <input
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              placeholder="Customer name (optional)"
              className="mt-2 w-full rounded-lg border border-white/10 bg-[#111318] px-2.5 py-2 text-xs text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
            />
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                onClick={() =>
                  void runAction(
                    () =>
                      onApi(`/pcs/${enc}/start`, 'POST', {
                        mode: 'Fixed',
                        minutes,
                        tier,
                        customer: customer || undefined
                      }),
                    `Started ${minutes}m timed session on ${station.name}`
                  )
                }
                className="rounded-lg bg-[#FF7A00] px-3 py-2 text-xs font-bold text-[#090A0D] hover:bg-[#FF922B]"
              >
                Start Timed ({minutes}m)
              </button>
              <button
                onClick={() =>
                  void runAction(
                    () =>
                      onApi(`/pcs/${enc}/start`, 'POST', {
                        mode: 'Open',
                        minutes: 0,
                        tier,
                        customer: customer || undefined
                      }),
                    `Opened tab on ${station.name}`
                  )
                }
                className="rounded-lg border border-white/10 bg-[#181B24] px-3 py-2 text-xs font-bold text-[#F3F4F6] hover:border-[#FF7A00]/50"
              >
                Open Tab
              </button>
            </div>
          </div>
        ) : null}

        {/* Add F&B to Seat */}
        <div className="hairline rounded-xl bg-[#090A0D] p-4">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
            <UtensilsCrossed className="h-3.5 w-3.5 text-[#FF7A00]" />
            <span>Add F&amp;B to {station.name}</span>
          </div>
          {activeProds.length === 0 ? (
            <div className="text-xs text-[#6B7280]">No in-stock inventory items.</div>
          ) : (
            <div className="flex flex-col gap-2">
              <select
                value={prodId}
                onChange={(e) => setProdId(Number(e.target.value))}
                className="rounded-lg border border-white/10 bg-[#111318] px-2.5 py-2 text-xs text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
              >
                {activeProds.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({inr(p.price)} &bull; {p.stock} left)
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F3F4F6]"
                />
                <select
                  value={fnbPay}
                  onChange={(e) => setFnbPay(e.target.value as 'Cash' | 'UPI')}
                  className="rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 text-xs text-[#F3F4F6]"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                </select>
                <button
                  onClick={() =>
                    void runAction(
                      () =>
                        onApi('/orders', 'POST', {
                          stationName: station.name,
                          items: [{ productId: prodId, qty }],
                          paymentMethod: fnbPay,
                          note: 'Counter drawer'
                        }),
                      `Added F&B order for ${station.name}`
                    )
                  }
                  className="flex-1 rounded-lg bg-[#FF7A00] px-3 py-1.5 text-xs font-bold text-[#090A0D] hover:bg-[#FF922B]"
                >
                  Add F&amp;B
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Generate 6-Digit Ticket */}
        <div className="hairline rounded-xl bg-[#090A0D] p-4">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
            <Ticket className="h-3.5 w-3.5 text-[#FF7A00]" />
            <span>Generate 6-Digit Ticket</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              value={tkMins}
              onChange={(e) => setTkMins(Math.max(1, Number(e.target.value) || 60))}
              className="w-20 rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F3F4F6]"
            />
            <select
              value={tkPay}
              onChange={(e) => setTkPay(e.target.value as 'Cash' | 'UPI')}
              className="rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 text-xs text-[#F3F4F6]"
            >
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
            </select>
            <button
              onClick={() =>
                void runAction(async () => {
                  const res = await onApi<{ tickets: TicketDto[] }>('/tickets', 'POST', {
                    minutes: tkMins,
                    amountInr: null,
                    count: 1,
                    paymentMethod: tkPay
                  });
                  const tk = res.tickets[0];
                  setGenTicket(tk);
                  void navigator.clipboard?.writeText(tk.code);
                  onToast(`Voucher ${tk.code} generated`);
                })
              }
              className="flex-1 rounded-lg bg-[#FF7A00] px-3 py-1.5 text-xs font-bold text-[#090A0D] hover:bg-[#FF922B]"
            >
              Generate
            </button>
          </div>
          {genTicket ? (
            <div className="mt-2.5 flex items-center justify-between rounded-lg border border-[#FF7A00]/40 bg-[#FF7A00]/10 px-3 py-2">
              <span className="text-lg font-extrabold tracking-widest text-[#FF7A00]">
                <DecryptedText text={genTicket.code} />
              </span>
              <span className="font-mono-tabular text-xs text-[#9CA3AF]">
                {genTicket.minutes}m &bull; {inr(genTicket.amountInr)}
              </span>
            </div>
          ) : null}
        </div>

        {/* PC Power & Remote Commands */}
        {!isConsole ? (
          <div className="hairline rounded-xl bg-[#090A0D] p-4">
            <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
              <span className="inline-flex items-center gap-1.5">
                <Wifi className="h-3.5 w-3.5 text-[#FF7A00]" />
                Wake / Restart / Lock
              </span>
              <span className="font-mono-tabular text-[11px] text-[#6B7280]">{station.ip || 'No IP'}</span>
            </div>

            <div className="mb-2.5 flex items-center gap-2">
              <input
                value={macInput}
                onChange={(e) => setMacInput(e.target.value)}
                placeholder="MAC AA:BB:CC:DD:EE:FF"
                className="flex-1 rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F3F4F6]"
              />
              <button
                onClick={() =>
                  void runAction(async () => {
                    await onApi(`/pcs/${enc}/mac`, 'POST', { macAddress: macInput });
                    await onApi(`/pcs/${enc}/command`, 'POST', { command: 'Wake' });
                  }, `Wake-on-LAN sent to ${station.name}`)
                }
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#181B24] px-3 py-1.5 text-xs font-bold text-[#F3F4F6] hover:border-[#FF7A00]/50"
              >
                <Power className="h-3.5 w-3.5 text-[#10B981]" />
                Wake
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() =>
                  void runAction(
                    () => onApi(`/pcs/${enc}/command`, 'POST', { command: 'Restart' }),
                    `Restart sent to ${station.name}`
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#181B24] px-3 py-2 text-xs font-bold text-[#F3F4F6] hover:border-[#FF7A00]/50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restart
              </button>
              <button
                onClick={() =>
                  void runAction(
                    () => onApi(`/pcs/${enc}/command`, 'POST', { command: 'Lock' }),
                    `Lock sent to ${station.name}`
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#181B24] px-3 py-2 text-xs font-bold text-[#F3F4F6] hover:border-[#FF7A00]/50"
              >
                <Lock className="h-3.5 w-3.5" />
                Lock
              </button>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <input
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder="Popup message to player..."
                className="flex-1 rounded-lg border border-white/10 bg-[#111318] px-2.5 py-1.5 text-xs text-[#F3F4F6]"
              />
              <button
                onClick={() => {
                  if (!msgText.trim()) return;
                  void runAction(async () => {
                    await onApi(`/pcs/${enc}/command`, 'POST', { command: 'Message', text: msgText });
                    setMsgText('');
                  }, `Message sent to ${station.name}`);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#181B24] px-3 py-1.5 text-xs font-bold text-[#F3F4F6] hover:border-[#FF7A00]/50"
              >
                <MessageSquare className="h-3.5 w-3.5 text-[#FF7A00]" />
                Send
              </button>
            </div>
          </div>
        ) : null}

        {!s ? (
          <button
            onClick={() =>
              void runAction(async () => {
                await onApi(`/pcs/${enc}`, 'DELETE');
                animateClose();
              }, `Removed ${station.name}`)
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/10 px-3 py-2 text-xs font-bold text-[#F87171] hover:bg-[#EF4444]/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove Station
          </button>
        ) : null}
      </aside>
    </div>
  );
}

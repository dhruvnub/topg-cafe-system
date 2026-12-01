import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowRightLeft,
  CheckCircle2,
  KeyRound,
  MessageSquare,
  Minus,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  UtensilsCrossed,
  X
} from 'lucide-react';
import {
  AvailableStation,
  ChatMessage,
  ClientState,
  inr,
  PosItem,
  topgBridge
} from '../bridge';

export function SnacksOrderDrawer({
  open,
  state,
  items,
  onItemsChange,
  onClose
}: {
  open: boolean;
  state: ClientState;
  items: PosItem[];
  onItemsChange: (items: PosItem[]) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [cart, setCart] = useState<Record<number, number>>({});
  const [payMethod, setPayMethod] = useState<'Cash' | 'UPI' | 'Wallet'>('Cash');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const canWallet = state.session?.mode === 'Wallet' || (state.session?.tier !== 'WalkIn' && Boolean(state.session?.customer));

  const loadMenu = async () => {
    setLoading(true);
    setFeedback(null);
    const res = await topgBridge.getPosItems();
    setLoading(false);
    if (res.ok && Array.isArray(res.data)) {
      onItemsChange(res.data.filter((x) => x.active));
    } else {
      setFeedback({ ok: false, text: res.error || 'Could not load POS inventory.' });
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadMenu();
    if (panelRef.current) {
      gsap.fromTo(panelRef.current, { x: 420, opacity: 0.4 }, { x: 0, opacity: 1, duration: 0.25, ease: 'power3.out' });
    }
  }, [open]);

  // Clamp cart automatically if live inventory updates arrive while drawer is open
  useEffect(() => {
    setCart((prev) => {
      let changed = false;
      const next: Record<number, number> = {};
      for (const [idStr, qty] of Object.entries(prev)) {
        const id = Number(idStr);
        const live = items.find((x) => x.id === id && x.active);
        if (!live || live.stock <= 0) {
          changed = true;
          continue;
        }
        const clamped = Math.min(qty, live.stock);
        if (clamped !== qty) changed = true;
        if (clamped > 0) next[id] = clamped;
      }
      return changed ? next : prev;
    });
  }, [items]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(items.filter((x) => x.active && x.category).map((x) => x.category))).sort();
    return ['All', ...cats];
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (it) =>
        it.active &&
        (catFilter === 'All' || it.category === catFilter) &&
        (!q || it.name.toLowerCase().includes(q) || it.category.toLowerCase().includes(q))
    );
  }, [items, catFilter, search]);

  const cartLines = useMemo(() => {
    return Object.entries(cart)
      .map(([idStr, qty]) => {
        const item = items.find((x) => x.id === Number(idStr));
        return item && qty > 0 ? { item, qty } : null;
      })
      .filter((x): x is { item: PosItem; qty: number } => Boolean(x));
  }, [cart, items]);

  const total = cartLines.reduce((sum, l) => sum + l.item.price * l.qty, 0);

  const adjustQty = (id: number, delta: number, maxStock: number) => {
    setCart((prev) => {
      const next = Math.max(0, Math.min(maxStock, (prev[id] ?? 0) + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartLines.length === 0) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await topgBridge.placeOrder(
      cartLines.map((l) => ({ productId: l.item.id, qty: l.qty })),
      payMethod,
      note.trim()
    );
    setSubmitting(false);
    if (res.ok) {
      setCart({});
      setNote('');
      setFeedback({ ok: true, text: res.message || 'Order sent to counter!' });
      void loadMenu();
    } else {
      setFeedback({ ok: false, text: res.error || 'Could not place order.' });
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        ref={panelRef}
        className="flex h-full w-full max-w-[440px] flex-col border-l border-white/[0.08] bg-[#111318] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FF7A00]/35 bg-[#FF7A00]/15 text-[#FF7A00]">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-wide text-[#F3F4F6]">ORDER SNACKS &amp; DRINKS</h2>
              <p className="text-[11px] text-neutral-400">Deliver directly to {state.pcName}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadMenu()}
              className="cursor-pointer rounded-lg border border-white/10 bg-[#181B24] p-1.5 text-neutral-400 hover:text-[#FF7A00]"
              title="Refresh menu"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-white/10 bg-[#181B24] p-1.5 text-neutral-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5 border-b border-white/[0.06] px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search drinks, energy drinks, snacks..."
              className="h-9 w-full rounded-lg border border-[#222632] bg-[#090A0D] pr-3 pl-8 text-xs text-[#F3F4F6] placeholder-neutral-500 outline-none focus:border-[#FF7A00]"
            />
          </div>
          {categories.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    catFilter === cat
                      ? 'border-[#FF7A00] bg-[#FF7A00] text-[#090A0D]'
                      : 'border-white/10 bg-[#090A0D] text-neutral-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {loading && items.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-500">Loading menu...</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-500">No items available right now.</div>
          ) : (
            filtered.map((item) => {
              const q = cart[item.id] ?? 0;
              const inStock = item.stock > 0;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                    !inStock
                      ? 'border-white/[0.04] bg-[#090A0D]/60 opacity-60'
                      : q > 0
                        ? 'border-[#FF7A00]/50 bg-[#FF7A00]/[0.06]'
                        : 'border-white/[0.07] bg-[#090A0D]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-[#F3F4F6]">{item.name}</div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-neutral-400">
                      <span className="font-mono-tabular font-bold text-[#FF7A00]">{inr(item.price)}</span>
                      <span>&bull;</span>
                      {inStock ? (
                        <span>{item.stock} in stock</span>
                      ) : (
                        <span className="font-semibold text-red-400">Out of stock</span>
                      )}
                      {item.category ? (
                        <>
                          <span>&bull;</span>
                          <span className="text-neutral-500">{item.category}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => adjustQty(item.id, -1, item.stock)}
                      disabled={q === 0}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#181B24] text-neutral-300 hover:border-[#FF7A00]/50 disabled:opacity-35"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono-tabular w-5 text-center text-xs font-bold text-[#F3F4F6]">{q}</span>
                    <button
                      type="button"
                      onClick={() => adjustQty(item.id, 1, item.stock)}
                      disabled={!inStock || q >= item.stock}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#FF7A00]/40 bg-[#FF7A00]/15 text-[#FF7A00] hover:bg-[#FF7A00] hover:text-[#090A0D] disabled:opacity-35"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 border-t border-white/[0.08] bg-[#0B0D12] p-5">
          {feedback && (
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                feedback.ok
                  ? 'border-[#10B981]/35 bg-[#10B981]/10 text-[#10B981]'
                  : 'border-[#EF4444]/35 bg-[#EF4444]/10 text-[#F87171]'
              }`}
            >
              {feedback.ok && <CheckCircle2 className="h-4 w-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            {(['Cash', 'UPI', 'Wallet'] as const).map((m) => {
              const disabled = m === 'Wallet' && !canWallet;
              const active = payMethod === m;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={disabled}
                  onClick={() => setPayMethod(m)}
                  className={`cursor-pointer rounded-lg border py-1.5 text-xs font-bold transition ${
                    active
                      ? 'border-[#FF7A00] bg-[#FF7A00]/15 text-[#FF7A00]'
                      : 'border-white/10 bg-[#111318] text-neutral-400 hover:text-white'
                  } disabled:cursor-not-allowed disabled:opacity-35`}
                >
                  {m}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Delivery note (e.g. Extra ice, no spicy)"
            className="h-9 w-full rounded-lg border border-[#222632] bg-[#111318] px-3 text-xs text-[#F3F4F6] placeholder-neutral-500 outline-none focus:border-[#FF7A00]"
          />

          <div className="flex items-center justify-between text-xs">
            <span className="text-neutral-400">
              {cartLines.reduce((s, l) => s + l.qty, 0)} items selected
            </span>
            <span className="font-mono-tabular text-base font-extrabold text-[#FF7A00]">
              Total: {inr(total)}
            </span>
          </div>

          <button
            type="submit"
            disabled={cartLines.length === 0 || submitting}
            className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF7A00] text-xs font-extrabold tracking-wide text-[#090A0D] transition hover:bg-[#FF922B] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>{submitting ? 'SENDING ORDER...' : `SEND ORDER (${inr(total)})`}</span>
          </button>
        </form>
      </aside>
    </div>
  );
}

export function SwitchPcModal({
  open,
  state,
  onClose
}: {
  open: boolean;
  state: ClientState;
  onClose: () => void;
}) {
  const [stations, setStations] = useState<AvailableStation[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyPc, setBusyPc] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadAvailable = async () => {
    setLoading(true);
    setError('');
    const res = await topgBridge.getAvailableStations();
    setLoading(false);
    if (res.ok && Array.isArray(res.data)) {
      setStations(res.data);
    } else {
      setError(res.error || 'Could not fetch available PCs.');
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadAvailable();
  }, [open]);

  const handleTransfer = async (toPc: string) => {
    setBusyPc(toPc);
    setError('');
    const res = await topgBridge.transferSession(toPc);
    setBusyPc(null);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error || 'Failed to transfer session.');
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[#222632] bg-[#111318] p-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FF7A00]/35 bg-[#FF7A00]/15 text-[#FF7A00]">
              <ArrowRightLeft className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-[#F3F4F6]">SWITCH PC STATION</h2>
              <p className="text-[11px] text-neutral-400">
                Move remaining time, balance &amp; active snack orders from {state.pcName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-white/10 bg-[#181B24] p-1.5 text-neutral-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#F87171]">
            {error}
          </div>
        )}

        <div className="max-h-72 space-y-2 overflow-y-auto py-1">
          {loading ? (
            <div className="py-8 text-center text-xs text-neutral-500">Scanning free stations...</div>
          ) : stations.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#090A0D] p-5 text-center text-xs text-neutral-400">
              No other online PCs are currently available. Ask counter staff for help.
            </div>
          ) : (
            stations.map((pc) => (
              <div
                key={pc.name}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-[#090A0D] px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <Monitor className="h-4 w-4 text-[#10B981]" />
                  <div>
                    <div className="font-mono-tabular text-sm font-bold text-[#F3F4F6]">{pc.name}</div>
                    <div className="text-[11px] text-[#10B981]">Online &bull; Ready</div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyPc !== null}
                  onClick={() => void handleTransfer(pc.name)}
                  className="cursor-pointer rounded-lg bg-[#FF7A00] px-3.5 py-1.5 text-xs font-extrabold text-[#090A0D] transition hover:bg-[#FF922B] disabled:opacity-50"
                >
                  {busyPc === pc.name ? 'Moving...' : `Move to ${pc.name}`}
                </button>
              </div>
            ))
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3 text-[11px] text-neutral-500">
          <span>{state.pcName} will automatically lock &amp; reset once moved.</span>
          <button
            type="button"
            onClick={() => void loadAvailable()}
            className="cursor-pointer font-semibold text-[#FF7A00] hover:text-[#FF922B]"
          >
            Refresh
          </button>
        </div>
      </div>
    </div>
  );
}

export function CounterChatDrawer({
  open,
  state,
  messages,
  onAppendMessage,
  onReplaceMessages,
  onClose
}: {
  open: boolean;
  state: ClientState;
  messages: ChatMessage[];
  onAppendMessage: (msg: ChatMessage) => void;
  onReplaceMessages: (msgs: ChatMessage[]) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    void topgBridge.getChatHistory().then((res) => {
      if (res.ok && Array.isArray(res.data)) {
        onReplaceMessages(res.data);
      }
    });
    if (panelRef.current) {
      gsap.fromTo(panelRef.current, { x: 400, opacity: 0.4 }, { x: 0, opacity: 1, duration: 0.24, ease: 'power3.out' });
    }
  }, [open]);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    setText('');
    const res = await topgBridge.sendChat(clean);
    setSending(false);
    if (res.ok && res.data) {
      onAppendMessage(res.data);
    } else {
      onAppendMessage({
        id: Date.now(),
        pc: state.pcName,
        fromStaff: false,
        text: clean,
        at: new Date().toISOString()
      });
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        ref={panelRef}
        className="flex h-full w-full max-w-[380px] flex-col border-l border-white/[0.08] bg-[#111318] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FF7A00]/35 bg-[#FF7A00]/15 text-[#FF7A00]">
              <MessageSquare className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-wide text-[#F3F4F6]">COUNTER CHAT</h2>
              <p className="text-[11px] text-neutral-400">Live desk support &bull; {state.pcName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-white/10 bg-[#181B24] p-1.5 text-neutral-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-500">
              Need help, headphones, or extra time? Send a message to the counter desk.
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex ${m.fromStaff ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={`max-w-[82%] rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                    m.fromStaff
                      ? 'border border-white/10 bg-[#181B24] text-[#F3F4F6]'
                      : 'bg-[#FF7A00] font-semibold text-[#090A0D]'
                  }`}
                >
                  <div className={`mb-0.5 text-[10px] font-bold uppercase ${m.fromStaff ? 'text-[#FF7A00]' : 'text-black/70'}`}>
                    {m.fromStaff ? 'Counter Staff' : 'You'}
                  </div>
                  <div>{m.text}</div>
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={handleSend} className="flex gap-2 border-t border-white/[0.08] bg-[#0B0D12] p-4">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Message counter..."
            className="h-10 flex-1 rounded-lg border border-[#222632] bg-[#111318] px-3 text-xs text-[#F3F4F6] placeholder-neutral-500 outline-none focus:border-[#FF7A00]"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-[#FF7A00] px-3.5 text-xs font-extrabold text-[#090A0D] hover:bg-[#FF922B] disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Send</span>
          </button>
        </form>
      </aside>
    </div>
  );
}

export function ChangePasswordModal({
  open,
  username,
  onClose
}: {
  open: boolean;
  username: string;
  onClose: () => void;
}) {
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPw || !newPw) {
      setMsg({ ok: false, text: 'Enter old and new password.' });
      return;
    }
    if (newPw !== confirmPw) {
      setMsg({ ok: false, text: 'New passwords do not match.' });
      return;
    }
    setBusy(true);
    const res = await topgBridge.changePassword(username, oldPw, newPw);
    setBusy(false);
    if (res.ok) {
      setOldPw('');
      setNewPw('');
      setConfirmPw('');
      setMsg({ ok: true, text: res.message || 'Password updated.' });
    } else {
      setMsg({ ok: false, text: res.error || 'Could not change password.' });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-[#222632] bg-[#111318] p-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#FF7A00]" />
            <h2 className="text-sm font-extrabold text-[#F3F4F6]">Change Password ({username})</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-white/10 bg-[#181B24] p-1 text-neutral-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <input
            type="password"
            value={oldPw}
            onChange={(e) => setOldPw(e.target.value)}
            placeholder="Current password"
            autoFocus
            className="h-10 w-full rounded-lg border border-[#222632] bg-[#090A0D] px-3 text-xs text-[#F3F4F6] outline-none focus:border-[#FF7A00]"
          />
          <input
            type="password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            placeholder="New password (min 4 chars)"
            className="h-10 w-full rounded-lg border border-[#222632] bg-[#090A0D] px-3 text-xs text-[#F3F4F6] outline-none focus:border-[#FF7A00]"
          />
          <input
            type="password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            placeholder="Confirm new password"
            className="h-10 w-full rounded-lg border border-[#222632] bg-[#090A0D] px-3 text-xs text-[#F3F4F6] outline-none focus:border-[#FF7A00]"
          />
          {msg && (
            <div className={`text-xs font-semibold ${msg.ok ? 'text-[#10B981]' : 'text-[#FF7A00]'}`}>
              {msg.text}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-white/10 px-3.5 py-2 text-xs text-neutral-300 hover:bg-white/5"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={busy}
              className="cursor-pointer rounded-lg bg-[#FF7A00] px-4 py-2 text-xs font-extrabold text-[#090A0D] hover:bg-[#FF922B]"
            >
              {busy ? 'Saving...' : 'Save Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

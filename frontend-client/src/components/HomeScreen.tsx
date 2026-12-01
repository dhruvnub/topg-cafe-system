import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowRightLeft,
  ChevronDown,
  Gamepad2,
  KeyRound,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Mouse,
  Play,
  RefreshCw,
  Search,
  Terminal,
  UserCog,
  UtensilsCrossed,
  Volume2,
  VolumeX
} from 'lucide-react';
import { AppItem, ChatMessage, ClientState, PosItem, topgBridge } from '../bridge';
import { CountUpCurrency, DecryptedText, DotGridAurora, Magnet, SpotlightCard } from './Primitives';
import {
  ChangePasswordModal,
  CounterChatDrawer,
  SnacksOrderDrawer,
  SwitchPcModal
} from './HomeDrawers';

const CATEGORIES = ['Games', 'Apps', 'Mouse & Gear', 'All'] as const;
type CategoryFilter = (typeof CATEGORIES)[number];

export function HomeScreen({
  state,
  apps,
  onAppsChange,
  posItems,
  onPosItemsChange,
  chatMessages,
  unreadChat,
  onOpenChat,
  onAppendChat,
  onReplaceChat
}: {
  state: ClientState;
  apps: AppItem[];
  onAppsChange: (items: AppItem[]) => void;
  posItems: PosItem[];
  onPosItemsChange: (items: PosItem[]) => void;
  chatMessages: ChatMessage[];
  unreadChat: number;
  onOpenChat: () => void;
  onAppendChat: (msg: ChatMessage) => void;
  onReplaceChat: (msgs: ChatMessage[]) => void;
}) {
  // Land immediately on Games tab right after login
  const [category, setCategory] = useState<CategoryFilter>('Games');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);

  // Header drawers & controls
  const [snacksOpen, setSnacksOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [volState, setVolState] = useState({ volume: 80, muted: false });

  const gridRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const session = state.session;

  useEffect(() => {
    setCategory('Games');
  }, [session?.token]);

  useEffect(() => {
    if (chatOpen && unreadChat > 0) onOpenChat();
  }, [chatOpen, unreadChat, onOpenChat]);

  useEffect(() => {
    if (!accountOpen) return;
    void topgBridge.getMasterVolume().then(setVolState);
    const onDocClick = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [accountOpen]);

  const counts = useMemo(() => {
    return {
      All: apps.length,
      Games: apps.filter((a) => a.category === 'Games').length,
      Apps: apps.filter((a) => a.category === 'Apps').length,
      'Mouse & Gear': apps.filter((a) => a.category === 'Mouse & Gear').length
    };
  }, [apps]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((a) => {
      if (category !== 'All' && a.category !== category) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [apps, category, search]);

  useEffect(() => {
    if (!gridRef.current) return;
    const cards = gridRef.current.querySelectorAll('.app-tile');
    if (cards.length === 0) return;
    gsap.fromTo(
      cards,
      { opacity: 0, y: 14, scale: 0.98 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.3,
        stagger: { amount: 0.22, from: 'start' },
        ease: 'power3.out',
        clearProps: 'transform'
      }
    );
  }, [category, search, apps.length]);

  const handleRefresh = async () => {
    setRefreshing(true);
    const updated = await topgBridge.refreshApps();
    onAppsChange(updated);
    setRefreshing(false);
  };

  const handleLaunch = async (id: string) => {
    await topgBridge.launchApp(id);
  };

  const handleEndSession = async () => {
    setEnding(true);
    await topgBridge.endSession();
    setEnding(false);
    setConfirmEnd(false);
  };

  const handleVolumeChange = async (val: number, muted = false) => {
    setVolState({ volume: val, muted });
    const next = await topgBridge.setMasterVolume(val, muted);
    setVolState(next);
  };

  const timerColor = session?.paused
    ? 'text-amber-400'
    : session?.lowTime
      ? 'text-[#FF7A00]'
      : 'text-[#10B981]';

  const pillBadge = session?.paused
    ? { label: 'PAUSED', cls: 'border-amber-400/30 bg-amber-400/15 text-amber-300' }
    : session?.lowTime
      ? { label: 'LOW TIME', cls: 'border-[#FF7A00]/40 bg-[#FF7A00]/15 text-[#FF922B]' }
      : { label: 'ACTIVE', cls: 'border-[#10B981]/30 bg-[#10B981]/15 text-[#10B981]' };

  const canChangePassword = session?.mode === 'Wallet' || (session?.tier && session.tier !== 'WalkIn');

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#090A0D] text-[#F3F4F6]">
      <DotGridAurora className="opacity-50" />

      {/* Top Status & Action Header */}
      <header className="relative z-30 flex shrink-0 items-center justify-between gap-2.5 border-b border-white/[0.07] bg-[#0D0F14]/95 px-4 py-2.5 backdrop-blur-md">
        {/* Left: Brand, Station & Player */}
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={state.logoUrl || './assets/topg_logo.png'}
            alt="Top G"
            className="h-8 w-8 shrink-0 rounded-lg object-contain"
          />
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="hidden text-xs font-extrabold tracking-wider text-[#F3F4F6] xl:inline">TOP G</span>
            <span className="shrink-0 rounded-md border border-[#FF7A00]/35 bg-[#FF7A00]/12 px-2 py-0.5 text-[11px] font-bold text-[#FF7A00]">
              <DecryptedText text={state.pcName} speed={22} />
            </span>
            <span className="text-neutral-600">&bull;</span>
            <span className="max-w-[110px] truncate text-xs font-semibold text-neutral-200">
              {session?.customer || 'Player'}
            </span>
            {session?.tier && (
              <span className="shrink-0 rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-neutral-400">
                {session.tier === 'WalkIn' && session.mode === 'Fixed' ? 'Ticket' : session.tier}
              </span>
            )}
          </div>
        </div>

        {/* Center Telemetry Strip: Countdown Timer + Used ₹ + Remaining ₹ */}
        <div className="flex shrink-0 items-center gap-3 rounded-xl border border-white/[0.08] bg-[#111318] px-3 py-1.5">
          <div className="flex items-center gap-2">
            <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${pillBadge.cls}`}>
              {pillBadge.label}
            </span>
            <span className={`font-mono-tabular text-base font-extrabold tracking-wide ${timerColor}`}>
              {session?.timerText || '--:--:--'}
            </span>
          </div>

          <div className="h-4 w-px bg-white/10" />

          <div className="flex items-baseline gap-1">
            <span className="text-[10px] font-semibold tracking-wider text-neutral-400 uppercase">Used:</span>
            <CountUpCurrency
              value={session?.amountInr ?? 0}
              className="text-xs font-bold text-[#FF7A00]"
            />
          </div>

          <div className="h-4 w-px bg-white/10" />

          <div className="flex items-baseline gap-1">
            <span className="text-[10px] font-semibold tracking-wider text-neutral-400 uppercase">Rem:</span>
            {session?.remainingBalanceInr != null ? (
              <CountUpCurrency
                value={session.remainingBalanceInr}
                className="text-xs font-bold text-[#10B981]"
              />
            ) : (
              <span className="font-mono-tabular text-xs font-semibold text-neutral-400">Open</span>
            )}
          </div>
        </div>

        {/* Right Quick Action Strip */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSnacksOpen(true)}
            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#111318] px-2.5 text-[11px] font-bold text-[#F3F4F6] transition hover:border-[#FF7A00]/60 hover:text-[#FF7A00]"
          >
            <UtensilsCrossed className="h-3.5 w-3.5 text-[#FF7A00]" />
            <span>Order Snacks</span>
          </button>

          <button
            type="button"
            onClick={() => setSwitchOpen(true)}
            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#111318] px-2.5 text-[11px] font-bold text-[#F3F4F6] transition hover:border-[#FF7A00]/60 hover:text-[#FF7A00]"
          >
            <ArrowRightLeft className="h-3.5 w-3.5 text-[#FF7A00]" />
            <span>Switch PC</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setChatOpen(true);
              onOpenChat();
            }}
            className="relative flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#111318] px-2.5 text-[11px] font-bold text-[#F3F4F6] transition hover:border-[#FF7A00]/60 hover:text-[#FF7A00]"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#FF7A00]" />
            <span>Chat</span>
            {unreadChat > 0 && (
              <span className="absolute -top-1 -right-1 flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FF7A00] opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-[#FF7A00]" />
              </span>
            )}
          </button>

          {/* Compact Account Dropdown (Master Volume + Change Password) */}
          <div ref={accountRef} className="relative">
            <button
              type="button"
              onClick={() => setAccountOpen((v) => !v)}
              className="flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-[#111318] px-2.5 text-[11px] font-bold text-[#F3F4F6] transition hover:border-[#FF7A00]/60"
            >
              <UserCog className="h-3.5 w-3.5 text-neutral-300" />
              <span>Account</span>
              <ChevronDown className="h-3 w-3 text-neutral-400" />
            </button>

            {accountOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl border border-[#222632] bg-[#111318] p-4 shadow-2xl">
                <div className="mb-3">
                  <div className="mb-2 flex items-center justify-between text-xs font-bold text-neutral-300">
                    <span className="flex items-center gap-1.5">
                      {volState.muted || volState.volume === 0 ? (
                        <VolumeX className="h-3.5 w-3.5 text-[#FF7A00]" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5 text-[#FF7A00]" />
                      )}
                      Master Volume
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleVolumeChange(volState.volume, !volState.muted)}
                      className="font-mono-tabular cursor-pointer text-[11px] font-bold text-[#FF7A00]"
                    >
                      {volState.muted ? 'MUTED' : `${volState.volume}%`}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={volState.muted ? 0 : volState.volume}
                    onChange={(e) => void handleVolumeChange(Number(e.target.value), false)}
                    className="h-1.5 w-full cursor-pointer accent-[#FF7A00]"
                  />
                </div>

                <div className="border-t border-white/[0.08] pt-2.5">
                  <button
                    type="button"
                    disabled={!canChangePassword}
                    onClick={() => {
                      setAccountOpen(false);
                      setChangePwOpen(true);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-xs font-semibold text-[#F3F4F6] transition hover:border-[#FF7A00]/50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-[#FF7A00]" />
                    <span>{canChangePassword ? 'Change Password' : 'Password (Ticket N/A)'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <Magnet>
            <button
              type="button"
              onClick={() => setConfirmEnd(true)}
              className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#FF7A00]/40 bg-[#FF7A00]/15 px-2.5 text-[11px] font-bold text-[#FF7A00] transition hover:bg-[#FF7A00] hover:text-[#090A0D]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>End Session</span>
            </button>
          </Magnet>
        </div>
      </header>

      {/* Filter Pills + Search */}
      <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 pt-4 pb-3">
        <div className="flex items-center gap-2">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            const Icon =
              cat === 'Games' ? Gamepad2 : cat === 'Mouse & Gear' ? Mouse : cat === 'Apps' ? Terminal : LayoutGrid;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-[#FF7A00] bg-[#FF7A00] text-[#090A0D]'
                    : 'border-white/10 bg-[#111318] text-neutral-300 hover:border-[#FF7A00]/45 hover:text-[#F3F4F6]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{cat}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    active ? 'bg-black/20 text-[#090A0D]' : 'bg-white/5 text-neutral-400'
                  }`}
                >
                  {counts[cat]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search games, apps, or gear..."
              className="h-8 w-56 rounded-lg border border-[#222632] bg-[#111318] pr-3 pl-8 text-xs text-[#F3F4F6] placeholder-neutral-500 outline-none transition focus:border-[#FF7A00]"
            />
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            title="Rescan installed apps"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#222632] bg-[#111318] text-neutral-300 transition hover:border-[#FF7A00]/50 hover:text-[#FF7A00]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Responsive Discovered Apps Grid */}
      <main className="relative z-10 flex-1 overflow-y-auto px-6 pt-1 pb-6">
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-2 text-sm font-semibold text-neutral-300">No matching {category} items found</div>
            <div className="text-xs text-neutral-500">
              Try switching to All or click the refresh icon to rescan installed software.
            </div>
          </div>
        ) : (
          <div
            ref={gridRef}
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
          >
            {filtered.map((app) => (
              <SpotlightCard
                key={app.id}
                onClick={() => handleLaunch(app.id)}
                className="app-tile group flex cursor-pointer flex-col justify-between rounded-2xl bg-[#111318] p-4 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(0,0,0,0.45)]"
              >
                <div className="relative z-10">
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#090A0D] p-1.5">
                      {app.iconDataUri ? (
                        <img
                          src={app.iconDataUri}
                          alt={app.title}
                          className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
                        />
                      ) : (
                        <span className="text-lg font-extrabold text-[#FF7A00]">
                          {app.title.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>

                    <span
                      title={app.isRunning ? 'Running' : 'Ready'}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        app.isRunning
                          ? 'border-[#10B981]/35 bg-[#10B981]/15 text-[#10B981]'
                          : 'border-white/10 bg-white/[0.03] text-neutral-400'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          app.isRunning ? 'bg-[#10B981]' : 'bg-neutral-500'
                        }`}
                      />
                      {app.isRunning ? 'Running' : 'Ready'}
                    </span>
                  </div>

                  <div className="line-clamp-2 text-sm font-bold leading-snug text-[#F3F4F6] group-hover:text-white">
                    {app.title}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-neutral-400">{app.subtitle || app.category}</div>
                </div>

                <div className="relative z-10 mt-4 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11px] font-semibold text-neutral-400 group-hover:text-[#FF7A00]">
                  <span>{app.category}</span>
                  <span className="inline-flex items-center gap-1">
                    <Play className="h-3 w-3 fill-current" />
                    Launch
                  </span>
                </div>
              </SpotlightCard>
            ))}
          </div>
        )}
      </main>

      {/* Slim Footer Hint */}
      <footer className="relative z-10 flex shrink-0 items-center justify-between border-t border-white/[0.06] bg-[#0B0D12] px-6 py-2 text-[11px] text-neutral-500">
        <span>Launching a game minimizes Top G for full FPS. Press F9 or click the tray icon anytime to return.</span>
        <span className="font-mono-tabular text-neutral-400">{state.pcName}</span>
      </footer>

      {/* Self-Service Drawers & Modals */}
      <SnacksOrderDrawer
        open={snacksOpen}
        state={state}
        items={posItems}
        onItemsChange={onPosItemsChange}
        onClose={() => setSnacksOpen(false)}
      />
      <SwitchPcModal open={switchOpen} state={state} onClose={() => setSwitchOpen(false)} />
      <CounterChatDrawer
        open={chatOpen}
        state={state}
        messages={chatMessages}
        onAppendMessage={onAppendChat}
        onReplaceMessages={onReplaceChat}
        onClose={() => setChatOpen(false)}
      />
      <ChangePasswordModal
        open={changePwOpen}
        username={session?.customer || ''}
        onClose={() => setChangePwOpen(false)}
      />

      {/* Confirm End Session Modal */}
      {confirmEnd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[#222632] bg-[#111318] p-6 shadow-2xl">
            <h2 className="mb-1 text-base font-bold text-[#F3F4F6]">End Current Session?</h2>
            <p className="mb-5 text-xs text-neutral-400">
              Your session will close immediately and return {state.pcName} to the lock screen.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={ending}
                onClick={() => setConfirmEnd(false)}
                className="cursor-pointer rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-neutral-300 hover:bg-white/5"
              >
                Keep Playing
              </button>
              <button
                type="button"
                disabled={ending}
                onClick={handleEndSession}
                className="cursor-pointer rounded-lg bg-[#FF7A00] px-4 py-2 text-xs font-bold text-[#090A0D] hover:bg-[#FF922B]"
              >
                {ending ? 'Ending...' : 'End Session'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

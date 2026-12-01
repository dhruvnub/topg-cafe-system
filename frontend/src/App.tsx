import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Activity,
  BarChart3,
  Bell,
  BellOff,
  Box,
  Calculator,
  Image,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  MonitorCog,
  Receipt,
  ShoppingCart,
  Sparkles,
  Tag,
  Ticket,
  Truck,
  Users
} from 'lucide-react';
import type { ChatMsgDto, OrderDto, PageId, ProductDto, StationDto, TicketDto } from './types';
import {
  adminApi,
  BackendUnreachableError,
  connectAdminHub,
  DEMO_ADMIN_KEY,
  inr,
  isStaticShowcaseHost,
  parseOrderItems,
  playOrderChime
} from './lib/api';
import { DotGridAurora } from './components/ReactivePrimitives';
import { LiveOrderTicketBar } from './components/LiveOrderTicketBar';
import { StationDrawer } from './components/StationDrawer';
import { FloorMapPage } from './pages/FloorMapPage';
import {
  ActivityPage,
  AnalyticsPage,
  BillingsPage,
  ChatPage,
  InventoryPage,
  OrdersPage,
  PosPage,
  PricingPage,
  RemotePage,
  SalesPage,
  ShiftAuditPage,
  SuppliersPage,
  UsersPage,
  VouchersPage,
  WallpaperPage
} from './pages/AdminPages';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof LayoutGrid }> = [
  { id: 'floormap', label: 'Floor Map', icon: LayoutGrid },
  { id: 'dashboard', label: 'Analytics', icon: BarChart3 },
  { id: 'orders', label: 'Desk Orders', icon: Bell },
  { id: 'tickets', label: 'Vouchers', icon: Ticket },
  { id: 'shift', label: 'Shift Audit', icon: Calculator },
  { id: 'pricing', label: 'Rate Card', icon: Tag },
  { id: 'billings', label: 'Billings', icon: Receipt },
  { id: 'users', label: 'Members / Top-Up', icon: Users },
  { id: 'pos', label: 'POS Counter', icon: ShoppingCart },
  { id: 'inventory', label: 'Inventory', icon: Box },
  { id: 'suppliers', label: 'Suppliers', icon: Truck },
  { id: 'sales', label: 'POS Sales', icon: Receipt },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'remote', label: 'Remote', icon: MonitorCog },
  { id: 'wallpaper', label: 'Wallpaper', icon: Image }
];

export function App() {
  const [adminKey, setAdminKey] = useState<string>(() => sessionStorage.getItem('k') || '');
  const [keyInput, setKeyInput] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [backendMissing, setBackendMissing] = useState(false);
  const [authed, setAuthed] = useState(false);
  const isDemoMode = adminKey === DEMO_ADMIN_KEY;

  const [page, setPage] = useState<PageId>('floormap');
  const [mobileNav, setMobileNav] = useState(false);
  const [hubLive, setHubLive] = useState(false);
  const [chimeOn, setChimeOn] = useState(true);

  const [stations, setStations] = useState<StationDto[]>([]);
  const [syncedAt, setSyncedAt] = useState<number>(Date.now());
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [pendingOrders, setPendingOrders] = useState<OrderDto[]>([]);
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [drawerName, setDrawerName] = useState<string | null>(null);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [orderAlert, setOrderAlert] = useState<OrderDto | null>(null);
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatPing, setChatPing] = useState<ChatMsgDto | null>(null);

  const pageRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const activePageRef = useRef<PageId>(page);
  activePageRef.current = page;
  const chimeRef = useRef(chimeOn);
  chimeRef.current = chimeOn;

  const logout = (err = '') => {
    if (adminKey === DEMO_ADMIN_KEY) {
      sessionStorage.setItem('demo_optout', '1');
    }
    sessionStorage.removeItem('k');
    setAdminKey('');
    setAuthed(false);
    setHubLive(false);
    setLoginErr(err);
  };

  const enterDemoMode = async () => {
    sessionStorage.removeItem('demo_optout');
    sessionStorage.setItem('k', DEMO_ADMIN_KEY);
    setAdminKey(DEMO_ADMIN_KEY);
    setLoginErr('');
    setBackendMissing(false);
    setAuthed(true);
    setHubLive(false);
    await refreshCore(DEMO_ADMIN_KEY);
    showToast('Interactive Demo Mode active — simulated Top G LAN');
  };

  const callApi = <T = unknown>(path: string, method = 'GET', body?: unknown) =>
    adminApi<T>(adminKey, path, method, body, () => logout('Wrong admin key.'));

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.clearTimeout((showToast as unknown as { t?: number }).t);
    (showToast as unknown as { t?: number }).t = window.setTimeout(() => setToastMsg(null), 3400);
  };

  const refreshCore = async (k = adminKey) => {
    const [pcs, ords, prods] = await Promise.all([
      adminApi<StationDto[]>(k, '/pcs', 'GET', undefined, () => logout('Wrong admin key.')),
      adminApi<OrderDto[]>(k, '/orders?status=Pending', 'GET', undefined, () => logout('Wrong admin key.')),
      adminApi<ProductDto[]>(k, '/products', 'GET', undefined, () => logout('Wrong admin key.'))
    ]);
    setStations(pcs);
    setSyncedAt(Date.now());
    setPendingOrders(ords);
    setProducts(prods);
  };

  const attemptLogin = async (k: string) => {
    const clean = k.trim();
    if (!clean) return;
    if (clean === DEMO_ADMIN_KEY) {
      await enterDemoMode();
      return;
    }
    setLoginErr('');
    setBackendMissing(false);
    try {
      await adminApi(clean, '/summary');
      sessionStorage.removeItem('demo_optout');
      sessionStorage.setItem('k', clean);
      setAdminKey(clean);
      setAuthed(true);
      await refreshCore(clean);
    } catch (err) {
      if (err instanceof BackendUnreachableError) {
        setBackendMissing(true);
      }
      setLoginErr(err instanceof Error ? err.message : 'Wrong admin key.');
    }
  };

  useEffect(() => {
    if (adminKey) {
      void attemptLogin(adminKey);
    } else if (isStaticShowcaseHost() && sessionStorage.getItem('demo_optout') !== '1') {
      void enterDemoMode();
    }
  }, []);

  // Live 1-second timer tick (zero GSAP animation re-trigger)
  useEffect(() => {
    if (!authed) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [authed]);

  // SignalR WebSocket connection (skipped in Demo Mode; simulated 15s clock sync instead)
  useEffect(() => {
    if (!authed || !adminKey) return;
    if (adminKey === DEMO_ADMIN_KEY) {
      const id = window.setInterval(() => {
        void refreshCore(DEMO_ADMIN_KEY);
      }, 15000);
      return () => window.clearInterval(id);
    }
    const disconnect = connectAdminHub(adminKey, {
      onStatus: setHubLive,
      onStationState: (st) => {
        setSyncedAt(Date.now());
        setStations((prev) => {
          const idx = prev.findIndex((x) => x.name === st.name);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = st;
            return next;
          }
          return [...prev, st];
        });
      },
      onNewOrder: (ord) => {
        playOrderChime(chimeRef.current);
        setOrderAlert(ord);
        setPendingOrders((prev) => [ord, ...prev.filter((x) => x.id !== ord.id)]);
      },
      onOrderUpdated: (ord) => {
        setPendingOrders((prev) =>
          ord.status === 'Pending' ? prev.map((x) => (x.id === ord.id ? ord : x)) : prev.filter((x) => x.id !== ord.id)
        );
      },
      onClientChat: (msg) => {
        setChatPing(msg);
        if (!msg.fromStaff && activePageRef.current !== 'chat') {
          setUnreadChat((c) => c + 1);
          playOrderChime(chimeRef.current);
          showToast(`Chat from ${msg.pc}: ${msg.text}`);
        }
      },
      onPosItems: (items) => {
        setProducts(items.map((it) => ({ ...it, reorderLevel: it.reorderLevel ?? 5 })));
      }
    });
    return disconnect;
  }, [authed, adminKey]);

  // GSAP staggered entrance when switching sidebar tabs
  useEffect(() => {
    if (!authed || !pageRef.current) return;
    const ctx = gsap.context(() => {
      const items = pageRef.current!.querySelectorAll('.stagger-item');
      if (items.length > 0) {
        gsap.fromTo(
          items,
          { y: 10, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.24, stagger: 0.04, ease: 'power3.out', clearProps: 'transform,opacity' }
        );
      }
    }, pageRef);
    return () => ctx.revert();
  }, [page, authed]);

  // GSAP spring toast for incoming Desk QR Orders
  useEffect(() => {
    if (!orderAlert || !alertRef.current) return;
    gsap.fromTo(
      alertRef.current,
      { x: 60, opacity: 0, scale: 0.96 },
      { x: 0, opacity: 1, scale: 1, duration: 0.28, ease: 'back.out(1.2)' }
    );
    const id = window.setTimeout(() => setOrderAlert(null), 5500);
    return () => window.clearTimeout(id);
  }, [orderAlert]);

  if (!authed) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-[#090A0D] p-4">
        <DotGridAurora />
        <div className="hairline relative z-10 w-full max-w-sm rounded-2xl bg-[#111318]/95 p-7 text-center shadow-2xl">
          <img src="/assets/topg_logo.png" alt="Top G Gaming Cafe" className="mx-auto mb-3 h-14 object-contain" />
          <h1 className="text-lg font-extrabold tracking-wider text-[#FF7A00]">TOP G GAMING CAFE</h1>
          <p className="mb-5 text-xs uppercase tracking-widest text-[#9CA3AF]">Counter OS Terminal</p>
          <input
            id="k"
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void attemptLogin(keyInput);
            }}
            placeholder="Enter Admin Key"
            className="w-full rounded-xl border border-white/10 bg-[#090A0D] px-3.5 py-2.5 text-sm text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
          />
          {loginErr ? <div className="mt-2 text-xs font-semibold text-[#F87171]">{loginErr}</div> : null}
          <button
            id="go"
            onClick={() => void attemptLogin(keyInput)}
            className="mt-4 w-full rounded-xl bg-[#FF7A00] py-2.5 text-sm font-extrabold text-[#090A0D] transition hover:bg-[#FF922B]"
          >
            Unlock Counter
          </button>
          <div className="my-3.5 flex items-center gap-2 text-[10px] uppercase tracking-widest text-[#6B7280]">
            <span className="h-px flex-1 bg-white/10" />
            <span>or showcase</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>
          <button
            type="button"
            onClick={() => void enterDemoMode()}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition ${
              backendMissing
                ? 'border-[#FF7A00] bg-[#FF7A00]/15 text-[#FF922B] hover:bg-[#FF7A00]/25'
                : 'border-white/10 bg-[#181B24] text-[#F3F4F6] hover:border-[#FF7A00]/50'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-[#FF7A00]" />
            Try Interactive Demo (No LAN Server)
          </button>
        </div>
      </div>
    );
  }

  const drawerStation = stations.find((s) => s.name === drawerName) ?? null;
  const activeNav = NAV_ITEMS.find((n) => n.id === page)!;

  return (
    <div className="flex min-h-screen bg-[#090A0D] text-[#F3F4F6]">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-60 flex-col border-r border-white/[0.07] bg-[#111318] p-3 transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileNav ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="mb-3 flex items-center gap-2.5 border-b border-white/[0.07] px-2 pb-3">
          <img src="/assets/topg_logo.png" alt="Top G" className="h-8 w-auto rounded object-contain" />
          <div>
            <div className="text-xs font-extrabold tracking-wider text-[#FF7A00]">TOP G CAFE</div>
            <div className="text-[10px] uppercase tracking-widest text-[#6B7280]">Counter OS</div>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const on = page === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setPage(item.id);
                  if (item.id === 'chat') setUnreadChat(0);
                  setMobileNav(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  on
                    ? 'border-[#FF7A00]/45 bg-[#FF7A00]/15 text-[#FF7A00]'
                    : 'border-transparent text-[#9CA3AF] hover:bg-white/[0.04] hover:text-[#F3F4F6]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.id === 'orders' && pendingOrders.length > 0 ? (
                  <span className="rounded-full bg-[#FF7A00] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#090A0D]">
                    {pendingOrders.length}
                  </span>
                ) : item.id === 'chat' && unreadChat > 0 ? (
                  <span className="rounded-full bg-[#FF7A00] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#090A0D]">
                    {unreadChat}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative sticky top-0 z-20 flex items-center gap-3 overflow-hidden border-b border-white/[0.07] bg-[#111318]/95 px-5 py-3 backdrop-blur">
          <DotGridAurora className="opacity-35" />
          <button
            onClick={() => setMobileNav((v) => !v)}
            className="relative z-10 rounded-lg border border-white/10 bg-[#181B24] p-1.5 lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <h2 className="relative z-10 text-sm font-bold tracking-wide text-[#F3F4F6]">{activeNav.label}</h2>
          <span
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold tracking-wider ${
              isDemoMode
                ? 'border-[#FF7A00]/45 bg-[#FF7A00]/15 text-[#FF922B]'
                : hubLive
                  ? 'border-[#10B981]/35 bg-[#10B981]/15 text-[#10B981]'
                  : 'border-[#EF4444]/35 bg-[#EF4444]/15 text-[#F87171]'
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {isDemoMode ? 'DEMO SANDBOX' : hubLive ? 'SIGNALR LIVE' : 'RECONNECTING'}
          </span>
          {isDemoMode ? (
            <span className="relative z-10 hidden text-[11px] text-[#9CA3AF] md:inline">
              Interactive showcase (in-memory state)
            </span>
          ) : null}
          <div className="flex-1" />
          <button
            onClick={() => {
              const next = !chimeOn;
              setChimeOn(next);
              if (next) playOrderChime(true);
            }}
            className="relative z-10 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181B24] px-2.5 py-1.5 text-xs font-semibold text-[#F3F4F6] hover:border-[#FF7A00]/45"
          >
            {chimeOn ? <Bell className="h-3.5 w-3.5 text-[#FF7A00]" /> : <BellOff className="h-3.5 w-3.5 text-[#6B7280]" />}
            {chimeOn ? 'Chime: On' : 'Chime: Off'}
          </button>
          <button
            onClick={() => logout('')}
            className="relative z-10 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181B24] px-2.5 py-1.5 text-xs font-semibold text-[#9CA3AF] hover:text-[#F3F4F6]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log out
          </button>
        </header>

        <LiveOrderTicketBar
          pendingOrders={pendingOrders}
          onDeliverOrder={async (id) => {
            await callApi(`/orders/${id}/deliver`, 'POST');
            showToast(`Delivered order #${id}`);
            await refreshCore();
          }}
          onCancelOrder={async (id) => {
            await callApi(`/orders/${id}/cancel`, 'POST');
            showToast(`Cancelled order #${id}`);
            await refreshCore();
          }}
          onGenerateVoucher={async (minutes, paymentMethod) => {
            const r = await callApi<{ tickets: TicketDto[] }>('/tickets', 'POST', {
              minutes,
              amountInr: null,
              count: 1,
              paymentMethod
            });
            const tk = r.tickets[0] ?? null;
            if (tk) showToast(`Voucher ${tk.code} (${minutes}m • ${inr(tk.amountInr)} ${paymentMethod})`);
            return tk;
          }}
        />

        <main ref={pageRef} className="flex-1 p-5">
          {page === 'floormap' && (
            <FloorMapPage
              stations={stations}
              syncedAt={syncedAt}
              nowMs={nowMs}
              onSelectStation={(name) => setDrawerName(name)}
              onAddStation={async (name, stationType, macAddress) => {
                await callApi('/pcs', 'POST', { name, stationType, macAddress });
                showToast(`Added ${name} (${stationType})`);
                await refreshCore();
              }}
            />
          )}
          {page === 'dashboard' && <AnalyticsPage onApi={callApi} />}
          {page === 'orders' && (
            <OrdersPage
              onApi={callApi}
              onToast={showToast}
              onTestChime={() => playOrderChime(true)}
              onOrderChanged={refreshCore}
            />
          )}
          {page === 'tickets' && <VouchersPage onApi={callApi} onToast={showToast} />}
          {page === 'shift' && <ShiftAuditPage onApi={callApi} onToast={showToast} />}
          {page === 'pricing' && <PricingPage onApi={callApi} onToast={showToast} />}
          {page === 'billings' && <BillingsPage onApi={callApi} />}
          {page === 'users' && <UsersPage onApi={callApi} onToast={showToast} />}
          {page === 'pos' && <PosPage onApi={callApi} onToast={showToast} onProductsChanged={refreshCore} />}
          {page === 'inventory' && <InventoryPage onApi={callApi} onToast={showToast} onProductsChanged={refreshCore} />}
          {page === 'suppliers' && <SuppliersPage onApi={callApi} onToast={showToast} />}
          {page === 'sales' && <SalesPage onApi={callApi} />}
          {page === 'activity' && <ActivityPage onApi={callApi} />}
          {page === 'chat' && <ChatPage onApi={callApi} stations={stations} liveMsg={chatPing} />}
          {page === 'remote' && <RemotePage stations={stations} onToast={showToast} />}
          {page === 'wallpaper' && <WallpaperPage adminKey={adminKey} onToast={showToast} demoMode={isDemoMode} />}
        </main>
      </div>

      <StationDrawer
        station={drawerStation}
        allStations={stations}
        products={products}
        syncedAt={syncedAt}
        nowMs={nowMs}
        onClose={() => setDrawerName(null)}
        onApi={callApi}
        onRefresh={refreshCore}
        onToast={showToast}
      />

      {/* Incoming Desk QR Order Spring Toast */}
      {orderAlert ? (
        <div
          ref={alertRef}
          className="fixed bottom-5 right-5 z-50 w-80 rounded-xl border border-[#FF7A00]/60 bg-[#111318] p-3.5 shadow-2xl"
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#FF7A00]">
            <span>NEW DESK ORDER #{orderAlert.id}</span>
            <span className="font-mono-tabular">{orderAlert.stationName}</span>
          </div>
          <div className="mt-1 text-xs text-[#F3F4F6]">{parseOrderItems(orderAlert.itemsJson)}</div>
          <div className="mt-1 flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>{orderAlert.paymentMethod}</span>
            <span className="font-mono-tabular font-bold text-[#10B981]">{inr(orderAlert.total)}</span>
          </div>
        </div>
      ) : null}

      {/* General Toast */}
      {toastMsg ? (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[#FF7A00]/60 bg-[#181B24] px-4 py-2 text-xs font-bold text-[#F3F4F6] shadow-xl">
          {toastMsg}
        </div>
      ) : null}
    </div>
  );
}

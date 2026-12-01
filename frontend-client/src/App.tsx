import React, { useEffect, useState } from 'react';
import { AppItem, ChatMessage, ClientState, HostEvent, PosItem, topgBridge } from './bridge';
import { LockScreen } from './components/LockScreen';
import { HomeScreen } from './components/HomeScreen';

const INITIAL: ClientState = {
  view: 'locked',
  pcName: 'PC-01',
  canRegister: true,
  testMode: false,
  serverConnected: false,
  idleCountdown: '',
  statusMessage: '',
  wallpaperUrl: './assets/topg_wallpaper.png',
  logoUrl: './assets/topg_logo.png',
  session: null
};

export function App() {
  const [state, setState] = useState<ClientState>(INITIAL);
  const [apps, setApps] = useState<AppItem[]>([]);
  const [staffExitOpen, setStaffExitOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [unreadChat, setUnreadChat] = useState(0);
  const [posItems, setPosItems] = useState<PosItem[]>([]);

  const stateRef = React.useRef(state);
  stateRef.current = state;

  useEffect(() => {
    let mounted = true;

    void topgBridge.getInitialState().then((s) => {
      if (mounted && s) setState(s);
    });
    void topgBridge.getInstalledApps().then((items) => {
      if (mounted && Array.isArray(items)) setApps(items);
    });

    const unsub = topgBridge.subscribe((ev: HostEvent) => {
      if (!mounted) return;
      switch (ev.type) {
        case 'state':
          setState(ev.data);
          if (ev.data?.view === 'locked') {
            setChatMessages([]);
            setUnreadChat(0);
          }
          break;
        case 'tick':
          setState((prev) => ({ ...prev, session: ev.data }));
          break;
        case 'apps':
          setApps(ev.data || []);
          break;
        case 'running': {
          const runSet = new Set(ev.data || []);
          setApps((prev) => prev.map((a) => ({ ...a, isRunning: runSet.has(a.id) })));
          break;
        }
        case 'countdown':
          setState((prev) => ({ ...prev, idleCountdown: ev.data || '' }));
          break;
        case 'openStaffExit':
          setStaffExitOpen(true);
          break;
        case 'chat':
          if (ev.data) {
            setChatMessages((prev) => (prev.some((m) => m.id === ev.data.id) ? prev : [...prev, ev.data]));
            if (ev.data.fromStaff) setUnreadChat((c) => c + 1);
          }
          break;
        case 'posItems':
          if (Array.isArray(ev.data)) {
            setPosItems(ev.data);
          }
          break;
        case 'toast':
          if (ev.data?.text) {
            setToast(ev.data.text);
            window.setTimeout(() => setToast(null), 5000);
          }
          break;
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      topgBridge.notifyActivity();
      const cur = stateRef.current;
      if (e.ctrlKey && e.shiftKey && e.key === 'F12' && cur.view === 'locked') {
        e.preventDefault();
        setStaffExitOpen(true);
      } else if (e.ctrlKey && e.shiftKey && (e.key === 'Q' || e.key === 'q') && cur.testMode) {
        e.preventDefault();
        topgBridge.exitTestMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      mounted = false;
      unsub();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#090A0D] text-[#F3F4F6]">
      {state.view === 'home' && state.session ? (
        <HomeScreen
          state={state}
          apps={apps}
          onAppsChange={setApps}
          posItems={posItems}
          onPosItemsChange={setPosItems}
          chatMessages={chatMessages}
          unreadChat={unreadChat}
          onOpenChat={() => setUnreadChat(0)}
          onAppendChat={(msg) =>
            setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
          }
          onReplaceChat={(msgs) => setChatMessages(msgs)}
        />
      ) : (
        <LockScreen
          state={state}
          staffExitModalOpen={staffExitOpen}
          onCloseStaffExit={() => setStaffExitOpen(false)}
        />
      )}

      {toast && (
        <div className="fixed right-6 bottom-6 z-50 rounded-xl border border-[#FF7A00]/40 bg-[#111318]/95 px-4 py-3 text-xs font-semibold text-[#F3F4F6] shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;

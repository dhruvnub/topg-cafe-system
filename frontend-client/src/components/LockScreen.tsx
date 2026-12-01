import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowLeft, KeyRound, Lock, ShieldCheck, Ticket, UserPlus, Wifi, WifiOff } from 'lucide-react';
import { ClientState, topgBridge } from '../bridge';
import { DecryptedText, DotGridAurora, Magnet, SpotlightCard } from './Primitives';

type SubView = 'auth' | 'register' | 'changePassword';
type AuthTab = 'member' | 'ticket';

export function LockScreen({
  state,
  staffExitModalOpen,
  onCloseStaffExit
}: {
  state: ClientState;
  staffExitModalOpen: boolean;
  onCloseStaffExit: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [subView, setSubView] = useState<SubView>('auth');
  const [tab, setTab] = useState<AuthTab>('member');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>(state.statusMessage || '');
  const [statusOk, setStatusOk] = useState(false);

  // Member login fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Ticket field
  const [ticketCode, setTicketCode] = useState('');

  // Create account fields
  const [regUsername, setRegUsername] = useState('');
  const [regName, setRegName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');

  // Change password fields
  const [cpUser, setCpUser] = useState('');
  const [cpOld, setCpOld] = useState('');
  const [cpNew, setCpNew] = useState('');
  const [cpConfirm, setCpConfirm] = useState('');

  // Staff exit modal
  const [adminKey, setAdminKey] = useState('');
  const [staffError, setStaffError] = useState('');

  useEffect(() => {
    if (state.statusMessage) {
      setStatus(state.statusMessage);
      setStatusOk(false);
    }
  }, [state.statusMessage]);

  useEffect(() => {
    if (!cardRef.current) return;
    gsap.fromTo(
      cardRef.current,
      { opacity: 0, x: 26, y: 8 },
      { opacity: 1, x: 0, y: 0, duration: 0.45, ease: 'power3.out' }
    );
  }, []);

  const bumpActivity = () => topgBridge.notifyActivity();

  const handleMemberLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    bumpActivity();
    const cleanUser = username.trim();
    if (!cleanUser) {
      setStatusOk(false);
      setStatus('Please enter your username.');
      return;
    }
    setBusy(true);
    setStatus('Authenticating...');
    setStatusOk(false);
    const res = await topgBridge.loginMember(cleanUser, password);
    setBusy(false);
    if (!res.ok) {
      setStatusOk(false);
      setStatus(res.error || 'Login failed.');
    } else {
      setPassword('');
    }
  };

  const handleRedeemTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    bumpActivity();
    const clean = ticketCode.trim().toUpperCase();
    if (clean.length === 0) {
      setStatusOk(false);
      setStatus('Enter your 6-digit ticket code.');
      return;
    }
    setBusy(true);
    setStatus('Validating ticket...');
    setStatusOk(false);
    const res = await topgBridge.redeemTicket(clean);
    setBusy(false);
    if (!res.ok) {
      setStatusOk(false);
      setStatus(res.error || 'Invalid ticket code.');
    } else {
      setTicketCode('');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    bumpActivity();
    const cleanUser = regUsername.trim();
    if (!cleanUser) {
      setStatusOk(false);
      setStatus('Please enter a username.');
      return;
    }
    if (!regPassword) {
      setStatusOk(false);
      setStatus('Please enter a password.');
      return;
    }
    if (regPassword !== regConfirm) {
      setStatusOk(false);
      setStatus('Passwords do not match.');
      return;
    }
    setBusy(true);
    setStatus('Creating account...');
    setStatusOk(false);
    const res = await topgBridge.registerMember(cleanUser, regName.trim(), regPassword);
    setBusy(false);
    if (res.ok) {
      setUsername(res.data?.username || cleanUser);
      setPassword('');
      setRegUsername('');
      setRegName('');
      setRegPassword('');
      setRegConfirm('');
      setSubView('auth');
      setTab('member');
      setStatusOk(true);
      setStatus(res.message || 'Account created. You can log in now.');
    } else {
      setStatusOk(false);
      setStatus(res.error || 'Could not create account.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    bumpActivity();
    const cleanUser = cpUser.trim();
    if (!cleanUser || !cpOld || !cpNew) {
      setStatusOk(false);
      setStatus('Fill in all password fields.');
      return;
    }
    if (cpNew !== cpConfirm) {
      setStatusOk(false);
      setStatus('New passwords do not match.');
      return;
    }
    setBusy(true);
    setStatus('Updating password...');
    const res = await topgBridge.changePassword(cleanUser, cpOld, cpNew);
    setBusy(false);
    if (res.ok) {
      setCpOld('');
      setCpNew('');
      setCpConfirm('');
      setSubView('auth');
      setStatusOk(true);
      setStatus(res.message || 'Password updated.');
    } else {
      setStatusOk(false);
      setStatus(res.error || 'Could not change password.');
    }
  };

  const handleStaffExit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStaffError('');
    const res = await topgBridge.staffExit(adminKey);
    setBusy(false);
    if (!res.ok) {
      setStaffError(res.error || 'Wrong admin key, or server unreachable.');
    }
  };

  return (
    <div
      className="relative flex h-full w-full items-center justify-end overflow-hidden bg-[#090A0D]"
      onMouseMove={bumpActivity}
      onKeyDown={bumpActivity}
    >
      {/* Full-bleed Top G Wallpaper — left/center TOP G emblem completely unobstructed */}
      <img
        src={state.wallpaperUrl || './assets/topg_wallpaper.png'}
        alt="Top G Gaming Cafe"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
      />

      {/* Subtle ambient dot grid + directional dark scrim keeping left emblem clear & right card high-contrast */}
      <DotGridAurora className="opacity-65" />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(9,10,13,0.14) 0%, rgba(9,10,13,0.34) 48%, rgba(9,10,13,0.82) 100%)'
        }}
      />

      {/* Optional idle auto-shutdown countdown badge */}
      {state.idleCountdown && (
        <div className="absolute top-6 right-6 z-20 rounded-full border border-white/10 bg-[#111318]/90 px-3.5 py-1.5 text-xs font-medium text-neutral-300 backdrop-blur-md">
          {state.idleCountdown}
        </div>
      )}

      {/* Right-Docked Matte Obsidian Glass Login Card (72px right margin when wide) */}
      <div ref={cardRef} className="relative z-10 mr-6 w-full max-w-[420px] sm:mr-10 lg:mr-[72px]">
        <SpotlightCard className="rounded-2xl bg-[#090A0D]/92 p-7 shadow-[0_24px_70px_rgba(0,0,0,0.75)] backdrop-blur-xl">
          {/* Top Bar inside card (NO duplicate topg_logo.png, NO rate card clutter) */}
          <div className="relative z-10 mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FF7A00]/35 bg-[#FF7A00]/10 text-[#FF7A00]">
                <Lock className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[10px] font-semibold tracking-[0.18em] text-neutral-400 uppercase">
                  Station Locked
                </div>
                <div className="flex items-center gap-2">
                  <DecryptedText
                    text={state.pcName || 'PC-01'}
                    className="text-base font-bold tracking-wide text-[#F3F4F6]"
                  />
                  {state.testMode && (
                    <span className="rounded bg-[#FF7A00]/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-[#FF7A00] uppercase">
                      TEST
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                state.serverConnected
                  ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]'
                  : 'border-amber-400/25 bg-amber-400/10 text-amber-300'
              }`}
            >
              {state.serverConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              <span>{state.serverConnected ? 'ONLINE' : 'SYNCING'}</span>
            </div>
          </div>

          {subView === 'auth' && (
            <div className="relative z-10">
              {/* Smooth Tab Switcher */}
              <div className="mb-5 grid grid-cols-2 rounded-xl border border-white/10 bg-[#111318] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab('member');
                    setStatus('');
                    bumpActivity();
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                    tab === 'member'
                      ? 'bg-[#FF7A00] text-[#090A0D] shadow-sm'
                      : 'text-neutral-400 hover:text-[#F3F4F6]'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Member Login</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('ticket');
                    setStatus('');
                    bumpActivity();
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                    tab === 'ticket'
                      ? 'bg-[#FF7A00] text-[#090A0D] shadow-sm'
                      : 'text-neutral-400 hover:text-[#F3F4F6]'
                  }`}
                >
                  <Ticket className="h-3.5 w-3.5" />
                  <span>6-Digit Ticket Code</span>
                </button>
              </div>

              {tab === 'member' ? (
                <form onSubmit={handleMemberLogin} className="space-y-3.5">
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                      Username
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Enter your username"
                      autoFocus
                      className="h-11 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3.5 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none transition focus:border-[#FF7A00]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                      Password
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-11 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3.5 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none transition focus:border-[#FF7A00]"
                    />
                  </div>

                  <div className="pt-1">
                    <Magnet className="w-full" disabled={busy}>
                      <button
                        type="submit"
                        disabled={busy}
                        className="h-11 w-full cursor-pointer rounded-lg bg-[#FF7A00] text-sm font-bold tracking-wide text-[#090A0D] transition hover:bg-[#FF922B] disabled:cursor-wait disabled:opacity-60"
                      >
                        {busy ? 'UNLOCKING...' : 'UNLOCK STATION'}
                      </button>
                    </Magnet>
                  </div>

                  <div className="flex items-center justify-between pt-1 text-xs">
                    {state.canRegister ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSubView('register');
                          setStatus('');
                        }}
                        className="flex cursor-pointer items-center gap-1 font-medium text-[#FF7A00] transition hover:text-[#FF922B]"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>Create Account</span>
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCpUser(username);
                        setSubView('changePassword');
                        setStatus('');
                      }}
                      className="flex cursor-pointer items-center gap-1 text-neutral-400 transition hover:text-[#F3F4F6]"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Change Password</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleRedeemTicket} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                      Enter Counter Ticket Code
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={ticketCode}
                      onChange={(e) => setTicketCode(e.target.value.toUpperCase())}
                      placeholder="TG0000"
                      autoFocus
                      className="font-mono-tabular h-14 w-full rounded-xl border border-[#222632] bg-[#12141A] text-center text-2xl font-bold tracking-[0.35em] text-[#FF7A00] placeholder-neutral-600 uppercase outline-none transition focus:border-[#FF7A00]"
                    />
                  </div>

                  <Magnet className="w-full" disabled={busy}>
                    <button
                      type="submit"
                      disabled={busy}
                      className="h-11 w-full cursor-pointer rounded-lg bg-[#FF7A00] text-sm font-bold tracking-wide text-[#090A0D] transition hover:bg-[#FF922B] disabled:cursor-wait disabled:opacity-60"
                    >
                      {busy ? 'REDEEMING...' : 'REDEEM TICKET'}
                    </button>
                  </Magnet>
                </form>
              )}
            </div>
          )}

          {subView === 'register' && (
            <form onSubmit={handleRegister} className="relative z-10 space-y-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-bold text-[#F3F4F6]">Create Member Account</span>
                <button
                  type="button"
                  onClick={() => {
                    setSubView('auth');
                    setStatus('');
                  }}
                  className="flex cursor-pointer items-center gap-1 text-xs text-neutral-400 hover:text-[#F3F4F6]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                  Username
                </label>
                <input
                  type="text"
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="Choose a username (e.g. shadow_op)"
                  autoFocus
                  className="h-10 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none transition focus:border-[#FF7A00]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                  Display Name (Optional)
                </label>
                <input
                  type="text"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Your name"
                  className="h-10 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none transition focus:border-[#FF7A00]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                    Password
                  </label>
                  <input
                    type="password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••"
                    className="h-10 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none transition focus:border-[#FF7A00]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold tracking-wider text-neutral-400 uppercase">
                    Confirm
                  </label>
                  <input
                    type="password"
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                    placeholder="••••••"
                    className="h-10 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none transition focus:border-[#FF7A00]"
                  />
                </div>
              </div>

              <div className="pt-1">
                <Magnet className="w-full" disabled={busy}>
                  <button
                    type="submit"
                    disabled={busy}
                    className="h-11 w-full cursor-pointer rounded-lg bg-[#FF7A00] text-sm font-bold tracking-wide text-[#090A0D] transition hover:bg-[#FF922B] disabled:opacity-60"
                  >
                    {busy ? 'CREATING...' : 'CREATE ACCOUNT'}
                  </button>
                </Magnet>
              </div>
            </form>
          )}

          {subView === 'changePassword' && (
            <form onSubmit={handleChangePassword} className="relative z-10 space-y-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-bold text-[#F3F4F6]">Change Password</span>
                <button
                  type="button"
                  onClick={() => {
                    setSubView('auth');
                    setStatus('');
                  }}
                  className="flex cursor-pointer items-center gap-1 text-xs text-neutral-400 hover:text-[#F3F4F6]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
              </div>

              <input
                type="text"
                value={cpUser}
                onChange={(e) => setCpUser(e.target.value)}
                placeholder="Username"
                className="h-10 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none focus:border-[#FF7A00]"
              />
              <input
                type="password"
                value={cpOld}
                onChange={(e) => setCpOld(e.target.value)}
                placeholder="Current password"
                className="h-10 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none focus:border-[#FF7A00]"
              />
              <input
                type="password"
                value={cpNew}
                onChange={(e) => setCpNew(e.target.value)}
                placeholder="New password"
                className="h-10 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none focus:border-[#FF7A00]"
              />
              <input
                type="password"
                value={cpConfirm}
                onChange={(e) => setCpConfirm(e.target.value)}
                placeholder="Confirm new password"
                className="h-10 w-full rounded-lg border border-[#222632] bg-[#12141A] px-3 text-sm text-[#F3F4F6] placeholder-neutral-500 outline-none focus:border-[#FF7A00]"
              />

              <Magnet className="w-full" disabled={busy}>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 w-full cursor-pointer rounded-lg bg-[#FF7A00] text-sm font-bold text-[#090A0D] transition hover:bg-[#FF922B] disabled:opacity-60"
                >
                  {busy ? 'UPDATING...' : 'UPDATE PASSWORD'}
                </button>
              </Magnet>
            </form>
          )}

          {/* Inline feedback banner */}
          {status && (
            <div
              className={`relative z-10 mt-4 rounded-lg border px-3 py-2 text-center text-xs font-medium ${
                statusOk
                  ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]'
                  : 'border-[#FF7A00]/30 bg-[#FF7A00]/10 text-[#FF922B]'
              }`}
            >
              {status}
            </div>
          )}

          <div className="relative z-10 mt-5 border-t border-white/10 pt-3 text-center text-[11px] text-neutral-500">
            Session activity monitoring active • Desk assistance at counter
          </div>
        </SpotlightCard>
      </div>

      {/* Staff Exit Modal (Ctrl+Shift+F12) */}
      {staffExitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[#222632] bg-[#111318] p-6 shadow-2xl">
            <h2 className="mb-1 text-base font-bold text-[#F3F4F6]">Staff Exit</h2>
            <p className="mb-4 text-xs text-neutral-400">
              Enter counter admin key to close the Top G lock client.
            </p>
            <form onSubmit={handleStaffExit} className="space-y-3">
              <input
                type="password"
                autoFocus
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                placeholder="Admin key"
                className="h-10 w-full rounded-lg border border-[#222632] bg-[#090A0D] px-3 text-sm text-[#F3F4F6] outline-none focus:border-[#FF7A00]"
              />
              {staffError && <div className="text-xs text-[#FF7A00]">{staffError}</div>}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setAdminKey('');
                    setStaffError('');
                    onCloseStaffExit();
                  }}
                  className="rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-neutral-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#FF7A00] px-4 py-2 text-xs font-bold text-[#090A0D] hover:bg-[#FF922B]"
                >
                  Unlock & Exit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

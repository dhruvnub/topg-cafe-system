import { useState } from 'react';
import { Gamepad2, Monitor, Plus } from 'lucide-react';
import type { StationDto } from '../types';
import { inr, pillFor, timerFmt } from '../lib/api';
import { KpiCard, SpotlightCard, StatusBadge } from '../components/ReactivePrimitives';

interface Props {
  stations: StationDto[];
  syncedAt: number;
  nowMs: number;
  onSelectStation: (name: string) => void;
  onAddStation: (name: string, stationType: 'PC' | 'Console', macAddress: string) => Promise<void>;
}

export function FloorMapPage({ stations, syncedAt, nowMs, onSelectStation, onAddStation }: Props) {
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'PC' | 'Console'>('PC');
  const [newMac, setNewMac] = useState('');

  const pcList = stations.filter((s) => (s.stationType || 'PC') !== 'Console');
  const consoleList = stations.filter((s) => s.stationType === 'Console');

  const activeCount = stations.filter((s) => s.status === 'Occupied' || s.status === 'Paused').length;
  const lowTimeCount = stations.filter((s) => pillFor(s).key === 'LowTime').length;
  const availCount = stations.filter((s) => s.status === 'Available').length;
  const offlineCount = stations.filter((s) => s.status === 'Offline').length;

  const submitAdd = async () => {
    if (!newName.trim()) return;
    await onAddStation(newName.trim(), newType, newMac.trim());
    setNewName('');
    setNewMac('');
    setShowAdd(false);
  };

  const renderTile = (p: StationDto) => {
    const pill = pillFor(p);
    const s = p.session;
    const dtMin = p.status === 'Paused' ? 0 : Math.max(0, (nowMs - syncedAt) / 60000);
    const liveElapsed = s ? s.elapsed + dtMin : 0;
    const liveRem = s?.remaining != null ? Math.max(0, s.remaining - dtMin) : null;

    const timerStr = s
      ? liveRem != null
        ? `${timerFmt(liveRem)} left`
        : `${timerFmt(liveElapsed)} used`
      : p.status === 'Offline'
        ? 'OFFLINE'
        : 'READY';

    const topAccent =
      pill.key === 'Active'
        ? 'border-t-2 border-t-[#10B981]'
        : pill.key === 'LowTime' || pill.key === 'Paused'
          ? 'border-t-2 border-t-[#FF7A00]'
          : pill.key === 'Available'
            ? 'border-t-2 border-t-[#3B82F6]'
            : 'border-t-2 border-t-[#EF4444]/70 opacity-80';

    const timerColor =
      pill.key === 'Active'
        ? 'text-[#10B981]'
        : pill.key === 'LowTime' || pill.key === 'Paused'
          ? 'text-[#FF7A00]'
          : 'text-[#9CA3AF]';

    const activeLine = s
      ? p.activeApp
        ? `${p.activeApp}${p.activeTitle ? ` — ${p.activeTitle}` : ''}`
        : p.stationType === 'Console'
          ? 'Counter Console Session'
          : `${s.mode} Session`
      : p.stationType === 'Console'
        ? 'Counter Controlled'
        : p.ip || 'Awaiting heartbeat';

    return (
      <SpotlightCard
        key={p.name}
        onClick={() => onSelectStation(p.name)}
        className={`stagger-item cursor-pointer p-3.5 ${topAccent}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-tabular text-base font-extrabold text-[#F3F4F6]">{p.name}</span>
          <StatusBadge status={pill.key} label={pill.label} />
        </div>

        <div className={`mt-2 font-mono-tabular text-2xl font-extrabold tracking-tight ${timerColor}`}>
          {timerStr}
        </div>

        <div className="mt-1 truncate text-xs font-medium text-[#FF922B]">{activeLine}</div>

        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-xs">
          <span className="truncate text-[#9CA3AF]">
            {s ? `${s.customer} (${s.tier})` : p.macAddress || 'Click for controls'}
          </span>
          <span className="font-mono-tabular font-bold text-[#F3F4F6]">{s ? inr(s.amount) : ''}</span>
        </div>
      </SpotlightCard>
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Roll-Up */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard label="Total Stations" value={stations.length} sub={`${pcList.length} PC • ${consoleList.length} Console`} />
        <KpiCard label="Active / Paused" value={activeCount} accentClass="text-[#10B981]" />
        <KpiCard label="Low Time (<5m)" value={lowTimeCount} accentClass="text-[#FF7A00]" />
        <KpiCard label="Available" value={availCount} accentClass="text-[#93C5FD]" />
        <KpiCard label="Offline" value={offlineCount} accentClass="text-[#F87171]" />
      </div>

      {/* Floor Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#9CA3AF]">
          Click any PC or Console tile to open the slide-over control drawer.
        </p>
        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF7A00] px-3.5 py-2 text-xs font-bold text-[#090A0D] transition hover:bg-[#FF922B]"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Station
        </button>
      </div>

      {showAdd ? (
        <div className="hairline flex flex-wrap items-center gap-2 rounded-xl bg-[#111318] p-3.5">
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value as 'PC' | 'Console')}
            className="rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-xs font-semibold text-[#F3F4F6]"
          >
            <option value="PC">PC</option>
            <option value="Console">Console</option>
          </select>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Station name (e.g. PC-01, PS5-01)"
            className="min-w-[200px] flex-1 rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-xs text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
          />
          <input
            value={newMac}
            onChange={(e) => setNewMac(e.target.value)}
            placeholder="MAC address (optional)"
            className="w-48 rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 font-mono-tabular text-xs text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
          />
          <button
            onClick={() => void submitAdd()}
            className="rounded-lg bg-[#FF7A00] px-4 py-2 text-xs font-bold text-[#090A0D] hover:bg-[#FF922B]"
          >
            Save
          </button>
        </div>
      ) : null}

      {/* PCs Section */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">
          <Monitor className="h-4 w-4 text-[#FF7A00]" />
          <span>PC Stations ({pcList.length})</span>
        </div>
        {pcList.length === 0 ? (
          <div className="hairline rounded-xl bg-[#111318] p-4 text-xs text-[#6B7280]">
            No PC stations registered yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {pcList.map(renderTile)}
          </div>
        )}
      </div>

      {/* Consoles Section */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">
          <Gamepad2 className="h-4 w-4 text-[#FF7A00]" />
          <span>Console &amp; Sim Stations ({consoleList.length})</span>
        </div>
        {consoleList.length === 0 ? (
          <div className="hairline rounded-xl bg-[#111318] p-4 text-xs text-[#6B7280]">
            No Console stations yet. Click Add Station and select Console (e.g. PS5-01, SIM-01).
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {consoleList.map(renderTile)}
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Bell, Copy, Database, Download, HardDriveDownload, Minus, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import type {
  ActivityRow,
  BackupSnapshotDto,
  BillingRow,
  ChatMsgDto,
  OrderDto,
  PricingRuleDto,
  ProductDto,
  SaleRow,
  ShiftSummaryDto,
  StationDto,
  SummaryDto,
  SupplierDto,
  TicketDto,
  UserDto
} from '../types';
import { dur, fdt, inr, parseOrderItems, pillFor } from '../lib/api';
import { DecryptedText, KpiCard, SpotlightCard, StatusBadge } from '../components/ReactivePrimitives';

type ApiFn = <T = unknown>(path: string, method?: string, body?: unknown) => Promise<T>;

const inputCls =
  'rounded-lg border border-white/10 bg-[#090A0D] px-3 py-2 text-xs text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none';
const btnCls =
  'rounded-lg border border-white/10 bg-[#181B24] px-3 py-2 text-xs font-bold text-[#F3F4F6] transition hover:border-[#FF7A00]/50';
const primaryCls =
  'rounded-lg bg-[#FF7A00] px-3.5 py-2 text-xs font-bold text-[#090A0D] transition hover:bg-[#FF922B]';

export function AnalyticsPage({ onApi }: { onApi: ApiFn }) {
  const [data, setData] = useState<SummaryDto | null>(null);
  useEffect(() => {
    void onApi<SummaryDto>('/summary?days=14').then(setData);
  }, []);

  if (!data) return <div className="text-xs text-[#9CA3AF]">Loading analytics...</div>;
  const max = Math.max(1, ...data.series.map((s) => s.amount));
  const W = 640, H = 190, n = data.series.length;
  const pts = data.series.map((s, i) => [n > 1 ? i * (W / (n - 1)) : W / 2, H - (s.amount / max) * (H - 24) - 12]);
  const tot = data.walkIn + data.memberSessions || 1;
  const deg = Math.round((data.memberSessions / tot) * 360);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard label="Total Transactions" value={data.totalTransactions} sub="Last 14 days" />
        <KpiCard label="Registered Members" value={data.members} />
        <KpiCard label="Walk-In Sessions" value={data.walkIn} />
        <KpiCard label="Rental Income" value={data.rentalIncome} currency accentClass="text-[#10B981]" />
        <KpiCard label="Top-Up Load" value={data.topUpTotal} currency accentClass="text-[#FF7A00]" />
        <KpiCard label="Sales Revenue" value={data.salesRevenue} currency />
        <KpiCard label="Restock Cost" value={data.restockCost} currency />
        <KpiCard label="Inventory Items" value={data.inventoryItems} sub={`Low stock: ${data.lowStock}`} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
          <div className="mb-3 text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">Revenue Trend (14 Days)</div>
          <svg viewBox={`0 0 ${W} ${H + 20}`} className="w-full">
            <polyline
              points={pts.map((p) => p.join(',')).join(' ')}
              fill="none"
              stroke="#FF7A00"
              strokeWidth="3"
            />
            {pts.map((p, i) => (
              <circle key={data.series[i].date} cx={p[0]} cy={p[1]} r="4" fill="#FF7A00">
                <title>{`${data.series[i].date}: ${inr(data.series[i].amount)}`}</title>
              </circle>
            ))}
          </svg>
        </div>

        <div className="stagger-item hairline flex flex-col items-center justify-center rounded-xl bg-[#111318] p-4">
          <div className="mb-3 self-start text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">Customer Split</div>
          <div
            className="flex h-36 w-36 items-center justify-center rounded-full"
            style={{ background: `conic-gradient(#10B981 0deg ${deg}deg, #FF7A00 ${deg}deg 360deg)` }}
          >
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#111318] font-mono-tabular text-xl font-bold">
              {data.totalTransactions}
            </div>
          </div>
          <div className="mt-3 text-xs text-[#9CA3AF]">
            Members: <span className="font-bold text-[#10B981]">{data.memberSessions}</span> &bull; Walk-in:{' '}
            <span className="font-bold text-[#FF7A00]">{data.walkIn}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OrdersPage({
  onApi,
  onToast,
  onTestChime,
  onOrderChanged
}: {
  onApi: ApiFn;
  onToast: (m: string) => void;
  onTestChime: () => void;
  onOrderChanged: () => Promise<void>;
}) {
  const [filter, setFilter] = useState('All');
  const [rows, setRows] = useState<OrderDto[]>([]);

  const load = async (f = filter) => {
    const q = f === 'All' ? '' : `?status=${encodeURIComponent(f)}`;
    setRows(await onApi<OrderDto[]>(`/orders${q}`));
  };

  useEffect(() => {
    void load();
  }, [filter]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard label="Total Shown" value={rows.length} />
        <KpiCard label="Pending" value={rows.filter((o) => o.status === 'Pending').length} accentClass="text-[#FF7A00]" />
        <KpiCard label="Delivered" value={rows.filter((o) => o.status === 'Delivered').length} accentClass="text-[#10B981]" />
        <KpiCard
          label="Active Value"
          value={rows.filter((o) => o.status !== 'Cancelled').reduce((a, o) => a + o.total, 0)}
          currency
        />
      </div>

      <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className={inputCls}>
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Delivered">Delivered</option>
            <option value="Cancelled">Cancelled</option>
          </select>
          <button onClick={onTestChime} className={`${btnCls} inline-flex items-center gap-1.5`}>
            <Bell className="h-3.5 w-3.5 text-[#FF7A00]" />
            Test Chime
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
              <tr>
                <th className="p-2.5">ID</th>
                <th className="p-2.5">Station</th>
                <th className="p-2.5">Customer</th>
                <th className="p-2.5">Items</th>
                <th className="p-2.5">Payment</th>
                <th className="p-2.5">Total</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Placed</th>
                <th className="p-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {rows.map((o) => (
                <tr key={o.id} className="hover:bg-white/[0.02]">
                  <td className="p-2.5 font-mono-tabular font-bold">#{o.id}</td>
                  <td className="p-2.5 font-mono-tabular font-semibold">{o.stationName}</td>
                  <td className="p-2.5">{o.customer}</td>
                  <td className="p-2.5 text-[#D1D5DB]">
                    {parseOrderItems(o.itemsJson)}
                    {o.note ? <span className="text-[#9CA3AF]"> ({o.note})</span> : null}
                  </td>
                  <td className="p-2.5">{o.paymentMethod}</td>
                  <td className="p-2.5 font-mono-tabular font-bold text-[#10B981]">{inr(o.total)}</td>
                  <td className="p-2.5">
                    <StatusBadge status={o.status} />
                  </td>
                  <td className="p-2.5 text-[#9CA3AF]">{fdt(o.createdAt)}</td>
                  <td className="p-2.5">
                    {o.status === 'Pending' ? (
                      <div className="flex gap-1.5">
                        <button
                          onClick={async () => {
                            await onApi(`/orders/${o.id}/deliver`, 'POST');
                            onToast(`Order #${o.id} delivered`);
                            await load();
                            await onOrderChanged();
                          }}
                          className={primaryCls}
                        >
                          Deliver
                        </button>
                        <button
                          onClick={async () => {
                            await onApi(`/orders/${o.id}/cancel`, 'POST');
                            onToast(`Order #${o.id} cancelled`);
                            await load();
                            await onOrderChanged();
                          }}
                          className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/15 px-2.5 py-1.5 text-xs font-bold text-[#F87171]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      '-'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function VouchersPage({ onApi, onToast }: { onApi: ApiFn; onToast: (m: string) => void }) {
  const [filter, setFilter] = useState('All');
  const [rows, setRows] = useState<TicketDto[]>([]);
  const [mins, setMins] = useState(60);
  const [amt, setAmt] = useState('');
  const [pay, setPay] = useState('Cash');
  const [count, setCount] = useState(1);
  const [latestCode, setLatestCode] = useState('');

  const load = async (f = filter) => {
    const q = f === 'All' ? '' : `?status=${encodeURIComponent(f)}`;
    setRows(await onApi<TicketDto[]>(`/tickets${q}`));
  };

  useEffect(() => {
    void load();
  }, [filter]);

  const generate = async () => {
    const res = await onApi<{ tickets: TicketDto[] }>('/tickets', 'POST', {
      minutes: mins,
      amountInr: amt === '' ? null : Number(amt),
      count,
      paymentMethod: pay
    });
    if (res.tickets[0]) setLatestCode(res.tickets[0].code);
    onToast(`Generated ${res.tickets.length} voucher(s): ${res.tickets.map((t) => t.code).join(', ')}`);
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard label="Shown Vouchers" value={rows.length} />
        <KpiCard label="Unused" value={rows.filter((t) => t.status === 'Unused').length} accentClass="text-[#93C5FD]" />
        <KpiCard label="Redeemed" value={rows.filter((t) => t.status === 'Redeemed').length} accentClass="text-[#10B981]" />
        <KpiCard label="Face Value" value={rows.reduce((a, t) => a + t.amountInr, 0)} currency accentClass="text-[#FF7A00]" />
      </div>

      <div className="stagger-item hairline flex flex-wrap items-center gap-2 rounded-xl bg-[#111318] p-4">
        <input type="number" min={1} value={mins} onChange={(e) => setMins(Number(e.target.value) || 60)} className={`${inputCls} w-24 font-mono-tabular`} placeholder="Mins" />
        <input type="number" min={0} value={amt} onChange={(e) => setAmt(e.target.value)} className={`${inputCls} w-28 font-mono-tabular`} placeholder="INR (Auto)" />
        <select value={pay} onChange={(e) => setPay(e.target.value)} className={inputCls}>
          <option value="Cash">Cash</option>
          <option value="UPI">UPI</option>
          <option value="Wallet">Wallet</option>
        </select>
        <input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} className={`${inputCls} w-20 font-mono-tabular`} placeholder="Qty" />
        <button onClick={() => void generate()} className={primaryCls}>
          + Generate Vouchers
        </button>
        {latestCode ? (
          <span className="ml-2 rounded-lg border border-[#FF7A00]/45 bg-[#FF7A00]/15 px-3 py-1.5 text-sm font-extrabold tracking-widest text-[#FF7A00]">
            <DecryptedText text={latestCode} />
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-[#9CA3AF]">Filter:</span>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className={inputCls}>
            <option value="All">All</option>
            <option value="Unused">Unused</option>
            <option value="Redeemed">Redeemed</option>
            <option value="Expired">Expired</option>
          </select>
        </div>
      </div>

      <div className="stagger-item hairline overflow-x-auto rounded-xl bg-[#111318] p-4">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
            <tr>
              <th className="p-2.5">Code</th>
              <th className="p-2.5">Duration</th>
              <th className="p-2.5">Amount</th>
              <th className="p-2.5">Payment</th>
              <th className="p-2.5">Status</th>
              <th className="p-2.5">Station</th>
              <th className="p-2.5">Created</th>
              <th className="p-2.5">Redeemed</th>
              <th className="p-2.5">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {rows.map((t) => (
              <tr key={t.id} className="hover:bg-white/[0.02]">
                <td className="p-2.5 font-mono-tabular font-extrabold text-[#FF7A00]">{t.code}</td>
                <td className="p-2.5">{dur(t.minutes)}</td>
                <td className="p-2.5 font-mono-tabular">{inr(t.amountInr)}</td>
                <td className="p-2.5">{t.paymentMethod || 'Cash'}</td>
                <td className="p-2.5">
                  <StatusBadge status={t.status} />
                </td>
                <td className="p-2.5">{t.stationName || '-'}</td>
                <td className="p-2.5 text-[#9CA3AF]">{fdt(t.createdAt)}</td>
                <td className="p-2.5 text-[#9CA3AF]">{fdt(t.redeemedAt)}</td>
                <td className="p-2.5">
                  {t.status === 'Unused' ? (
                    <button
                      onClick={async () => {
                        await onApi(`/tickets/${encodeURIComponent(t.code)}/void`, 'POST');
                        onToast(`Ticket ${t.code} voided`);
                        await load();
                      }}
                      className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/15 px-2.5 py-1 text-xs font-bold text-[#F87171]"
                    >
                      Void
                    </button>
                  ) : (
                    '-'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function fmtBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ShiftAuditPage({ onApi, onToast }: { onApi: ApiFn; onToast?: (m: string) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<ShiftSummaryDto | null>(null);
  const [backups, setBackups] = useState<BackupSnapshotDto[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupErr, setBackupErr] = useState<string | null>(null);

  const load = async () => {
    const end = new Date(to);
    end.setDate(end.getDate() + 1);
    setData(await onApi<ShiftSummaryDto>(`/reports/shift-summary?from=${from}&to=${end.toISOString().slice(0, 10)}`));
  };

  const loadBackups = async () => {
    try {
      setBackupErr(null);
      const list = await onApi<Array<Partial<BackupSnapshotDto> & { name?: string; file?: string; size?: number; at?: string }>>('/backups');
      setBackups(
        (list || []).map((b) => ({
          fileName: b.fileName ?? b.name ?? b.file ?? 'snapshot.db',
          sizeBytes: Number(b.sizeBytes ?? b.size ?? 0),
          createdAt: b.createdAt ?? b.at ?? ''
        }))
      );
    } catch (err) {
      setBackupErr(err instanceof Error ? err.message : 'Backups unavailable');
    }
  };

  const createBackup = async () => {
    setBackupBusy(true);
    setBackupErr(null);
    try {
      const res = await onApi<Partial<BackupSnapshotDto> & { name?: string; file?: string }>('/backup', 'POST');
      const snapName = res?.fileName ?? res?.name ?? res?.file ?? 'SQLite snapshot';
      onToast?.(`Hot backup created: ${snapName}`);
      await loadBackups();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backup failed';
      setBackupErr(msg);
      onToast?.(msg);
    } finally {
      setBackupBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [from, to]);

  useEffect(() => {
    void loadBackups();
  }, []);

  if (!data) return <div className="text-xs text-[#9CA3AF]">Loading shift audit...</div>;

  const cats = [
    ['Top-Ups', data.topUps],
    ['Ticket Sales', data.ticketSales],
    ['POS Checkouts', data.posSales],
    ['Desk QR Orders (Delivered)', data.deskOrders],
    ['SHIFT TOTAL', data.totals]
  ] as const;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard label="Cash Total" value={data.totals.cash} currency accentClass="text-[#10B981]" />
        <KpiCard label="UPI Total" value={data.totals.upi} currency accentClass="text-[#93C5FD]" />
        <KpiCard label="Cash + UPI" value={data.cashPlusUpiTotal} currency accentClass="text-[#FF7A00]" />
        <KpiCard label="Wallet Spend" value={data.totals.wallet} currency />
        <KpiCard label="Pending Orders" value={data.pendingOrdersTotal} currency sub={`${data.pendingOrdersCount} pending`} />
        <KpiCard label="Voided Total" value={data.voidedTotal} currency accentClass="text-[#F87171]" sub={`${data.voidedCount} voided`} />
      </div>

      <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">Cash vs. UPI Breakdown</span>
          <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
            <span>to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
              <tr>
                <th className="p-2.5">Category</th>
                <th className="p-2.5">Cash</th>
                <th className="p-2.5">UPI</th>
                <th className="p-2.5">Wallet</th>
                <th className="p-2.5">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {cats.map(([lbl, b]) => (
                <tr key={lbl} className={lbl === 'SHIFT TOTAL' ? 'bg-white/[0.03] font-bold text-[#FF7A00]' : ''}>
                  <td className="p-2.5 font-semibold">{lbl}</td>
                  <td className="p-2.5 font-mono-tabular">{inr(b.cash)}</td>
                  <td className="p-2.5 font-mono-tabular">{inr(b.upi)}</td>
                  <td className="p-2.5 font-mono-tabular">{inr(b.wallet)}</td>
                  <td className="p-2.5 font-mono-tabular font-bold">{inr(b.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
        <div className="mb-3 text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">
          Voided / Cancelled Transactions
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
              <tr>
                <th className="p-2.5">Type</th>
                <th className="p-2.5">Reference</th>
                <th className="p-2.5">Customer</th>
                <th className="p-2.5">Payment</th>
                <th className="p-2.5">Amount</th>
                <th className="p-2.5">At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {data.voidedTransactions.map((v, i) => (
                <tr key={i}>
                  <td className="p-2.5">{v.kind}</td>
                  <td className="p-2.5 font-mono-tabular text-[#FF7A00]">{v.reference}</td>
                  <td className="p-2.5">{v.customer}</td>
                  <td className="p-2.5">{v.paymentMethod}</td>
                  <td className="p-2.5 font-mono-tabular text-[#F87171]">{inr(v.amount)}</td>
                  <td className="p-2.5 text-[#9CA3AF]">{fdt(v.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* SQLite Hot Backup & Snapshots */}
      <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#FF7A00]" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#F3F4F6]">SQLite Hot Backup &amp; Snapshots</div>
              <div className="text-[11px] text-[#9CA3AF]">Zero-downtime WAL snapshot before closing shift</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => void loadBackups()} className={`${btnCls} inline-flex items-center gap-1.5`}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              disabled={backupBusy}
              onClick={() => void createBackup()}
              className={`${primaryCls} inline-flex items-center gap-1.5 disabled:opacity-50`}
            >
              <HardDriveDownload className="h-3.5 w-3.5" />
              {backupBusy ? 'Snapshotting...' : 'Create Hot Backup'}
            </button>
          </div>
        </div>
        {backupErr ? (
          <div className="mb-3 rounded-lg border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FBBF24]">
            {backupErr}
          </div>
        ) : null}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
              <tr>
                <th className="p-2.5">Snapshot File</th>
                <th className="p-2.5">Size</th>
                <th className="p-2.5">Created At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-3 text-center text-[#6B7280]">
                    No SQLite snapshots recorded yet. Click Create Hot Backup to generate one.
                  </td>
                </tr>
              ) : (
                backups.map((b) => (
                  <tr key={b.fileName} className="hover:bg-white/[0.02]">
                    <td className="p-2.5 font-mono-tabular font-semibold text-[#FF7A00]">{b.fileName}</td>
                    <td className="p-2.5 font-mono-tabular text-[#10B981]">{fmtBytes(b.sizeBytes)}</td>
                    <td className="p-2.5 text-[#9CA3AF]">{fdt(b.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function PricingPage({ onApi, onToast }: { onApi: ApiFn; onToast: (m: string) => void }) {
  const [rules, setRules] = useState<PricingRuleDto[]>([]);
  const [tier, setTier] = useState('WalkIn');
  const [hours, setHours] = useState(1);
  const [mins, setMins] = useState(0);
  const [price, setPrice] = useState(25);

  const load = async () => setRules(await onApi<PricingRuleDto[]>('/pricing'));
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.4fr]">
      <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
        <div className="mb-3 text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">Add / Edit Pricing Rule</div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={tier} onChange={(e) => setTier(e.target.value)} className={inputCls}>
            <option value="WalkIn">WalkIn</option>
            <option value="Member">Member</option>
            <option value="VIP">VIP</option>
          </select>
          <input type="number" min={0} value={hours} onChange={(e) => setHours(Number(e.target.value) || 0)} className={`${inputCls} w-20 font-mono-tabular`} placeholder="Hrs" />
          <input type="number" min={0} value={mins} onChange={(e) => setMins(Number(e.target.value) || 0)} className={`${inputCls} w-20 font-mono-tabular`} placeholder="Min" />
          <input type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(Number(e.target.value) || 0)} className={`${inputCls} w-24 font-mono-tabular`} placeholder="INR" />
          <button
            onClick={async () => {
              await onApi('/pricing', 'POST', { tier, minutes: hours * 60 + mins, price });
              onToast('Pricing rule saved');
              await load();
            }}
            className={primaryCls}
          >
            Save Rule
          </button>
        </div>
        <p className="mt-3 text-xs text-[#6B7280]">
          Leftover time is billed pro-rata at the smallest rule&apos;s per-minute rate.
        </p>
      </div>

      <div className="stagger-item hairline overflow-x-auto rounded-xl bg-[#111318] p-4">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
            <tr>
              <th className="p-2.5">Tier</th>
              <th className="p-2.5">Duration</th>
              <th className="p-2.5">Price</th>
              <th className="p-2.5"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {rules.map((r) => (
              <tr key={r.id}>
                <td className="p-2.5">
                  <StatusBadge status={r.tier} />
                </td>
                <td className="p-2.5">{dur(r.minutes)}</td>
                <td className="p-2.5 font-mono-tabular font-bold text-[#FF7A00]">{inr(r.price)}</td>
                <td className="p-2.5 text-right">
                  <button
                    onClick={async () => {
                      await onApi(`/pricing/${r.id}`, 'DELETE');
                      await load();
                    }}
                    className="rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/10 p-1.5 text-[#F87171]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BillingsPage({ onApi }: { onApi: ApiFn }) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(now.toISOString().slice(0, 10));
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<BillingRow[]>([]);

  useEffect(() => {
    const end = new Date(to);
    end.setDate(end.getDate() + 1);
    void onApi<BillingRow[]>(`/billings?from=${from}&to=${end.toISOString().slice(0, 10)}`).then(setRows);
  }, [from, to]);

  const filtered = rows.filter((r) => !q || `${r.pc} ${r.customer}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <KpiCard label="Sessions" value={filtered.length} />
        <KpiCard label="Session Income" value={filtered.reduce((a, r) => a + r.amount, 0)} currency accentClass="text-[#10B981]" />
      </div>
      <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search station or customer..." className={`${inputCls} min-w-[220px] flex-1`} />
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          <span className="text-xs text-[#9CA3AF]">to</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
              <tr>
                <th className="p-2.5">ID</th>
                <th className="p-2.5">Station</th>
                <th className="p-2.5">Customer</th>
                <th className="p-2.5">Rate</th>
                <th className="p-2.5">Duration</th>
                <th className="p-2.5">Amount</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="p-2.5 font-mono-tabular">#{r.id}</td>
                  <td className="p-2.5 font-mono-tabular font-semibold">{r.pc}</td>
                  <td className="p-2.5">{r.customer}</td>
                  <td className="p-2.5">
                    <StatusBadge status={r.tier} label={`${r.tier} / ${r.mode}`} />
                  </td>
                  <td className="p-2.5">{dur(r.minutes)}</td>
                  <td className="p-2.5 font-mono-tabular font-bold text-[#10B981]">{inr(r.amount)}</td>
                  <td className="p-2.5">{r.active ? 'In progress' : 'Done'}</td>
                  <td className="p-2.5 text-[#9CA3AF]">{fdt(r.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function UsersPage({ onApi, onToast }: { onApi: ApiFn; onToast: (m: string) => void }) {
  const [users, setUsers] = useState<UserDto[]>([]);
  const [topTarget, setTopTarget] = useState<string | null>(null);
  const [topAmt, setTopAmt] = useState(100);
  const [topPay, setTopPay] = useState<'Cash' | 'UPI'>('Cash');

  const load = async () => setUsers(await onApi<UserDto[]>('/users'));
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-4">
      {topTarget ? (
        <div className="hairline flex flex-wrap items-center gap-2 rounded-xl bg-[#111318] p-3.5">
          <span className="text-xs font-bold text-[#FF7A00]">Top up {topTarget}:</span>
          <input type="number" value={topAmt} onChange={(e) => setTopAmt(Number(e.target.value))} className={`${inputCls} w-28 font-mono-tabular`} />
          <select value={topPay} onChange={(e) => setTopPay(e.target.value as 'Cash' | 'UPI')} className={inputCls}>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
          </select>
          <button
            onClick={async () => {
              await onApi('/topup', 'POST', { username: topTarget, amount: topAmt, paymentMethod: topPay });
              onToast(`Wallet updated for ${topTarget} (${inr(topAmt)} ${topPay})`);
              setTopTarget(null);
              await load();
            }}
            className={primaryCls}
          >
            Confirm Top-Up
          </button>
          <button onClick={() => setTopTarget(null)} className={btnCls}>
            Cancel
          </button>
        </div>
      ) : null}

      <div className="stagger-item hairline overflow-x-auto rounded-xl bg-[#111318] p-4">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
            <tr>
              <th className="p-2.5">Username</th>
              <th className="p-2.5">Full Name</th>
              <th className="p-2.5">Tier</th>
              <th className="p-2.5">Wallet</th>
              <th className="p-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {users.map((u) => (
              <tr key={u.username}>
                <td className="p-2.5 font-mono-tabular font-bold text-[#F3F4F6]">{u.username}</td>
                <td className="p-2.5 text-[#9CA3AF]">{u.fullName || '-'}</td>
                <td className="p-2.5">
                  <select
                    value={u.tier}
                    onChange={async (e) => {
                      await onApi(`/users/${encodeURIComponent(u.username)}/tier`, 'POST', { tier: e.target.value });
                      onToast(`Tier updated for ${u.username}`);
                      await load();
                    }}
                    className={inputCls}
                  >
                    <option value="Member">Member</option>
                    <option value="VIP">VIP</option>
                  </select>
                </td>
                <td className="p-2.5 font-mono-tabular font-bold text-[#10B981]">{inr(u.wallet)}</td>
                <td className="p-2.5">
                  <div className="flex gap-1.5">
                    <button onClick={() => setTopTarget(u.username)} className={primaryCls}>
                      Top up
                    </button>
                    <button
                      onClick={async () => {
                        const pw = window.prompt(`New password for ${u.username} (min 4 chars):`);
                        if (!pw) return;
                        await onApi(`/users/${encodeURIComponent(u.username)}/password`, 'POST', { password: pw });
                        onToast(`Password updated for ${u.username}`);
                      }}
                      className={btnCls}
                    >
                      Reset PW
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PosPage({
  onApi,
  onToast,
  onProductsChanged
}: {
  onApi: ApiFn;
  onToast: (m: string) => void;
  onProductsChanged: () => Promise<void>;
}) {
  const [prods, setProds] = useState<ProductDto[]>([]);
  const [users, setUsers] = useState<UserDto[]>([]);
  const [q, setQ] = useState('');
  const [cart, setCart] = useState<Array<{ id: number; name: string; price: number; qty: number; stock: number }>>([]);
  const [pay, setPay] = useState<'Cash' | 'UPI' | 'Wallet'>('Cash');
  const [who, setWho] = useState('');

  const load = async () => {
    const [p, u] = await Promise.all([onApi<ProductDto[]>('/products'), onApi<UserDto[]>('/users')]);
    setProds(p.filter((x) => x.active));
    setUsers(u);
    if (!who && u[0]) setWho(u[0].username);
  };

  useEffect(() => {
    void load();
  }, []);

  const addCart = (p: ProductDto) => {
    if (p.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.id === p.id);
      if (existing) {
        if (existing.qty >= p.stock) return prev;
        return prev.map((c) => (c.id === p.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { id: p.id, name: p.name, price: p.price, qty: 1, stock: p.stock }];
    });
  };

  const total = cart.reduce((a, c) => a + c.price * c.qty, 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
      <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search snacks & drinks..." className={`${inputCls} mb-3 w-full`} />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {prods
            .filter((p) => !q || `${p.name} ${p.category}`.toLowerCase().includes(q.toLowerCase()))
            .map((p) => (
              <SpotlightCard key={p.id} onClick={() => addCart(p)} className={`cursor-pointer p-3 ${p.stock <= 0 ? 'opacity-50' : ''}`}>
                <div className="font-semibold text-[#F3F4F6]">{p.name}</div>
                <div className="text-[11px] text-[#9CA3AF]">{p.category || '-'}</div>
                <div className="mt-2 font-mono-tabular text-xs font-bold text-[#FF7A00]">
                  {inr(p.price)} &bull; {p.stock} left
                </div>
              </SpotlightCard>
            ))}
        </div>
      </div>

      <div className="stagger-item hairline flex flex-col gap-3 rounded-xl bg-[#111318] p-4">
        <div className="text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">Current Order</div>
        <div className="space-y-2">
          {cart.map((c) => (
            <div key={c.id} className="flex items-center justify-between text-xs">
              <span>{c.name}</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() =>
                    setCart((prev) => prev.map((x) => (x.id === c.id ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0))
                  }
                  className="rounded border border-white/10 p-1"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="font-mono-tabular font-bold">{c.qty}</span>
                <button
                  onClick={() =>
                    setCart((prev) => prev.map((x) => (x.id === c.id && x.qty < x.stock ? { ...x, qty: x.qty + 1 } : x)))
                  }
                  className="rounded border border-white/10 p-1"
                >
                  <Plus className="h-3 w-3" />
                </button>
                <span className="ml-2 font-mono-tabular font-bold text-[#10B981]">{inr(c.price * c.qty)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-auto flex items-center justify-between border-t border-white/[0.07] pt-3">
          <span className="text-xs text-[#9CA3AF]">Total</span>
          <span className="font-mono-tabular text-xl font-extrabold text-[#FF7A00]">{inr(total)}</span>
        </div>

        <div className="flex gap-2">
          <select value={pay} onChange={(e) => setPay(e.target.value as 'Cash' | 'UPI' | 'Wallet')} className={`${inputCls} flex-1`}>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Wallet">Member Wallet</option>
          </select>
          {pay === 'Wallet' ? (
            <select value={who} onChange={(e) => setWho(e.target.value)} className={`${inputCls} flex-1`}>
              {users.map((u) => (
                <option key={u.username} value={u.username}>
                  {u.username} ({inr(u.wallet)})
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="flex gap-2">
          <button onClick={() => setCart([])} className={`${btnCls} flex-1`}>
            Clear
          </button>
          <button
            onClick={async () => {
              if (!cart.length) return;
              const r = await onApi<{ total: number }>('/sales', 'POST', {
                items: cart.map((c) => ({ productId: c.id, qty: c.qty })),
                paymentMethod: pay,
                payment: pay,
                username: pay === 'Wallet' ? who : null
              });
              onToast(`Sale complete: ${inr(r.total)} (${pay})`);
              setCart([]);
              await load();
              await onProductsChanged();
            }}
            className={`${primaryCls} flex-1`}
          >
            Complete Sale
          </button>
        </div>
      </div>
    </div>
  );
}

export function InventoryPage({
  onApi,
  onToast,
  onProductsChanged
}: {
  onApi: ApiFn;
  onToast: (m: string) => void;
  onProductsChanged: () => Promise<void>;
}) {
  const [prods, setProds] = useState<ProductDto[]>([]);
  const [sups, setSups] = useState<SupplierDto[]>([]);
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [cat, setCat] = useState('');
  const [price, setPrice] = useState(50);
  const [stock, setStock] = useState(10);
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editCat, setEditCat] = useState('');
  const [editPrice, setEditPrice] = useState(0);
  const [editStock, setEditStock] = useState(0);

  const load = async () => {
    const [p, s] = await Promise.all([onApi<ProductDto[]>('/products'), onApi<SupplierDto[]>('/suppliers')]);
    setProds(p.filter((x) => x.active));
    setSups(s);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="stagger-item hairline flex flex-wrap items-center gap-2 rounded-xl bg-[#111318] p-4">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Item name" className={inputCls} />
        <input value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Category" className={inputCls} />
        <input type="number" value={price} onChange={(e) => setPrice(Number(e.target.value) || 0)} placeholder="INR" className={`${inputCls} w-24 font-mono-tabular`} />
        <input type="number" value={stock} onChange={(e) => setStock(Number(e.target.value) || 0)} placeholder="Stock" className={`${inputCls} w-24 font-mono-tabular`} />
        <button
          onClick={async () => {
            if (!name.trim()) return;
            await onApi('/products', 'POST', { id: 0, name, category: cat, price, reorderLevel: 5, stock });
            setName('');
            setCat('');
            onToast('Item added');
            await load();
            await onProductsChanged();
          }}
          className={primaryCls}
        >
          + Add Item
        </button>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter..." className={`${inputCls} ml-auto`} />
      </div>

      <div className="stagger-item hairline overflow-x-auto rounded-xl bg-[#111318] p-4">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
            <tr>
              <th className="p-2.5">Item</th>
              <th className="p-2.5">Category</th>
              <th className="p-2.5">Price</th>
              <th className="p-2.5">Stock</th>
              <th className="p-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {prods
              .filter((p) => !q || `${p.name} ${p.category}`.toLowerCase().includes(q.toLowerCase()))
              .map((p) =>
                editId === p.id ? (
                  <tr key={p.id} className="bg-white/[0.02]">
                    <td className="p-2">
                      <input value={editName} onChange={(e) => setEditName(e.target.value)} className={`${inputCls} w-full`} />
                    </td>
                    <td className="p-2">
                      <input value={editCat} onChange={(e) => setEditCat(e.target.value)} className={`${inputCls} w-full`} />
                    </td>
                    <td className="p-2">
                      <input type="number" value={editPrice} onChange={(e) => setEditPrice(Number(e.target.value) || 0)} className={`${inputCls} w-20 font-mono-tabular`} />
                    </td>
                    <td className="p-2">
                      <input type="number" value={editStock} onChange={(e) => setEditStock(Number(e.target.value) || 0)} className={`${inputCls} w-20 font-mono-tabular`} />
                    </td>
                    <td className="p-2">
                      <div className="flex gap-1.5">
                        <button
                          onClick={async () => {
                            if (!editName.trim()) return;
                            await onApi('/products', 'POST', {
                              id: p.id,
                              name: editName.trim(),
                              category: editCat.trim(),
                              price: editPrice,
                              reorderLevel: p.reorderLevel,
                              stock: editStock
                            });
                            setEditId(null);
                            onToast(`Updated ${editName.trim()}`);
                            await load();
                            await onProductsChanged();
                          }}
                          className={primaryCls}
                        >
                          Save
                        </button>
                        <button onClick={() => setEditId(null)} className={btnCls}>
                          Cancel
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={p.id}>
                    <td className="p-2.5 font-semibold">{p.name}</td>
                    <td className="p-2.5 text-[#9CA3AF]">{p.category || '-'}</td>
                    <td className="p-2.5 font-mono-tabular">{inr(p.price)}</td>
                    <td className="p-2.5">
                      <StatusBadge
                        status={p.stock <= 0 ? 'Offline' : p.stock <= p.reorderLevel ? 'Paused' : 'Active'}
                        label={String(p.stock)}
                      />
                    </td>
                    <td className="p-2.5">
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => {
                            setEditId(p.id);
                            setEditName(p.name);
                            setEditCat(p.category || '');
                            setEditPrice(p.price);
                            setEditStock(p.stock);
                          }}
                          className={btnCls}
                        >
                          Edit
                        </button>
                        <button
                          onClick={async () => {
                            const qty = Number(window.prompt(`Stock in qty for ${p.name}:`, '10'));
                            if (!qty) return;
                            await onApi('/stockin', 'POST', { productId: p.id, qty, unitCost: 0, supplierId: sups[0]?.id ?? null });
                            onToast(`Added ${qty} stock to ${p.name}`);
                            await load();
                            await onProductsChanged();
                          }}
                          className={primaryCls}
                        >
                          Stock in
                        </button>
                        <button
                          onClick={async () => {
                            await onApi(`/products/${p.id}`, 'DELETE');
                            await load();
                            await onProductsChanged();
                          }}
                          className="rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/10 px-2.5 py-1 text-xs font-bold text-[#F87171]"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SuppliersPage({ onApi, onToast }: { onApi: ApiFn; onToast: (m: string) => void }) {
  const [sups, setSups] = useState<SupplierDto[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const load = async () => setSups(await onApi<SupplierDto[]>('/suppliers'));
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="stagger-item hairline flex flex-wrap gap-2 rounded-xl bg-[#111318] p-4">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Supplier name" className={inputCls} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" className={inputCls} />
        <button
          onClick={async () => {
            if (!name.trim()) return;
            await onApi('/suppliers', 'POST', { id: 0, name, phone });
            setName('');
            setPhone('');
            onToast('Supplier saved');
            await load();
          }}
          className={primaryCls}
        >
          + Add Supplier
        </button>
      </div>
      <div className="stagger-item hairline overflow-x-auto rounded-xl bg-[#111318] p-4">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
            <tr>
              <th className="p-2.5">Name</th>
              <th className="p-2.5">Phone</th>
              <th className="p-2.5"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {sups.map((s) => (
              <tr key={s.id}>
                <td className="p-2.5 font-semibold">{s.name}</td>
                <td className="p-2.5 font-mono-tabular text-[#9CA3AF]">{s.phone || '-'}</td>
                <td className="p-2.5 text-right">
                  <button
                    onClick={async () => {
                      await onApi(`/suppliers/${s.id}`, 'DELETE');
                      await load();
                    }}
                    className="rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/10 px-2.5 py-1 text-xs font-bold text-[#F87171]"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SalesPage({ onApi }: { onApi: ApiFn }) {
  const now = new Date();
  const [from, setFrom] = useState(new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10));
  const [to, setTo] = useState(now.toISOString().slice(0, 10));
  const [rows, setRows] = useState<SaleRow[]>([]);

  useEffect(() => {
    const end = new Date(to);
    end.setDate(end.getDate() + 1);
    void onApi<SaleRow[]>(`/sales?from=${from}&to=${end.toISOString().slice(0, 10)}`).then(setRows);
  }, [from, to]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <KpiCard label="POS Sales" value={rows.length} />
        <KpiCard label="POS Revenue" value={rows.reduce((a, s) => a + s.total, 0)} currency accentClass="text-[#10B981]" />
      </div>
      <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
        <div className="mb-3 flex justify-end gap-2 text-xs text-[#9CA3AF]">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
              <tr>
                <th className="p-2.5">ID</th>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Customer</th>
                <th className="p-2.5">Payment</th>
                <th className="p-2.5">Items</th>
                <th className="p-2.5">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className="p-2.5 font-mono-tabular">#{s.id}</td>
                  <td className="p-2.5 text-[#9CA3AF]">{fdt(s.at)}</td>
                  <td className="p-2.5">{s.customer}</td>
                  <td className="p-2.5">{s.paymentMethod || s.payment}</td>
                  <td className="p-2.5">{parseOrderItems(s.items)}</td>
                  <td className="p-2.5 font-mono-tabular font-bold text-[#10B981]">{inr(s.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ActivityPage({ onApi }: { onApi: ApiFn }) {
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const load = async () => setRows(await onApi<ActivityRow[]>('/activity'));
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="stagger-item hairline rounded-xl bg-[#111318] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs text-[#9CA3AF]">Live foreground app &amp; window title on active stations.</span>
        <button onClick={() => void load()} className={`${btnCls} inline-flex items-center gap-1`}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
            <tr>
              <th className="p-2.5">PC</th>
              <th className="p-2.5">Customer</th>
              <th className="p-2.5">Program</th>
              <th className="p-2.5">Window Title</th>
              <th className="p-2.5">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {rows.map((r) => (
              <tr key={r.pc}>
                <td className="p-2.5 font-mono-tabular font-bold">{r.pc}</td>
                <td className="p-2.5">{r.customer}</td>
                <td className="p-2.5 text-[#FF7A00]">{r.app || '-'}</td>
                <td className="p-2.5 text-[#D1D5DB]">{r.title || '-'}</td>
                <td className="p-2.5 text-[#9CA3AF]">{fdt(r.at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ChatPage({ onApi, stations, liveMsg }: { onApi: ApiFn; stations: StationDto[]; liveMsg?: ChatMsgDto | null }) {
  const [msgs, setMsgs] = useState<ChatMsgDto[]>([]);
  const [sel, setSel] = useState(stations[0]?.name ?? 'PC-01');
  const [text, setText] = useState('');

  const poll = async () => {
    const list = await onApi<ChatMsgDto[]>('/chat?afterId=0');
    setMsgs(list);
  };

  useEffect(() => {
    void poll();
    const id = window.setInterval(() => void poll(), 3000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!liveMsg) return;
    setMsgs((prev) => (prev.some((m) => m.id === liveMsg.id) ? prev : [...prev, liveMsg]));
    if (!liveMsg.fromStaff) setSel(liveMsg.pc);
  }, [liveMsg]);

  const send = async () => {
    if (!text.trim() || !sel.trim()) return;
    await onApi('/chat', 'POST', { pc: sel, text });
    setText('');
    await poll();
  };

  const pcs = [...new Set([...stations.map((s) => s.name), ...msgs.map((m) => m.pc)])];
  const mine = msgs.filter((m) => m.pc === sel);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_1fr]">
      <div className="stagger-item hairline space-y-1.5 rounded-xl bg-[#111318] p-3">
        {pcs.map((pc) => (
          <button
            key={pc}
            onClick={() => setSel(pc)}
            className={`block w-full rounded-lg border px-3 py-2 text-left font-mono-tabular text-xs font-bold ${
              pc === sel ? 'border-[#FF7A00] bg-[#FF7A00]/15 text-[#FF7A00]' : 'border-white/5 bg-[#090A0D] text-[#9CA3AF]'
            }`}
          >
            {pc}
          </button>
        ))}
      </div>

      <div className="stagger-item hairline flex flex-col rounded-xl bg-[#111318] p-4">
        <div className="mb-3 h-80 space-y-2 overflow-y-auto rounded-lg border border-white/[0.06] bg-[#090A0D] p-3">
          {mine.map((m) => (
            <div key={m.id} className={`flex ${m.fromStaff ? 'justify-end' : 'justify-start'}`}>
              <span
                className={`rounded-lg px-3 py-1.5 text-xs ${
                  m.fromStaff ? 'bg-[#FF7A00] font-semibold text-[#090A0D]' : 'bg-[#181B24] text-[#F3F4F6]'
                }`}
              >
                {m.fromStaff ? 'Staff: ' : `${m.pc}: `}
                {m.text}
              </span>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void send();
            }}
            placeholder={`Message ${sel}...`}
            className={`${inputCls} flex-1`}
          />
          <button onClick={() => void send()} className={`${primaryCls} inline-flex items-center gap-1.5`}>
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

export function RemotePage({ stations, onToast }: { stations: StationDto[]; onToast: (m: string) => void }) {
  const downloadRdp = (p: StationDto) => {
    const blob = new Blob([`full address:s:${p.ip}\r\nprompt for credentials:i:1\r\n`], { type: 'application/x-rdp' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${p.name}.rdp`;
    a.click();
  };

  return (
    <div className="stagger-item hairline overflow-x-auto rounded-xl bg-[#111318] p-4">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#9CA3AF]">
          <tr>
            <th className="p-2.5">Station</th>
            <th className="p-2.5">Type</th>
            <th className="p-2.5">IP</th>
            <th className="p-2.5">MAC</th>
            <th className="p-2.5">Status</th>
            <th className="p-2.5">Connect</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05]">
          {stations.map((p) => {
            const pill = pillFor(p);
            return (
              <tr key={p.name}>
                <td className="p-2.5 font-mono-tabular font-bold">{p.name}</td>
                <td className="p-2.5">
                  <StatusBadge status={p.stationType || 'PC'} />
                </td>
                <td className="p-2.5 font-mono-tabular text-[#9CA3AF]">{p.ip || '-'}</td>
                <td className="p-2.5 font-mono-tabular text-[#9CA3AF]">{p.macAddress || '-'}</td>
                <td className="p-2.5">
                  <StatusBadge status={pill.key} label={pill.label} />
                </td>
                <td className="p-2.5">
                  {p.ip ? (
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => {
                          void navigator.clipboard.writeText(p.ip);
                          onToast(`Copied ${p.ip}`);
                        }}
                        className={`${btnCls} inline-flex items-center gap-1`}
                      >
                        <Copy className="h-3 w-3" />
                        Copy IP
                      </button>
                      <button onClick={() => downloadRdp(p)} className={`${btnCls} inline-flex items-center gap-1`}>
                        <Download className="h-3 w-3" />
                        .rdp
                      </button>
                    </div>
                  ) : (
                    '-'
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function WallpaperPage({
  adminKey,
  onToast,
  demoMode = false
}: {
  adminKey: string;
  onToast: (m: string) => void;
  demoMode?: boolean;
}) {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);

  const load = async () => {
    if (demoMode) {
      setImgUrl('/assets/topg_logo.png');
      return;
    }
    const r = await fetch('/api/admin/wallpaper', { headers: { 'X-Admin-Key': adminKey } });
    setImgUrl(r.ok ? URL.createObjectURL(await r.blob()) : null);
  };

  useEffect(() => {
    void load();
  }, [demoMode]);

  return (
    <div className="stagger-item hairline space-y-3 rounded-xl bg-[#111318] p-4">
      <div className="text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">Lock-Screen Wallpaper</div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className={inputCls} />
        <button
          onClick={async () => {
            if (!file) return;
            if (demoMode) {
              setImgUrl(URL.createObjectURL(file));
              onToast('Demo: Lock-screen wallpaper preview updated');
              return;
            }
            const r = await fetch('/api/admin/wallpaper', {
              method: 'POST',
              headers: { 'X-Admin-Key': adminKey, 'Content-Type': file.type || 'image/jpeg' },
              body: file
            });
            if (!r.ok) {
              onToast(await r.text());
              return;
            }
            onToast('Wallpaper uploaded — clients notified');
            await load();
          }}
          className={primaryCls}
        >
          Upload
        </button>
        <button
          onClick={async () => {
            if (demoMode) {
              setImgUrl('/assets/topg_logo.png');
              onToast('Demo: Reset to bundled Top G wallpaper');
              return;
            }
            await fetch('/api/admin/wallpaper', { method: 'DELETE', headers: { 'X-Admin-Key': adminKey } });
            onToast('Wallpaper removed');
            await load();
          }}
          className={btnCls}
        >
          Remove
        </button>
      </div>
      {imgUrl ? <img src={imgUrl} alt="Wallpaper preview" className="max-h-72 rounded-xl border border-white/10" /> : <div className="text-xs text-[#6B7280]">Using bundled Top G wallpaper.</div>}
    </div>
  );
}

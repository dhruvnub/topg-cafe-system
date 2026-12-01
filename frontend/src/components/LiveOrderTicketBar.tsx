import { useState } from 'react';
import { Check, Copy, Ticket, UtensilsCrossed, X } from 'lucide-react';
import type { OrderDto, TicketDto } from '../types';
import { inr, parseOrderItems } from '../lib/api';
import { DecryptedText } from './ReactivePrimitives';

interface Props {
  pendingOrders: OrderDto[];
  onDeliverOrder: (id: number) => Promise<void>;
  onCancelOrder: (id: number) => Promise<void>;
  onGenerateVoucher: (minutes: number, paymentMethod: string) => Promise<TicketDto | null>;
}

export function LiveOrderTicketBar({
  pendingOrders,
  onDeliverOrder,
  onCancelOrder,
  onGenerateVoucher
}: Props) {
  const [payMethod, setPayMethod] = useState<'Cash' | 'UPI'>('Cash');
  const [lastVoucher, setLastVoucher] = useState<TicketDto | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyMin, setBusyMin] = useState<number | null>(null);

  const handleQuick = async (minutes: number) => {
    setBusyMin(minutes);
    setCopied(false);
    try {
      const tk = await onGenerateVoucher(minutes, payMethod);
      if (tk) setLastVoucher(tk);
    } finally {
      setBusyMin(null);
    }
  };

  const handleCopy = async () => {
    if (!lastVoucher) return;
    try {
      await navigator.clipboard.writeText(lastVoucher.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section className="grid grid-cols-1 gap-3 border-b border-white/[0.07] bg-[#0B0C10] px-5 py-3 xl:grid-cols-[1.35fr_1fr]">
      {/* Incoming Desk QR Orders */}
      <div className="hairline flex min-w-0 flex-col justify-between gap-2 rounded-xl bg-[#111318] px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
            <UtensilsCrossed className="h-3.5 w-3.5 text-[#FF7A00]" />
            <span>Incoming Desk QR Orders</span>
          </div>
          <span className="rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[#FBBF24]">
            {pendingOrders.length} Pending
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {pendingOrders.length === 0 ? (
            <span className="text-xs text-[#6B7280]">No pending desk snack orders.</span>
          ) : (
            pendingOrders.map((o) => (
              <div
                key={o.id}
                className="flex shrink-0 items-center gap-2.5 rounded-lg border border-[#FF7A00]/45 bg-[#161922] px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono-tabular font-bold text-[#FF7A00]">
                    #{o.id} {o.stationName}
                  </span>{' '}
                  <span className="text-[#9CA3AF]">{parseOrderItems(o.itemsJson)}</span>{' '}
                  {o.note ? <span className="text-[11px] italic text-[#FBBF24]">({o.note}) </span> : null}
                  <span className="font-mono-tabular font-bold text-[#10B981]">{inr(o.total)}</span>{' '}
                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-[#D1D5DB]">
                    {o.paymentMethod}
                  </span>
                </div>
                <button
                  onClick={() => void onDeliverOrder(o.id)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#FF7A00] px-2 py-1 text-[11px] font-bold text-[#090A0D] transition hover:bg-[#FF922B]"
                >
                  <Check className="h-3 w-3" />
                  Deliver
                </button>
                <button
                  onClick={() => void onCancelOrder(o.id)}
                  className="inline-flex items-center rounded-md border border-[#EF4444]/40 bg-[#EF4444]/15 p-1 text-[#F87171] transition hover:bg-[#EF4444]/25"
                  title="Cancel order"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 1-Click 6-Digit Voucher Bar */}
      <div className="hairline flex flex-col justify-between gap-2 rounded-xl bg-[#111318] px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
            <Ticket className="h-3.5 w-3.5 text-[#FF7A00]" />
            <span>1-Click 6-Digit Voucher</span>
          </div>
          {lastVoucher ? (
            <div className="flex items-center gap-2">
              <span className="rounded-md border border-[#FF7A00]/45 bg-[#FF7A00]/15 px-2.5 py-0.5 text-sm font-extrabold tracking-widest text-[#FF7A00]">
                <DecryptedText text={lastVoucher.code} />
              </span>
              <span className="font-mono-tabular text-[11px] text-[#9CA3AF]">
                {lastVoucher.minutes}m &bull; {inr(lastVoucher.amountInr)}
              </span>
              <button
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#181B24] px-2 py-0.5 text-[11px] font-semibold text-[#F3F4F6] hover:border-[#FF7A00]/50"
              >
                {copied ? <Check className="h-3 w-3 text-[#10B981]" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-[#6B7280]">Instant Walk-In rate code</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={payMethod}
            onChange={(e) => setPayMethod(e.target.value as 'Cash' | 'UPI')}
            className="rounded-lg border border-white/10 bg-[#090A0D] px-2.5 py-1 text-xs font-semibold text-[#F3F4F6] focus:border-[#FF7A00] focus:outline-none"
          >
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
          </select>
          {[
            [30, '+30m'],
            [60, '+1h'],
            [120, '+2h'],
            [180, '+3h']
          ].map(([mins, label]) => (
            <button
              key={mins}
              disabled={busyMin !== null}
              onClick={() => void handleQuick(mins as number)}
              className="rounded-lg bg-[#FF7A00] px-2.5 py-1 font-mono-tabular text-xs font-bold text-[#090A0D] transition hover:bg-[#FF922B] disabled:opacity-50"
            >
              {busyMin === mins ? '...' : label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { inr } from '../lib/api';

/**
 * Low-contrast animated obsidian dot-grid and subtle Top G orange aurora pulse.
 */
export function DotGridAurora({ className = '' }: { className?: string }) {
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      <div className="obsidian-dot-grid absolute inset-0" />
      <div
        className="absolute -top-32 left-1/2 h-80 w-[44rem] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(255,122,0,0.14) 0%, rgba(255,122,0,0) 70%)' }}
      />
    </div>
  );
}

/**
 * ReactBits-inspired SpotlightCard with cursor-tracking Top G orange glow (#FF7A00 at ~10%)
 * updated directly via CSS variables without React re-renders.
 */
export function SpotlightCard({
  children,
  className = '',
  onClick,
  style
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      onClick={onClick}
      style={style}
      className={`spotlight-card rounded-xl ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Smooth GSAP CountUp rolling value for KPI counters and ₹ totals.
 */
export function CountUpValue({
  value,
  currency = false,
  className = ''
}: {
  value: number;
  currency?: boolean;
  className?: string;
}) {
  const prevRef = useRef<number>(0);
  const [display, setDisplay] = useState<number>(value);

  useEffect(() => {
    const obj = { v: prevRef.current };
    const tween = gsap.to(obj, {
      v: value,
      duration: 0.28,
      ease: 'power2.out',
      onUpdate: () => setDisplay(obj.v),
      onComplete: () => {
        prevRef.current = value;
        setDisplay(value);
      }
    });
    return () => {
      tween.kill();
    };
  }, [value]);

  return (
    <span className={`font-mono-tabular ${className}`}>
      {currency ? inr(display) : Math.round(display).toLocaleString('en-IN')}
    </span>
  );
}

const SCRAMBLE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * DecryptedText scramble-reveal for 6-digit TGXXXX voucher codes.
 */
export function DecryptedText({ text, className = '' }: { text: string; className?: string }) {
  const [shown, setShown] = useState(text);

  useEffect(() => {
    if (!text) {
      setShown('');
      return;
    }
    let frame = 0;
    const totalFrames = 14;
    const id = window.setInterval(() => {
      frame++;
      const locked = Math.floor((frame / totalFrames) * text.length);
      const out = text
        .split('')
        .map((ch, idx) => (idx < locked ? ch : SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)]))
        .join('');
      setShown(out);
      if (frame >= totalFrames) {
        window.clearInterval(id);
        setShown(text);
      }
    }, 22);
    return () => window.clearInterval(id);
  }, [text]);

  return <span className={`font-mono-tabular ${className}`}>{shown}</span>;
}

export function KpiCard({
  label,
  value,
  currency = false,
  sub,
  accentClass = 'text-[#F3F4F6]'
}: {
  label: string;
  value: number;
  currency?: boolean;
  sub?: string;
  accentClass?: string;
}) {
  return (
    <div className="stagger-item hairline rounded-xl bg-[#111318] px-4 py-3.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${accentClass}`}>
        <CountUpValue value={value} currency={currency} />
      </div>
      {sub ? <div className="mt-0.5 text-xs text-[#6B7280]">{sub}</div> : null}
    </div>
  );
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const palette: Record<string, string> = {
    Available: 'bg-[#3B82F6]/15 text-[#93C5FD] border-[#3B82F6]/35',
    Unused: 'bg-[#3B82F6]/15 text-[#93C5FD] border-[#3B82F6]/35',
    Delivered: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40',
    Active: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40',
    Occupied: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40',
    LowTime: 'bg-[#FF7A00]/20 text-[#FF922B] border-[#FF7A00]/50',
    Paused: 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/45',
    Pending: 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/45',
    Redeemed: 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/45',
    Offline: 'bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/35',
    Expired: 'bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/35',
    Cancelled: 'bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/35',
    Console: 'bg-[#FF7A00]/15 text-[#FF7A00] border-[#FF7A00]/40',
    PC: 'bg-[#3B82F6]/15 text-[#93C5FD] border-[#3B82F6]/35'
  };
  const cls = palette[status] || 'bg-white/5 text-[#9CA3AF] border-white/10';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${cls}`}>
      {label ?? status}
    </span>
  );
}

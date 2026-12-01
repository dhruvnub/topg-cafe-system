import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { inr } from '../bridge';

export function DotGridAurora({ className = '' }: { className?: string }) {
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      <div className="obsidian-dot-grid absolute inset-0" />
      <div
        className="absolute -top-28 left-1/3 h-80 w-[40rem] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(255,122,0,0.13) 0%, rgba(255,122,0,0) 72%)' }}
      />
    </div>
  );
}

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
      className={`spotlight-card ${className}`}
    >
      {children}
    </div>
  );
}

export function Magnet({
  children,
  strength = 0.22,
  className = '',
  disabled = false
}: {
  children: React.ReactNode;
  strength?: number;
  className?: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (disabled || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) * strength;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * strength;
    gsap.to(ref.current, { x: dx, y: dy, duration: 0.25, ease: 'power2.out' });
  };

  const onLeave = () => {
    if (!ref.current) return;
    gsap.to(ref.current, { x: 0, y: 0, duration: 0.4, ease: 'elastic.out(1, 0.5)' });
  };

  return (
    <div ref={ref} onMouseMove={onMove} onMouseLeave={onLeave} className={`inline-block ${className}`}>
      {children}
    </div>
  );
}

const SCRAMBLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function DecryptedText({
  text,
  className = '',
  speed = 28
}: {
  text: string;
  className?: string;
  speed?: number;
}) {
  const [out, setOut] = useState(text);

  useEffect(() => {
    if (!text) {
      setOut('');
      return;
    }
    let step = 0;
    const total = text.length + 5;
    const id = window.setInterval(() => {
      step++;
      const revealed = Math.max(0, step - 4);
      const next = text
        .split('')
        .map((ch, idx) => {
          if (ch === '-' || ch === ' ') return ch;
          if (idx < revealed) return ch;
          return SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)];
        })
        .join('');
      setOut(next);
      if (step >= total) {
        window.clearInterval(id);
        setOut(text);
      }
    }, speed);

    return () => window.clearInterval(id);
  }, [text, speed]);

  return <span className={`font-mono-tabular ${className}`}>{out}</span>;
}

export function CountUpCurrency({
  value,
  className = ''
}: {
  value: number;
  className?: string;
}) {
  const prevRef = useRef(value);
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const obj = { v: prevRef.current };
    const tween = gsap.to(obj, {
      v: value,
      duration: 0.35,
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

  return <span className={`font-mono-tabular ${className}`}>{inr(display)}</span>;
}

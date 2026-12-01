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

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const daysAgoDate = (d: number) => {
  const dt = new Date();
  dt.setDate(dt.getDate() - d);
  return dt.toISOString().slice(0, 10);
};

interface DemoStore {
  stations: StationDto[];
  orders: OrderDto[];
  tickets: TicketDto[];
  products: ProductDto[];
  suppliers: SupplierDto[];
  users: UserDto[];
  pricing: PricingRuleDto[];
  billings: BillingRow[];
  sales: SaleRow[];
  activity: ActivityRow[];
  chats: ChatMsgDto[];
  backups: BackupSnapshotDto[];
  nextId: number;
  lastTickAt: number;
}

function createInitialStore(): DemoStore {
  const now = Date.now();
  return {
    nextId: 200,
    lastTickAt: now,
    stations: [
      {
        id: 1,
        name: 'PC-01',
        stationType: 'PC',
        ip: '192.168.1.101',
        macAddress: 'AA:BB:CC:10:01:01',
        online: true,
        status: 'Occupied',
        activeApp: 'VALORANT-Win64-Shipping.exe',
        activeTitle: 'VALORANT — Competitive (Ascent)',
        session: {
          customer: 'Aarav Sharma',
          tier: 'Member',
          mode: 'Fixed',
          startedAt: minsAgo(42),
          purchased: 120,
          elapsed: 42,
          remaining: 78,
          amount: 110,
          paused: false
        }
      },
      {
        id: 2,
        name: 'PC-02',
        stationType: 'PC',
        ip: '192.168.1.102',
        macAddress: 'AA:BB:CC:10:01:02',
        online: true,
        status: 'Occupied',
        activeApp: 'cs2.exe',
        activeTitle: 'Counter-Strike 2 — Mirage',
        session: {
          customer: 'Kabir Verma',
          tier: 'VIP',
          mode: 'Wallet',
          startedAt: minsAgo(55),
          purchased: 180,
          elapsed: 55,
          remaining: 125,
          amount: 82.5,
          paused: false
        }
      },
      {
        id: 3,
        name: 'PC-03',
        stationType: 'PC',
        ip: '192.168.1.103',
        macAddress: 'AA:BB:CC:10:01:03',
        online: true,
        status: 'Occupied',
        activeApp: 'GTA5.exe',
        activeTitle: 'Grand Theft Auto V — Online',
        session: {
          customer: 'Walk-in #14',
          tier: 'WalkIn',
          mode: 'Open',
          startedAt: minsAgo(36),
          purchased: 0,
          elapsed: 36,
          remaining: null,
          amount: 42,
          paused: false
        }
      },
      {
        id: 4,
        name: 'PC-04',
        stationType: 'PC',
        ip: '192.168.1.104',
        macAddress: 'AA:BB:CC:10:01:04',
        online: true,
        status: 'Occupied',
        activeApp: 'VALORANT-Win64-Shipping.exe',
        activeTitle: 'VALORANT — Deathmatch',
        session: {
          customer: 'TG4829',
          tier: 'WalkIn',
          mode: 'Fixed',
          startedAt: minsAgo(56.5),
          purchased: 60,
          elapsed: 56.5,
          remaining: 3.5,
          amount: 70,
          paused: false
        }
      },
      {
        id: 5,
        name: 'PC-05',
        stationType: 'PC',
        ip: '192.168.1.105',
        macAddress: 'AA:BB:CC:10:01:05',
        online: true,
        status: 'Occupied',
        activeApp: 'chrome.exe',
        activeTitle: 'FACEIT — Match Lobby',
        session: {
          customer: 'Rohan Mehta',
          tier: 'VIP',
          mode: 'Fixed',
          startedAt: minsAgo(25),
          purchased: 120,
          elapsed: 25,
          remaining: 95,
          amount: 170,
          paused: false
        }
      },
      {
        id: 6,
        name: 'PC-06',
        stationType: 'PC',
        ip: '192.168.1.106',
        macAddress: 'AA:BB:CC:10:01:06',
        online: true,
        status: 'Paused',
        activeApp: 'Discord.exe',
        activeTitle: 'Discord — Voice Channel',
        session: {
          customer: 'Zoya Khan',
          tier: 'Member',
          mode: 'Fixed',
          startedAt: minsAgo(48),
          purchased: 120,
          elapsed: 32,
          remaining: 88,
          amount: 110,
          paused: true
        }
      },
      {
        id: 7,
        name: 'PC-07',
        stationType: 'PC',
        ip: '192.168.1.107',
        macAddress: 'AA:BB:CC:10:01:07',
        online: true,
        status: 'Available',
        activeApp: null,
        activeTitle: null,
        session: null
      },
      {
        id: 8,
        name: 'PC-08',
        stationType: 'PC',
        ip: '192.168.1.108',
        macAddress: 'AA:BB:CC:10:01:08',
        online: true,
        status: 'Available',
        activeApp: null,
        activeTitle: null,
        session: null
      },
      {
        id: 9,
        name: 'PS5-01',
        stationType: 'Console',
        ip: '',
        macAddress: 'CC:DD:EE:55:00:01',
        online: true,
        status: 'Occupied',
        activeApp: 'EA SPORTS FC 25',
        activeTitle: '4K OLED Lounge — 2 Controllers',
        session: {
          customer: 'Vikram & Dev',
          tier: 'VIP',
          mode: 'Fixed',
          startedAt: minsAgo(28),
          purchased: 60,
          elapsed: 28,
          remaining: 32,
          amount: 90,
          paused: false
        }
      },
      {
        id: 10,
        name: 'PS5-02',
        stationType: 'Console',
        ip: '',
        macAddress: 'CC:DD:EE:55:00:02',
        online: true,
        status: 'Available',
        activeApp: null,
        activeTitle: null,
        session: null
      }
    ],
    products: [
      { id: 1, name: 'Red Bull 250ml', category: 'Energy Drinks', price: 125, stock: 22, reorderLevel: 6, active: true },
      { id: 2, name: 'Classic Masala Maggi', category: 'Hot Snacks', price: 65, stock: 28, reorderLevel: 8, active: true },
      { id: 3, name: 'Cold Coffee', category: 'Beverages', price: 95, stock: 16, reorderLevel: 5, active: true },
      { id: 4, name: 'Peri Peri Fries', category: 'Hot Snacks', price: 110, stock: 14, reorderLevel: 5, active: true },
      { id: 5, name: 'Monster Ultra Zero', category: 'Energy Drinks', price: 130, stock: 11, reorderLevel: 5, active: true },
      { id: 6, name: 'Lays Classic Salted', category: 'Chips', price: 30, stock: 34, reorderLevel: 10, active: true },
      { id: 7, name: 'Chicken Club Sandwich', category: 'Hot Snacks', price: 150, stock: 4, reorderLevel: 5, active: true },
      { id: 8, name: 'Thums Up 300ml', category: 'Beverages', price: 45, stock: 25, reorderLevel: 8, active: true }
    ],
    suppliers: [
      { id: 1, name: 'Metro Cash & Carry Beverages', phone: '+91 98201 44110' },
      { id: 2, name: 'Arena Fresh Kitchen Supply', phone: '+91 98114 77230' }
    ],
    orders: [
      {
        id: 104,
        stationName: 'PC-02',
        stationId: 2,
        customer: 'Kabir Verma',
        itemsJson: JSON.stringify([
          { qty: 1, name: 'Red Bull 250ml' },
          { qty: 1, name: 'Classic Masala Maggi' }
        ]),
        total: 190,
        paymentMethod: 'UPI',
        status: 'Pending',
        note: 'Extra masala',
        createdAt: minsAgo(3),
        updatedAt: null
      },
      {
        id: 105,
        stationName: 'PS5-01',
        stationId: 9,
        customer: 'Vikram & Dev',
        itemsJson: JSON.stringify([
          { qty: 2, name: 'Cold Coffee' },
          { qty: 1, name: 'Peri Peri Fries' }
        ]),
        total: 300,
        paymentMethod: 'Cash',
        status: 'Pending',
        note: '2 straws',
        createdAt: minsAgo(1),
        updatedAt: null
      },
      {
        id: 103,
        stationName: 'PC-01',
        stationId: 1,
        customer: 'Aarav Sharma',
        itemsJson: JSON.stringify([{ qty: 1, name: 'Monster Ultra Zero' }]),
        total: 130,
        paymentMethod: 'Wallet',
        status: 'Delivered',
        note: 'Chilled',
        createdAt: minsAgo(31),
        updatedAt: minsAgo(27)
      },
      {
        id: 102,
        stationName: 'PC-05',
        stationId: 5,
        customer: 'Rohan Mehta',
        itemsJson: JSON.stringify([{ qty: 1, name: 'Chicken Club Sandwich' }]),
        total: 150,
        paymentMethod: 'UPI',
        status: 'Delivered',
        note: '',
        createdAt: minsAgo(52),
        updatedAt: minsAgo(46)
      }
    ],
    tickets: [
      {
        id: 1,
        code: 'TG4829',
        minutes: 60,
        amountInr: 70,
        paymentMethod: 'Cash',
        status: 'Redeemed',
        createdAt: minsAgo(62),
        redeemedAt: minsAgo(57),
        voidedAt: null,
        redeemedByStationId: 4,
        stationName: 'PC-04'
      },
      {
        id: 2,
        code: 'TG7391',
        minutes: 120,
        amountInr: 130,
        paymentMethod: 'UPI',
        status: 'Unused',
        createdAt: minsAgo(18),
        redeemedAt: null,
        voidedAt: null,
        redeemedByStationId: null,
        stationName: null
      },
      {
        id: 3,
        code: 'TG2194',
        minutes: 30,
        amountInr: 40,
        paymentMethod: 'Cash',
        status: 'Unused',
        createdAt: minsAgo(10),
        redeemedAt: null,
        voidedAt: null,
        redeemedByStationId: null,
        stationName: null
      },
      {
        id: 4,
        code: 'TG9052',
        minutes: 180,
        amountInr: 180,
        paymentMethod: 'Cash',
        status: 'Expired',
        createdAt: minsAgo(140),
        redeemedAt: null,
        voidedAt: minsAgo(130),
        redeemedByStationId: null,
        stationName: null
      }
    ],
    users: [
      { username: 'aarav_gg', fullName: 'Aarav Sharma', tier: 'Member', wallet: 640 },
      { username: 'kabir_fps', fullName: 'Kabir Verma', tier: 'VIP', wallet: 1450 },
      { username: 'rohan_vip', fullName: 'Rohan Mehta', tier: 'VIP', wallet: 920 },
      { username: 'zoya_esports', fullName: 'Zoya Khan', tier: 'Member', wallet: 380 }
    ],
    pricing: [
      { id: 1, tier: 'WalkIn', minutes: 30, price: 40 },
      { id: 2, tier: 'WalkIn', minutes: 60, price: 70 },
      { id: 3, tier: 'WalkIn', minutes: 120, price: 130 },
      { id: 4, tier: 'WalkIn', minutes: 180, price: 180 },
      { id: 5, tier: 'Member', minutes: 60, price: 60 },
      { id: 6, tier: 'Member', minutes: 120, price: 110 },
      { id: 7, tier: 'Member', minutes: 300, price: 250 },
      { id: 8, tier: 'VIP', minutes: 60, price: 90 },
      { id: 9, tier: 'VIP', minutes: 120, price: 170 },
      { id: 10, tier: 'VIP', minutes: 300, price: 400 }
    ],
    billings: [
      { id: 501, pc: 'PC-01', customer: 'Aarav Sharma', tier: 'Member', mode: 'Fixed', active: true, minutes: 42, amount: 110, at: minsAgo(42) },
      { id: 502, pc: 'PC-02', customer: 'Kabir Verma', tier: 'VIP', mode: 'Wallet', active: true, minutes: 55, amount: 82.5, at: minsAgo(55) },
      { id: 503, pc: 'PC-07', customer: 'Siddharth R.', tier: 'WalkIn', mode: 'Fixed', active: false, minutes: 120, amount: 130, at: minsAgo(195) },
      { id: 504, pc: 'PS5-02', customer: 'Nikhil & Sam', tier: 'VIP', mode: 'Fixed', active: false, minutes: 60, amount: 90, at: minsAgo(240) }
    ],
    sales: [
      {
        id: 301,
        at: minsAgo(75),
        customer: 'Walk-in',
        payment: 'UPI',
        paymentMethod: 'UPI',
        total: 195,
        items: JSON.stringify([{ qty: 1, name: 'Cold Coffee' }, { qty: 1, name: 'Peri Peri Fries' }])
      },
      {
        id: 302,
        at: minsAgo(110),
        customer: 'aarav_gg',
        payment: 'Wallet',
        paymentMethod: 'Wallet',
        total: 155,
        items: JSON.stringify([{ qty: 1, name: 'Red Bull 250ml' }, { qty: 1, name: 'Lays Classic Salted' }])
      }
    ],
    activity: [
      { pc: 'PC-01', customer: 'Aarav Sharma', app: 'VALORANT-Win64-Shipping.exe', title: 'VALORANT — Competitive (Ascent)', at: minsAgo(0.2) },
      { pc: 'PC-02', customer: 'Kabir Verma', app: 'cs2.exe', title: 'Counter-Strike 2 — Mirage', at: minsAgo(0.4) },
      { pc: 'PC-03', customer: 'Walk-in #14', app: 'GTA5.exe', title: 'Grand Theft Auto V — Online', at: minsAgo(0.5) },
      { pc: 'PC-04', customer: 'TG4829', app: 'VALORANT-Win64-Shipping.exe', title: 'VALORANT — Deathmatch', at: minsAgo(0.3) },
      { pc: 'PC-05', customer: 'Rohan Mehta', app: 'chrome.exe', title: 'FACEIT — Match Lobby', at: minsAgo(0.6) },
      { pc: 'PC-06', customer: 'Zoya Khan', app: 'Discord.exe', title: 'Discord — Voice Channel', at: minsAgo(2.0) }
    ],
    chats: [
      { id: 1, pc: 'PC-02', fromStaff: false, text: 'Hey counter, can you make the Maggi extra spicy?', at: minsAgo(4) },
      { id: 2, pc: 'PC-02', fromStaff: true, text: 'Got it Kabir! Preparing now, arriving in 3 mins.', at: minsAgo(3) },
      { id: 3, pc: 'PC-04', fromStaff: false, text: '5 mins left — will grab another 1h voucher shortly.', at: minsAgo(2) }
    ],
    backups: [
      { fileName: 'topg-snapshot-20261201-090000.db', sizeBytes: 1_482_752, createdAt: minsAgo(180) },
      { fileName: 'topg-snapshot-20261130-233000.db', sizeBytes: 1_454_080, createdAt: minsAgo(750) }
    ]
  };
}

let store: DemoStore = createInitialStore();

function syncLiveClocks() {
  const now = Date.now();
  const dtMin = Math.max(0, (now - store.lastTickAt) / 60_000);
  store.lastTickAt = now;
  if (dtMin <= 0) return;

  for (const st of store.stations) {
    if (!st.session || st.status === 'Paused') continue;
    st.session.elapsed = Number((st.session.elapsed + dtMin).toFixed(2));
    if (st.session.remaining != null) {
      st.session.remaining = Number(Math.max(0, st.session.remaining - dtMin).toFixed(2));
    } else if (st.session.mode === 'Open') {
      st.session.amount = Number((st.session.elapsed * (70 / 60)).toFixed(2));
    }
  }
}

function priceFor(tier: string, minutes: number): number {
  const rules = store.pricing.filter((r) => r.tier === tier).sort((a, b) => b.minutes - a.minutes);
  if (!rules.length) return Math.round((minutes / 60) * 70);
  let left = Math.max(0, Math.round(minutes));
  let total = 0;
  for (const r of rules) {
    while (left >= r.minutes && r.minutes > 0) {
      total += r.price;
      left -= r.minutes;
    }
  }
  const smallest = rules[rules.length - 1];
  if (left > 0 && smallest.minutes > 0) {
    total += (left / smallest.minutes) * smallest.price;
  }
  return Number(total.toFixed(2));
}

function randomCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = 'TG';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function buildShiftSummary(): ShiftSummaryDto {
  const topUps = { cash: 900, upi: 1450, wallet: 0, total: 2350 };
  const ticketSales = { cash: 0, upi: 0, wallet: 0, total: 0 };
  for (const t of store.tickets.filter((x) => x.status !== 'Expired')) {
    if (t.paymentMethod === 'UPI') ticketSales.upi += t.amountInr;
    else ticketSales.cash += t.amountInr;
  }
  ticketSales.total = ticketSales.cash + ticketSales.upi;

  const posSales = { cash: 0, upi: 0, wallet: 0, total: 0 };
  for (const s of store.sales) {
    if (s.paymentMethod === 'UPI') posSales.upi += s.total;
    else if (s.paymentMethod === 'Wallet') posSales.wallet += s.total;
    else posSales.cash += s.total;
  }
  posSales.total = posSales.cash + posSales.upi + posSales.wallet;

  const deskOrders = { cash: 0, upi: 0, wallet: 0, total: 0 };
  let pendingOrdersCount = 0;
  let pendingOrdersTotal = 0;
  for (const o of store.orders) {
    if (o.status === 'Pending') {
      pendingOrdersCount++;
      pendingOrdersTotal += o.total;
    } else if (o.status === 'Delivered') {
      if (o.paymentMethod === 'UPI') deskOrders.upi += o.total;
      else if (o.paymentMethod === 'Wallet') deskOrders.wallet += o.total;
      else deskOrders.cash += o.total;
    }
  }
  deskOrders.total = deskOrders.cash + deskOrders.upi + deskOrders.wallet;

  const totals = {
    cash: topUps.cash + ticketSales.cash + posSales.cash + deskOrders.cash,
    upi: topUps.upi + ticketSales.upi + posSales.upi + deskOrders.upi,
    wallet: topUps.wallet + ticketSales.wallet + posSales.wallet + deskOrders.wallet,
    total: 0
  };
  totals.total = totals.cash + totals.upi + totals.wallet;

  const voided = store.tickets.filter((t) => t.status === 'Expired');
  const voidedTotal = voided.reduce((a, t) => a + t.amountInr, 0);

  return {
    from: daysAgoDate(0),
    to: daysAgoDate(1),
    topUps,
    ticketSales,
    posSales,
    deskOrders,
    totals,
    cashPlusUpiTotal: totals.cash + totals.upi,
    pendingOrdersCount,
    pendingOrdersTotal,
    voidedCount: voided.length,
    voidedTotal,
    voidedBreakdown: { cash: voidedTotal, upi: 0, wallet: 0, total: voidedTotal },
    voidedTransactions: voided.map((v) => ({
      kind: 'Voucher Void',
      reference: v.code,
      customer: 'Counter',
      amount: v.amountInr,
      paymentMethod: v.paymentMethod,
      at: v.voidedAt || v.createdAt
    }))
  };
}

export async function demoAdminApi<T = unknown>(
  path: string,
  method = 'GET',
  body?: unknown
): Promise<T> {
  syncLiveClocks();
  const [cleanPath, queryString = ''] = path.split('?');
  const qs = new URLSearchParams(queryString);
  const payload = (body ?? {}) as Record<string, unknown>;

  if (cleanPath === '/summary') {
    const series = Array.from({ length: 14 }, (_, idx) => {
      const d = 13 - idx;
      const base = 3200 + ((idx * 743) % 2100);
      return { date: daysAgoDate(d), amount: d === 0 ? base + 950 : base };
    });
    const out: SummaryDto = {
      totalTransactions: 84 + store.sales.length + store.orders.length,
      members: store.users.length + 38,
      walkIn: 49,
      memberSessions: 35,
      rentalIncome: 28450,
      topUpTotal: 16800,
      salesRevenue: 9420,
      restockCost: 4150,
      inventoryItems: store.products.filter((p) => p.active).length,
      lowStock: store.products.filter((p) => p.active && p.stock <= p.reorderLevel).length,
      series
    };
    return out as T;
  }

  if (cleanPath === '/pcs' && method === 'GET') {
    return store.stations.map((s) => ({ ...s, session: s.session ? { ...s.session } : null })) as T;
  }

  if (cleanPath === '/pcs' && method === 'POST') {
    const name = String(payload.name || '').trim();
    if (!name) throw new Error('Station name is required.');
    if (store.stations.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`Station ${name} already exists.`);
    }
    const stationType = String(payload.stationType || 'PC');
    const st: StationDto = {
      id: ++store.nextId,
      name,
      stationType,
      ip: stationType === 'Console' ? '' : `192.168.1.${110 + store.stations.length}`,
      macAddress: String(payload.macAddress || ''),
      online: true,
      status: 'Available',
      activeApp: null,
      activeTitle: null,
      session: null
    };
    store.stations.push(st);
    return st as T;
  }

  const pcMatch = cleanPath.match(/^\/pcs\/([^/]+)(?:\/(.+))?$/);
  if (pcMatch) {
    const name = decodeURIComponent(pcMatch[1]);
    const action = pcMatch[2] || '';
    const st = store.stations.find((x) => x.name === name);
    if (!st) throw new Error(`Station ${name} not found.`);

    if (!action && method === 'DELETE') {
      store.stations = store.stations.filter((x) => x.name !== name);
      return { ok: true } as T;
    }
    if (action === 'mac' && method === 'POST') {
      st.macAddress = String(payload.macAddress || '');
      return { ok: true } as T;
    }
    if (action === 'start' && method === 'POST') {
      const mode = String(payload.mode || 'Fixed');
      const tier = String(payload.tier || 'WalkIn');
      const minutes = mode === 'Open' ? 0 : Math.max(1, Number(payload.minutes || 60));
      const amt = mode === 'Open' ? 0 : priceFor(tier, minutes);
      st.status = 'Occupied';
      st.session = {
        customer: String(payload.customer || 'Walk-in Guest'),
        tier,
        mode,
        startedAt: new Date().toISOString(),
        purchased: minutes,
        elapsed: 0,
        remaining: mode === 'Open' ? null : minutes,
        amount: amt,
        paused: false
      };
      return st as T;
    }
    if (action === 'pause' && method === 'POST') {
      if (st.session) {
        st.status = 'Paused';
        st.session.paused = true;
      }
      return { ok: true } as T;
    }
    if (action === 'resume' && method === 'POST') {
      if (st.session) {
        st.status = 'Occupied';
        st.session.paused = false;
      }
      return { ok: true } as T;
    }
    if (action === 'add-time' && method === 'POST') {
      const mins = Math.max(1, Number(payload.minutes || 30));
      if (st.session && st.session.remaining != null) {
        st.session.purchased += mins;
        st.session.remaining += mins;
        st.session.amount = Number((st.session.amount + priceFor(st.session.tier, mins)).toFixed(2));
      }
      return { ok: true } as T;
    }
    if (action === 'stop' && method === 'POST') {
      const amount = st.session?.amount ?? 0;
      if (st.session) {
        store.billings.unshift({
          id: ++store.nextId,
          pc: st.name,
          customer: st.session.customer,
          tier: st.session.tier,
          mode: st.session.mode,
          active: false,
          minutes: Math.max(1, Math.round(st.session.elapsed)),
          amount,
          at: st.session.startedAt
        });
      }
      st.status = 'Available';
      st.activeApp = null;
      st.activeTitle = null;
      st.session = null;
      return { amount } as T;
    }
    if (action === 'transfer' && method === 'POST') {
      const toName = String(payload.to || '');
      const target = store.stations.find((x) => x.name === toName);
      if (!target || target.status !== 'Available') throw new Error('Target station is not available.');
      target.status = st.status;
      target.session = st.session;
      target.activeApp = st.activeApp;
      target.activeTitle = st.activeTitle;
      st.status = 'Available';
      st.session = null;
      st.activeApp = null;
      st.activeTitle = null;
      return { ok: true } as T;
    }
    if (action === 'command' && method === 'POST') {
      return { ok: true } as T;
    }
  }

  if (cleanPath === '/orders' && method === 'GET') {
    const status = qs.get('status');
    const out = status ? store.orders.filter((o) => o.status === status) : store.orders;
    return [...out] as T;
  }

  if (cleanPath === '/orders' && method === 'POST') {
    const stationName = String(payload.stationName || 'PC-01');
    const items = (payload.items as Array<{ productId: number; qty: number }>) || [];
    let total = 0;
    const summaryItems: Array<{ qty: number; name: string }> = [];
    for (const it of items) {
      const p = store.products.find((x) => x.id === it.productId);
      if (!p) continue;
      const qty = Math.max(1, Math.min(it.qty, p.stock));
      p.stock = Math.max(0, p.stock - qty);
      total += p.price * qty;
      summaryItems.push({ qty, name: p.name });
    }
    const st = store.stations.find((x) => x.name === stationName);
    const ord: OrderDto = {
      id: ++store.nextId,
      stationName,
      stationId: st?.id ?? null,
      customer: st?.session?.customer || 'Guest',
      itemsJson: JSON.stringify(summaryItems),
      total,
      paymentMethod: String(payload.paymentMethod || 'Cash'),
      status: 'Pending',
      note: String(payload.note || ''),
      createdAt: new Date().toISOString(),
      updatedAt: null
    };
    store.orders.unshift(ord);
    return ord as T;
  }

  const orderAct = cleanPath.match(/^\/orders\/(\d+)\/(deliver|cancel)$/);
  if (orderAct && method === 'POST') {
    const id = Number(orderAct[1]);
    const act = orderAct[2];
    const ord = store.orders.find((o) => o.id === id);
    if (ord) {
      ord.status = act === 'deliver' ? 'Delivered' : 'Cancelled';
      ord.updatedAt = new Date().toISOString();
    }
    return (ord ?? { ok: true }) as T;
  }

  if (cleanPath === '/tickets' && method === 'GET') {
    const status = qs.get('status');
    const out = status ? store.tickets.filter((t) => t.status === status) : store.tickets;
    return [...out] as T;
  }

  if (cleanPath === '/tickets' && method === 'POST') {
    const minutes = Math.max(1, Number(payload.minutes || 60));
    const count = Math.max(1, Math.min(100, Number(payload.count || 1)));
    const paymentMethod = String(payload.paymentMethod || 'Cash');
    const amountInr = payload.amountInr != null ? Number(payload.amountInr) : priceFor('WalkIn', minutes);
    const created: TicketDto[] = [];
    for (let i = 0; i < count; i++) {
      const tk: TicketDto = {
        id: ++store.nextId,
        code: randomCode(),
        minutes,
        amountInr,
        paymentMethod,
        status: 'Unused',
        createdAt: new Date().toISOString(),
        redeemedAt: null,
        voidedAt: null,
        redeemedByStationId: null,
        stationName: null
      };
      store.tickets.unshift(tk);
      created.push(tk);
    }
    return { tickets: created } as T;
  }

  const voidTk = cleanPath.match(/^\/tickets\/([^/]+)\/void$/);
  if (voidTk && method === 'POST') {
    const code = decodeURIComponent(voidTk[1]);
    const tk = store.tickets.find((t) => t.code === code || String(t.id) === code);
    if (tk) {
      tk.status = 'Expired';
      tk.voidedAt = new Date().toISOString();
    }
    return { ok: true } as T;
  }

  if (cleanPath === '/reports/shift-summary') {
    return buildShiftSummary() as T;
  }

  if (cleanPath === '/backups' && method === 'GET') {
    return [...store.backups] as T;
  }

  if (cleanPath === '/backup' && method === 'POST') {
    const d = new Date();
    const stamp =
      d.getFullYear() +
      String(d.getMonth() + 1).padStart(2, '0') +
      String(d.getDate()).padStart(2, '0') +
      '-' +
      String(d.getHours()).padStart(2, '0') +
      String(d.getMinutes()).padStart(2, '0') +
      String(d.getSeconds()).padStart(2, '0');
    const snap: BackupSnapshotDto = {
      fileName: `topg-snapshot-${stamp}.db`,
      sizeBytes: 1_490_944 + store.backups.length * 4096,
      createdAt: d.toISOString()
    };
    store.backups.unshift(snap);
    return snap as T;
  }

  if (cleanPath === '/pricing' && method === 'GET') {
    return [...store.pricing] as T;
  }
  if (cleanPath === '/pricing' && method === 'POST') {
    const tier = String(payload.tier || 'WalkIn');
    const minutes = Math.max(1, Number(payload.minutes || 60));
    const price = Math.max(0, Number(payload.price || 0));
    const existing = store.pricing.find((r) => r.tier === tier && r.minutes === minutes);
    if (existing) existing.price = price;
    else store.pricing.push({ id: ++store.nextId, tier, minutes, price });
    return { ok: true } as T;
  }
  const delPricing = cleanPath.match(/^\/pricing\/(\d+)$/);
  if (delPricing && method === 'DELETE') {
    const id = Number(delPricing[1]);
    store.pricing = store.pricing.filter((r) => r.id !== id);
    return { ok: true } as T;
  }

  if (cleanPath === '/billings') {
    return [...store.billings] as T;
  }

  if (cleanPath === '/users' && method === 'GET') {
    return [...store.users] as T;
  }
  if (cleanPath === '/topup' && method === 'POST') {
    const u = store.users.find((x) => x.username === String(payload.username));
    if (u) u.wallet += Number(payload.amount || 0);
    return { ok: true } as T;
  }
  const userAct = cleanPath.match(/^\/users\/([^/]+)\/(tier|password)$/);
  if (userAct && method === 'POST') {
    const uname = decodeURIComponent(userAct[1]);
    const u = store.users.find((x) => x.username === uname);
    if (u && userAct[2] === 'tier') u.tier = String(payload.tier || 'Member');
    return { ok: true } as T;
  }

  if (cleanPath === '/products' && method === 'GET') {
    return [...store.products] as T;
  }
  if (cleanPath === '/products' && method === 'POST') {
    const id = Number(payload.id || 0);
    if (id > 0) {
      const p = store.products.find((x) => x.id === id);
      if (p) {
        p.name = String(payload.name || p.name);
        p.category = String(payload.category || '');
        p.price = Number(payload.price ?? p.price);
        p.stock = Number(payload.stock ?? p.stock);
      }
    } else {
      store.products.push({
        id: ++store.nextId,
        name: String(payload.name || 'New Item'),
        category: String(payload.category || 'Snacks'),
        price: Number(payload.price || 50),
        stock: Number(payload.stock || 10),
        reorderLevel: Number(payload.reorderLevel || 5),
        active: true
      });
    }
    return { ok: true } as T;
  }
  const delProd = cleanPath.match(/^\/products\/(\d+)$/);
  if (delProd && method === 'DELETE') {
    const id = Number(delProd[1]);
    const p = store.products.find((x) => x.id === id);
    if (p) p.active = false;
    return { ok: true } as T;
  }

  if (cleanPath === '/stockin' && method === 'POST') {
    const p = store.products.find((x) => x.id === Number(payload.productId));
    if (p) p.stock += Number(payload.qty || 0);
    return { ok: true } as T;
  }

  if (cleanPath === '/suppliers' && method === 'GET') {
    return [...store.suppliers] as T;
  }
  if (cleanPath === '/suppliers' && method === 'POST') {
    store.suppliers.push({
      id: ++store.nextId,
      name: String(payload.name || ''),
      phone: String(payload.phone || '')
    });
    return { ok: true } as T;
  }
  const delSup = cleanPath.match(/^\/suppliers\/(\d+)$/);
  if (delSup && method === 'DELETE') {
    const id = Number(delSup[1]);
    store.suppliers = store.suppliers.filter((s) => s.id !== id);
    return { ok: true } as T;
  }

  if (cleanPath === '/sales' && method === 'GET') {
    return [...store.sales] as T;
  }
  if (cleanPath === '/sales' && method === 'POST') {
    const items = (payload.items as Array<{ productId: number; qty: number }>) || [];
    let total = 0;
    const bought: Array<{ qty: number; name: string }> = [];
    for (const it of items) {
      const p = store.products.find((x) => x.id === it.productId);
      if (!p) continue;
      const qty = Math.max(1, Math.min(it.qty, p.stock));
      p.stock = Math.max(0, p.stock - qty);
      total += p.price * qty;
      bought.push({ qty, name: p.name });
    }
    const pay = String(payload.paymentMethod || payload.payment || 'Cash');
    const uname = payload.username ? String(payload.username) : 'Walk-in';
    if (pay === 'Wallet' && payload.username) {
      const u = store.users.find((x) => x.username === uname);
      if (u) u.wallet = Math.max(0, u.wallet - total);
    }
    store.sales.unshift({
      id: ++store.nextId,
      at: new Date().toISOString(),
      customer: uname,
      payment: pay,
      paymentMethod: pay,
      total,
      items: JSON.stringify(bought)
    });
    return { total } as T;
  }

  if (cleanPath === '/activity') {
    return [...store.activity] as T;
  }

  if (cleanPath === '/chat' && method === 'GET') {
    return [...store.chats] as T;
  }
  if (cleanPath === '/chat' && method === 'POST') {
    store.chats.push({
      id: ++store.nextId,
      pc: String(payload.pc || 'PC-01'),
      fromStaff: true,
      text: String(payload.text || ''),
      at: new Date().toISOString()
    });
    return { ok: true } as T;
  }

  return {} as T;
}

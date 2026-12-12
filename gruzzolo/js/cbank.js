// Central banks of the five main currencies (Mercati → Tassi): meeting calendars, what the futures
// say about the next decisions and the Fed's dot plot. Pure functions on the answers of /api/eco/cb
// (official rates, calendars, dot plot) and /api/eco/quotes (futures prices): no state, no DOM.
//
// How the market's expectations are read:
//   Fed (USD)   30-day Fed Funds futures, one per month: the CME FedWatch method, meeting by meeting.
//   BCE, BoE, BNS (EUR, GBP, CHF)   quarterly futures on the overnight rate (€STR, SONIA, SARON): the
//               path of the rate that fits them best, changing only on meeting days (least squares).
//   BoJ (JPY)   no rate futures on our data source: government bills at 3, 6 and 12 months, indicative.
// Every meeting gets the expected change in points; probabilities follow the FedWatch tree: an expected
// +0,20 at a meeting is 80% of a 0,25 hike and 20% of no change, combined with the meetings before.

export const STEP = 0.25; // size of one move, in percentage points

// cc: flag; lag: days from the decision to the day the overnight rate moves (ECB: the next Wednesday);
// every: usual days between meetings, to extend the calendar beyond the published dates (fit only)
export const BANKS = {
  USD: { cc: 'US', short: 'Fed', name: 'Federal Reserve', ccy: 'dollaro USA', rateName: 'Tasso sui Fed Funds', lag: 1, every: 49, src: 'fed' },
  EUR: { cc: 'EU', short: 'BCE', name: 'Banca centrale europea', ccy: 'euro', rateName: 'Tasso sui depositi', lag: 6, every: 49, src: 'quarterly', root: 'CME:ESR', overnight: '€STR' },
  GBP: { cc: 'GB', short: 'BoE', name: 'Bank of England', ccy: 'sterlina', rateName: 'Bank Rate', lag: 0, every: 49, src: 'quarterly', root: 'ICEEUR:SO3', overnight: 'SONIA' },
  CHF: { cc: 'CH', short: 'BNS', name: 'Banca nazionale svizzera', ccy: 'franco svizzero', rateName: 'Tasso guida', lag: 0, every: 91, src: 'quarterly', root: 'ICEEUR:SA3', overnight: 'SARON', spread: -0.04 },
  JPY: { cc: 'JP', short: 'BoJ', name: 'Bank of Japan', ccy: 'yen', rateName: 'Tasso guida', lag: 1, every: 49, src: 'bills' },
};
export const BANK_KEYS = Object.keys(BANKS);

// Decision days published by the central banks (checked December 2026). The API reads the same
// calendars from the banks' sites; this list is used when it cannot.
export const STATIC_MEETINGS = {
  USD: ['2026-12-09', '2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09', '2027-07-28', '2027-09-15', '2027-10-27', '2027-11-17'],
  EUR: ['2026-12-17', '2027-02-04', '2027-03-18', '2027-04-29', '2027-06-10', '2027-07-22', '2027-09-09', '2027-10-28', '2027-12-16',
    '2028-02-03', '2028-03-23', '2028-05-04', '2028-06-08', '2028-07-20', '2028-09-07', '2028-10-12', '2028-12-07'],
  GBP: ['2026-12-17', '2027-02-04', '2027-03-18', '2027-04-29', '2027-06-17', '2027-07-29', '2027-09-16', '2027-11-04', '2027-12-16'],
  CHF: ['2026-12-10', '2027-03-18', '2027-06-24', '2027-09-23', '2027-12-16', '2028-03-23', '2028-06-15', '2028-09-21', '2028-12-14'],
  JPY: ['2026-12-18', '2027-01-22', '2027-03-18', '2027-04-28', '2027-06-11', '2027-07-22', '2027-09-22', '2027-10-29', '2027-12-17'],
};

/* ---------- Dates (ISO strings, UTC days) ---------- */
const DAY = 864e5;
const ms = (d) => Date.parse(`${d}T00:00:00Z`);
const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
export const addDaysIso = (d, n) => isoOf(ms(d) + n * DAY);
export const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
const ymOf = (d) => d.slice(0, 7);
function addMonths(ym, n) {
  const y = +ym.slice(0, 4);
  const m = +ym.slice(5, 7) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, '0')}`;
}
const daysInMonth = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();

// Third Wednesday of a month: start and end of the quarterly (IMM) futures periods
export function imm(ym) {
  const first = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1));
  const toWed = (3 - first.getUTCDay() + 7) % 7;
  return isoOf(first.getTime() + (toWed + 14) * DAY);
}

const MONTH_CODES = 'FGHJKMNQUVXZ';

// Meetings of a bank: the API's list when it has future dates, otherwise the published one above
export function meetingsOf(key, cb) {
  const api = cb && cb.banks && cb.banks[key] && Array.isArray(cb.banks[key].meetings) ? cb.banks[key].meetings : [];
  const ok = api.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d));
  const list = ok.length ? ok : STATIC_MEETINGS[key] || [];
  return [...new Set(list)].sort();
}

/* ---------- Futures tickers ---------- */
// Fed Funds futures of this month and the next 36 (TradingView names: CBOT:ZQF2027 = January 2027)
export function fedTickers(today) {
  const out = [];
  for (let k = 0; k <= 36; k++) {
    const ym = addMonths(ymOf(today), k);
    out.push(`CBOT:ZQ${MONTH_CODES[+ym.slice(5, 7) - 1]}${ym.slice(0, 4)}`);
  }
  return out;
}
// Quarterly contracts (March, June, September, December) whose period has not ended yet, nine of them
export function quarterContracts(root, today, n = 9) {
  const out = [];
  let ym = ymOf(today);
  while (![3, 6, 9, 12].includes(+ym.slice(5, 7))) ym = addMonths(ym, -1);
  // the contract of the quarter in progress, if its period is not over
  if (imm(addMonths(ym, 3)) <= today) ym = addMonths(ym, 3);
  for (let k = 0; out.length < n && k < 40; k++, ym = addMonths(ym, 3)) {
    out.push({ ticker: `${root}${MONTH_CODES[+ym.slice(5, 7) - 1]}${ym.slice(0, 4)}`, start: imm(ym), end: imm(addMonths(ym, 3)) });
  }
  return out;
}
// Every futures ticker the Tassi page needs, in one request
export function futuresTickers(today) {
  const out = fedTickers(today);
  for (const key of BANK_KEYS) if (BANKS[key].root) for (const c of quarterContracts(BANKS[key].root, today)) out.push(c.ticker);
  return out;
}

/* ---------- Prices of the quotes answer ---------- */
// rows[ticker] = [price, chg, chgAbs, w, ...] → price today, yesterday, a week ago
export function priceAt(row, when = 'now') {
  if (!Array.isArray(row) || !(row[0] > 0)) return null;
  if (when === 'now') return row[0];
  if (when === 'day') return Number.isFinite(row[2]) ? row[0] - row[2] : null;
  if (when === 'week') return Number.isFinite(row[3]) && row[3] > -100 ? row[0] / (1 + row[3] / 100) : null;
  return null;
}

/* ---------- Fed: CME FedWatch method ---------- */
// Each 30-day futures prices the average effective rate of its month (100 − price). In a month with a
// meeting on day d, the average mixes the rate before (d days) and after (the rest of the month):
// the rate after is the next month's average when that month has no meeting, otherwise it is solved
// from the average. The rate before is the previous month's average when that month has no meeting,
// otherwise the rate after the previous meeting (or today's effective rate for the first one).
// prices: { 'YYYY-MM': price } → [{ date, start, end, delta }] in percentage points
export function fedPath({ meetings, effr, prices, today }) {
  const meetingMonths = new Map(meetings.map((d) => [ymOf(d), +d.slice(8, 10)]));
  const avg = (ym) => (prices[ym] > 0 ? 100 - prices[ym] : null);
  const out = [];
  let prevEnd = effr;
  for (const d of meetings) {
    if (d < today) continue;
    const ym = ymOf(d);
    const day = +d.slice(8, 10);
    const n = daysInMonth(ym);
    const prev = addMonths(ym, -1);
    const next = addMonths(ym, 1);
    const start = !meetingMonths.has(prev) && prev >= ymOf(today) && avg(prev) !== null ? avg(prev) : prevEnd;
    let end = null;
    if (!meetingMonths.has(next) && avg(next) !== null) end = avg(next);
    else if (avg(ym) !== null && n - day > 0) end = (n * avg(ym) - day * start) / (n - day);
    if (end === null || !Number.isFinite(start)) break; // no futures that far
    out.push({ date: d, start, end, delta: end - start });
    prevEnd = end;
  }
  return out;
}

/* ---------- Quarterly futures and bills: least-squares path ---------- */
// The overnight rate stays the same between meetings and may change on each meeting (plus lag days).
// instruments: [{ start, end, rate }] = average rate expected over [start, end). Unknowns: the level
// after each meeting before the last instrument ends. Minimizes the distance from the instruments plus
// a small penalty on every change, so that with two meetings in one quarter the move is shared
// between them only as far as the prices allow. → [{ date, level, delta }]
export function lsqPath({ meetings, lag = 0, on0, instruments, today, lambda = 0.004 }) {
  const ins = (instruments || []).filter((x) => x && x.end > today && x.end > x.start && Number.isFinite(x.rate));
  if (!ins.length || !Number.isFinite(on0)) return [];
  const lastEnd = ins.reduce((m, x) => (x.end > m ? x.end : m), '');
  const meets = meetings.filter((d) => d >= today).map((d) => ({ date: d, eff: addDaysIso(d, lag) })).filter((m) => m.eff < lastEnd);
  const k = meets.length;
  if (!k) return [];
  // Days of an instrument spent at each level: index 0 = today's level, j = after meeting j
  const rows = ins.map((x) => {
    const w = new Array(k + 1).fill(0);
    const total = daysBetween(x.start, x.end);
    let cur = x.start;
    for (let j = 0; j <= k; j++) {
      const next = j < k ? (meets[j].eff > x.end ? x.end : meets[j].eff) : x.end;
      if (next > cur) {
        w[j] += daysBetween(cur, next);
        cur = next;
      }
    }
    return { w: w.map((v) => v / total), rate: x.rate };
  });
  // Normal equations (AᵀA + λ·DᵀD) L = Aᵀb, with level 0 known
  const M = Array.from({ length: k }, () => new Array(k).fill(0));
  const v = new Array(k).fill(0);
  for (const r of rows) {
    const b = r.rate - r.w[0] * on0;
    for (let a = 0; a < k; a++) {
      v[a] += r.w[a + 1] * b;
      for (let c = 0; c < k; c++) M[a][c] += r.w[a + 1] * r.w[c + 1];
    }
  }
  for (let j = 0; j < k; j++) {
    // (L_j − L_{j−1})², L_{−1} = on0
    M[j][j] += lambda;
    if (j === 0) v[0] += lambda * on0;
    else {
      M[j - 1][j - 1] += lambda;
      M[j][j - 1] -= lambda;
      M[j - 1][j] -= lambda;
    }
  }
  const L = solve(M, v);
  if (!L) return [];
  return meets.map((m, j) => ({ date: m.date, level: L[j], delta: L[j] - (j ? L[j - 1] : on0) }));
}

// Gaussian elimination with partial pivoting; null when singular
function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (f) for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x.every(Number.isFinite) ? x : null;
}

/* ---------- Probabilities (FedWatch tree) ---------- */
// deltas in points → after each meeting, Map(number of 0,25 moves from today → probability)
export function probTree(deltas, step = STEP) {
  let dist = new Map([[0, 1]]);
  const out = [];
  for (const d of deltas) {
    const x = Math.max(-8, Math.min(8, d / step));
    const lo = Math.floor(x + 1e-9);
    const f = Math.min(1, Math.max(0, x - lo));
    const next = new Map();
    const add = (s, p) => {
      if (p > 1e-9) next.set(s, (next.get(s) || 0) + p);
    };
    for (const [s, p] of dist) {
      add(s + lo, p * (1 - f));
      add(s + lo + 1, p * f);
    }
    dist = next;
    out.push(new Map([...dist.entries()].sort((a, b) => a[0] - b[0])));
  }
  return out;
}
// The most likely number of moves after a meeting
export function mostLikely(dist) {
  let best = 0;
  let bp = -1;
  for (const [s, p] of dist) {
    if (p > bp + 1e-12) {
      best = s;
      bp = p;
    }
  }
  return { steps: best, p: bp };
}

/* ---------- One bank: meetings with expected changes, today, yesterday and a week ago ---------- */
// cb: answer of /api/eco/cb; fut: rows of /api/eco/quotes; jp: Japanese bill yields { 3, 6, 12 → [y, yDay, yWeek] }
// → { key, policy, on, spread, meetings: [{ date, delta, deltaDay, deltaWeek, after }], estimate } | null
export function bankView(key, { cb, fut, jp, today }) {
  const bank = BANKS[key];
  const info = cb && cb.banks ? cb.banks[key] : null;
  if (!bank || !info || !Number.isFinite(info.rate)) return null;
  const meetings = meetingsOf(key, cb);
  const rows = fut || {};
  const policy = info.rate; // lower bound for the Fed
  // Beyond the published calendar the prices still move: meetings at the usual pace take those moves
  // (they are not shown), instead of loading them on the last published meeting
  const known = new Set(meetings);
  const fitMeetings = [...meetings];
  const lastKnown = meetings.length ? meetings[meetings.length - 1] : today;
  for (let d = addDaysIso(lastKnown > today ? lastKnown : today, bank.every); d < addDaysIso(today, 4 * 365); d = addDaysIso(d, bank.every)) fitMeetings.push(d);
  let on0 = Number.isFinite(info.on) ? info.on : policy + (bank.spread || 0);
  const runs = {};
  for (const when of ['now', 'day', 'week']) {
    let path = [];
    if (bank.src === 'fed') {
      const prices = {};
      for (const t of fedTickers(today)) {
        const p = priceAt(rows[t], when);
        if (p !== null) {
          const code = t.slice(-5, -4);
          prices[`${t.slice(-4)}-${String(MONTH_CODES.indexOf(code) + 1).padStart(2, '0')}`] = p;
        }
      }
      path = fedPath({ meetings, effr: on0, prices, today });
    } else if (bank.src === 'quarterly') {
      const instruments = [];
      for (const c of quarterContracts(bank.root, today)) {
        const p = priceAt(rows[c.ticker], when);
        // a period already started counts only if no meeting fell in it (its past days were at today's rate)
        if (p === null || (c.start < today && meetings.some((d) => d >= c.start && d < today))) continue;
        instruments.push({ start: c.start < today ? today : c.start, end: c.end, rate: 100 - p });
      }
      path = lsqPath({ meetings: fitMeetings, lag: bank.lag, on0, instruments, today }).filter((x) => known.has(x.date));
    } else if (bank.src === 'bills' && jp) {
      const idx = when === 'now' ? 0 : when === 'day' ? 1 : 2;
      const instruments = [3, 6, 12].filter((m) => jp[m] && Number.isFinite(jp[m][idx]))
        .map((m) => ({ start: today, end: isoOf(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + m, +today.slice(8, 10))), rate: jp[m][idx] }));
      // bills against the policy rate itself: their spread over the overnight rate is unknown
      on0 = policy;
      path = lsqPath({ meetings: fitMeetings, lag: bank.lag, on0, instruments, today, lambda: 0.02 }).filter((x) => known.has(x.date));
    }
    runs[when] = path;
  }
  const now = runs.now || [];
  if (!now.length) return { key, policy, hi: info.hi, on: on0, meetings: meetings.filter((d) => d >= today).map((date) => ({ date })), estimate: false, last: info.last || null };
  const byDate = (list) => new Map((list || []).map((x) => [x.date, x.delta]));
  const day = byDate(runs.day);
  const week = byDate(runs.week);
  let cum = 0;
  const list = now.map((x) => {
    cum += x.delta;
    return { date: x.date, delta: x.delta, deltaDay: day.get(x.date), deltaWeek: week.get(x.date), after: policy + cum };
  });
  // meetings beyond the futures: dates only
  for (const d of meetings) if (d >= today && !list.some((x) => x.date === d)) list.push({ date: d });
  return { key, policy, hi: info.hi, on: on0, meetings: list, estimate: true, last: info.last || null };
}

// Probabilities of every meeting for one of the three runs ('delta', 'deltaDay', 'deltaWeek')
export function meetingProbs(view, field = 'delta') {
  const ms2 = (view && view.meetings ? view.meetings : []).filter((m) => Number.isFinite(m[field]));
  const trees = probTree(ms2.map((m) => m[field]));
  return new Map(ms2.map((m, i) => [m.date, trees[i]]));
}

/* ---------- Dot plot ---------- */
// dots: [[yearIndex, rate, count]] → per year the sorted list of every participant's rate
export function dotColumns(sep) {
  if (!sep || !Array.isArray(sep.years) || !Array.isArray(sep.dots)) return [];
  return sep.years.map((label, i) => {
    const rates = [];
    for (const [col, rate, n] of sep.dots) if (col === i && n > 0) for (let k = 0; k < n; k++) rates.push(rate);
    rates.sort((a, b) => a - b);
    return { label, rates, median: median(rates) };
  });
}
export function median(list) {
  if (!list.length) return null;
  const m = list.length >> 1;
  return list.length % 2 ? list[m] : (list[m - 1] + list[m]) / 2;
}
// The market's Fed Funds level at the end of each year, as the midpoint of the range like the dots:
// after the year's last meeting when the calendar is known, else December's futures
export function fedYearEnds(view, rows, today) {
  const out = {};
  if (!view || !Number.isFinite(view.policy)) return out;
  const spread = Number.isFinite(view.on) ? view.on - view.policy : 0; // where the effective rate sits in the range
  const y0 = +today.slice(0, 4);
  for (let y = y0; y <= y0 + 3; y++) {
    const inYear = view.meetings.filter((m) => m.date.slice(0, 4) === String(y));
    if (inYear.length) {
      const last = inYear[inYear.length - 1];
      if (Number.isFinite(last.after)) out[String(y)] = last.after + STEP / 2;
    } else if (y === y0) {
      out[String(y)] = view.policy + STEP / 2;
    } else {
      const p = priceAt((rows || {})[`CBOT:ZQZ${y}`]);
      if (p !== null) out[String(y)] = 100 - p - spread + STEP / 2;
    }
  }
  return out;
}

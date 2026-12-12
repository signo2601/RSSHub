// Mercati → Tassi: the central banks of the dollar, euro, pound, Swiss franc and yen. The policy rate,
// the next meeting, what the futures price for the coming decisions (probabilities like the CME
// FedWatch), the expected path of the rate and, for the Fed, the dot plot of the last two projections.
// The maths is in js/cbank.js; the data comes from /api/eco/cb and /api/eco/quotes.
import { ACTIONS } from '../registry.js';
import { app } from '../app.js';
import { eco } from '../eco.js';
import { curveChart, niceTicks } from '../charts.js';
import { esc, icon, contentWidth, isDesktop, fmtDate, todayISO, MONTHS } from '../util.js';
import { prefs, fmtNum, flagSpan, stampLine, emptyState, finiteNum } from './eco-common.js';
import { curve, yieldBefore } from './eco-overview.js';
import { BANKS, BANK_KEYS, STEP, futuresTickers, bankView, meetingProbs, mostLikely, dotColumns, fedYearEnds, daysBetween } from '../cbank.js';

const MAX_MEETINGS = 8;

const bankOf = (p) => (Object.hasOwn(BANKS, p.cbBank) ? p.cbBank : 'USD');

export function wants() {
  const out = [
    { key: 'cb', path: '/eco/cb', maxAge: 3 * 3600e3 },
    { key: 'cbfut', path: `/eco/quotes?t=${futuresTickers(todayISO()).map(encodeURIComponent).join(',')}`, maxAge: 120e3 },
  ];
  if (bankOf(prefs()) === 'JPY') out.push({ key: 'yields', path: '/eco/yields', maxAge: 180e3 });
  return out;
}

/* ---------- Words and numbers ---------- */
const rate = (v) => `${fmtNum(v, 2)}%`;
const points = (v) => `${fmtNum(Math.abs(v), 2)}`;
const pctP = (p) => `${fmtNum(p * 100, 0)}%`;
// A target: the Fed's is a range of 0,25 points
const target = (key, lo) => (key === 'USD' ? `${fmtNum(lo, 2)}–${fmtNum(lo + STEP, 2)}%` : rate(lo));
function moveText(steps) {
  if (steps > 0) return `rialzo di ${points(steps * STEP)}`;
  if (steps < 0) return `taglio di ${points(steps * STEP)}`;
  return 'tassi fermi';
}
// In a row: 'rialzo 0,25', 'taglio 0,50', 'fermi'
const moveShort = (steps) => (steps > 0 ? `rialzo ${points(steps * STEP)}` : steps < 0 ? `taglio ${points(steps * STEP)}` : 'fermi');
const moveTone = (steps) => (steps > 0 ? 'bc-hike' : steps < 0 ? 'bc-cut' : 'flat');
function countdown(days, short = false) {
  if (days <= 0) return 'oggi';
  if (days === 1) return 'domani';
  if (days < 14) return `tra ${days} giorni`;
  const w = Math.floor(days / 7);
  const d = days % 7;
  if (short) return days < 120 ? `tra ${w} sett.` : `tra ${Math.round(days / 30.4)} mesi`;
  return `tra ${w} settimane${d ? ` e ${d} ${d === 1 ? 'giorno' : 'giorni'}` : ''}`;
}
const shortMeeting = (d) => `${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(2, 4)}`;

// Japanese bills at 3, 6 and 12 months: today, yesterday, a week ago
function jpBills() {
  const c = curve('JP');
  if (!c) return null;
  const out = {};
  for (const m of [3, 6, 12]) {
    const p = c.find((x) => x[0] === m);
    if (p && finiteNum(p[1])) out[m] = [p[1], yieldBefore(p, '1D'), yieldBefore(p, '1W')];
  }
  return Object.keys(out).length ? out : null;
}

/* ---------- Page ---------- */
function bankChips(key) {
  return `<div class="chips bc-banks" role="group" aria-label="Banca centrale" data-keep-x="bc-banks">${BANK_KEYS.map((k) => `<button class="chip" type="button" data-act="bc-bank" data-k="${k}" aria-pressed="${k === key}">${flagSpan(BANKS[k].cc)}<span>${esc(BANKS[k].short)}</span><small>${k}</small></button>`).join('')}</div>`;
}

function lastText(last) {
  if (!Array.isArray(last) || !last[0]) return '';
  const ch = finiteNum(last[1]) ? last[1] : null;
  const what = ch === null ? '' : ch > 0.001 ? `rialzo di ${points(ch)}` : ch < -0.001 ? `taglio di ${points(ch)}` : 'tassi invariati';
  return `Ultima decisione: ${esc(fmtDate(last[0]))}${what ? `, ${what}` : ''}`;
}

function heroCard(key, view, today, probs) {
  const bank = BANKS[key];
  const next = view.meetings.find((m) => m.date >= today);
  const nextDist = next ? probs.get(next.date) : null;
  const ml = nextDist ? mostLikely(nextDist) : null;
  // a year from now: the last meeting priced within 12 months
  const yearOn = view.meetings.filter((m) => finiteNum(m.after) && daysBetween(today, m.date) <= 366).pop();
  let summary = '';
  if (ml && next) {
    summary = `Per il ${esc(fmtDate(next.date))} il mercato vede <b>${ml.steps === 0 ? 'tassi fermi' : `un ${moveText(ml.steps)} punti`}</b> (probabilità ${pctP(ml.p)}).`;
    if (yearOn) {
      const change = yearOn.after - view.policy;
      const n = Math.round(change / STEP);
      const moves = n === 0 ? 'nessun cambiamento' : `circa ${Math.abs(n)} ${n > 0 ? (Math.abs(n) === 1 ? 'rialzo' : 'rialzi') : (Math.abs(n) === 1 ? 'taglio' : 'tagli')}`;
      summary += ` Entro ${esc(fmtDate(yearOn.date))}: ${change >= 0 ? '+' : '−'}${points(change)} punti (${moves}).`;
    }
  } else if (!view.estimate) {
    summary = 'Le attese del mercato non sono disponibili in questo momento.';
  }
  const tag = bank.src === 'quarterly' ? '<span class="tag">stima</span>' : bank.src === 'bills' ? '<span class="tag">indicativa</span>' : '';
  return `<section class="card bc-hero" aria-label="${esc(bank.name)}">
    <div class="bc-hero-head">${flagSpan(bank.cc, 'lg')}<div class="bc-hero-name"><h2>${esc(bank.name)}</h2><span>${esc(bank.short)} · ${esc(bank.ccy)}</span></div></div>
    <div class="bc-hero-grid">
      <div class="bc-fact bc-fact-rate"><span>${esc(bank.rateName)}</span><b class="num">${key === 'USD' && finiteNum(view.hi) ? `${fmtNum(view.policy, 2)}–${fmtNum(view.hi, 2)}%` : rate(view.policy)}</b>${view.last ? `<small>${lastText(view.last)}</small>` : ''}</div>
      <div class="bc-fact"><span>Prossima riunione</span><b>${next ? esc(fmtDate(next.date)) : '—'}</b>${next ? `<small>${esc(countdown(daysBetween(today, next.date)))}</small>` : ''}</div>
    </div>
    ${summary ? `<p class="bc-summary">${summary} ${tag}</p>` : ''}
  </section>`;
}

// One meeting: the most likely outcome in the row, all outcomes and their change since yesterday and
// last week when opened
function meetingRow(key, view, m, probs, open, today) {
  const dist = probs.now.get(m.date);
  const ml = mostLikely(dist);
  const id = `${key}:${m.date}`;
  const head = `<button class="row bc-meet-row" type="button" data-act="bc-meet" data-id="${esc(id)}" aria-expanded="${open}">
      <span class="row-main"><span class="row-title">${esc(fmtDate(m.date))}</span><span class="row-sub">${esc(countdown(daysBetween(today, m.date), true))} · ${esc(moveShort(ml.steps))}</span></span>
      <span class="row-end"><span class="row-value num">${esc(target(key, view.policy + ml.steps * STEP))}</span><span class="pill ${moveTone(ml.steps)}">${pctP(ml.p)}</span></span>
      ${icon('chevRight')}
    </button>`;
  if (!open) return `<div class="bc-meet">${head}</div>`;
  const day = probs.day.get(m.date) || new Map();
  const week = probs.week.get(m.date) || new Map();
  const steps = [...new Set([...dist.keys(), ...day.keys(), ...week.keys()])].sort((a, b) => a - b)
    .filter((s) => (dist.get(s) || 0) >= 0.005 || (day.get(s) || 0) >= 0.005 || (week.get(s) || 0) >= 0.005);
  const cell = (mp, s) => (mp.size ? `${fmtNum((mp.get(s) || 0) * 100, 1)}%` : '—');
  const bars = steps.filter((s) => (dist.get(s) || 0) >= 0.005).map((s) => {
    const p = dist.get(s) || 0;
    return `<div class="bc-bar${s === ml.steps ? ' top' : ''}"><span class="bc-bar-label num">${esc(target(key, view.policy + s * STEP))}</span><span class="bc-bar-track"><i style="width:${Math.max(1.5, p * 100).toFixed(1)}%"></i></span><span class="bc-bar-val num">${fmtNum(p * 100, 1)}%</span></div>`;
  }).join('');
  return `<div class="bc-meet open">${head}
    <div class="bc-meet-body">
      <div class="bc-bars">${bars}</div>
      <div class="table-wrap"><table class="table bc-prob-table">
        <thead><tr><th scope="col">${key === 'USD' ? 'Forchetta' : 'Tasso'}</th><th scope="col" class="num">Oggi</th><th scope="col" class="num">Ieri</th><th scope="col" class="num">1 sett. fa</th></tr></thead>
        <tbody>${steps.map((s) => `<tr${s === ml.steps ? ' class="on"' : ''}><th scope="row">${esc(target(key, view.policy + s * STEP))}</th><td class="num">${cell(dist, s)}</td><td class="num">${cell(day, s)}</td><td class="num">${cell(week, s)}</td></tr>`).join('')}</tbody>
      </table></div>
    </div>
  </div>`;
}

function meetingsSection(key, view, today, p) {
  const priced = view.meetings.filter((m) => finiteNum(m.delta)).slice(0, MAX_MEETINGS);
  if (!priced.length) {
    const dates = view.meetings.slice(0, MAX_MEETINGS);
    return `<section class="section eco-sec" aria-label="Prossime riunioni">
      <div class="sec-head"><h2>Prossime riunioni</h2></div>
      ${dates.length ? `<div class="list">${dates.map((m) => `<div class="row"><span class="row-main"><span class="row-title">${esc(fmtDate(m.date))}</span><span class="row-sub">${esc(countdown(daysBetween(today, m.date)))}</span></span></div>`).join('')}</div>` : ''}
      <p class="hint">Le probabilità non sono disponibili: mancano i prezzi dei futures. Tocca ↻ in alto per riprovare.</p>
    </section>`;
  }
  const probs = { now: meetingProbs(view, 'delta'), day: meetingProbs(view, 'deltaDay'), week: meetingProbs(view, 'deltaWeek') };
  const open = new Set(Array.isArray(p.cbOpen) ? p.cbOpen : []);
  // the first meeting opens by itself until the user closes it
  if (!Array.isArray(p.cbOpen)) open.add(`${key}:${priced[0].date}`);
  return `<section class="section eco-sec" aria-label="Attese per le prossime riunioni">
    <div class="sec-head"><h2>Attese per le prossime riunioni</h2><span class="hint">${BANKS[key].src === 'bills' ? 'Stima dai titoli di Stato' : BANKS[key].src === 'fed' ? 'Probabilità dai futures' : 'Stima dai futures'}</span></div>
    <div class="list bc-meets">${priced.map((m) => meetingRow(key, view, m, probs, open.has(`${key}:${m.date}`), today)).join('')}</div>
  </section>`;
}

// The expected rate after each meeting: today's prices and a week ago (Fed: midpoint of the range)
function pathSection(key, view) {
  const priced = view.meetings.filter((m) => finiteNum(m.delta));
  if (priced.length < 2) return '';
  const mid = key === 'USD' ? STEP / 2 : 0;
  const cats = [{ short: 'oggi', long: 'Oggi' }, ...priced.map((m) => ({ short: shortMeeting(m.date), long: fmtDate(m.date) }))];
  let cumW = 0;
  const weekOk = priced.every((m) => finiteNum(m.deltaWeek));
  const series = [
    { name: 'Oggi', color: 'var(--accent-line)', values: [view.policy + mid, ...priced.map((m) => m.after + mid)] },
  ];
  if (weekOk) series.push({ name: '1 settimana fa', color: 'var(--muted)', dash: true, width: 1.6, values: [view.policy + mid, ...priced.map((m) => (cumW += m.deltaWeek, view.policy + cumW + mid))] });
  const w = contentWidth() - 32;
  const h = isDesktop() ? 280 : 220;
  return `<section class="section eco-sec" aria-label="Percorso atteso dei tassi">
    <div class="sec-head"><h2>Percorso atteso</h2><span class="hint">${key === 'USD' ? 'Punto medio della forchetta' : esc(BANKS[key].rateName)}</span></div>
    <div class="card eco-chart-card">${curveChart('bc-path', { cats, series, w, h, legend: series.length > 1, yFormat: (v) => `${fmtNum(v, 2)}%`, tooltipValue: (v) => `${fmtNum(v, 3)}%`, ariaLabel: `Tasso atteso dopo ogni riunione: ${BANKS[key].name}` })}</div>
    <p class="hint">Il tasso medio che il mercato si aspetta dopo ogni riunione, con le probabilità di sopra: non una previsione della banca centrale.</p>
  </section>`;
}

/* ---------- Dot plot (Fed) ---------- */
function dotPlotSvg(cols, other, market, w, h) {
  const all = [];
  for (const c of cols) all.push(...c.rates);
  for (const c of other) if (finiteNum(c.median)) all.push(c.median);
  for (const v of Object.values(market)) if (finiteNum(v)) all.push(v);
  if (!all.length) return '';
  const nt = niceTicks(Math.min(...all) - 0.15, Math.max(...all) + 0.15, 5);
  const padT = 10;
  const padB = 34;
  const padR = 40;
  const padL = 4;
  const ih = h - padT - padB;
  const iw = w - padL - padR;
  const Y = (v) => padT + ih - ((v - nt.min) / (nt.max - nt.min)) * ih;
  const colW = iw / cols.length;
  const X = (i) => padL + colW * (i + 0.5);
  let maxCount = 1;
  for (const c of cols) {
    const counts = new Map();
    for (const r of c.rates) counts.set(r, (counts.get(r) || 0) + 1);
    for (const n of counts.values()) maxCount = Math.max(maxCount, n);
  }
  const r = Math.max(1.6, Math.min(4.4, (colW * 0.84) / (2.25 * maxCount)));
  const gap = r * 2.25;
  let body = '';
  // grid and y labels (one decimal when every tick is a multiple of 0,5)
  const dp = nt.ticks.every((t) => Math.abs(t * 2 - Math.round(t * 2)) < 1e-9) ? 1 : 2;
  for (const t of nt.ticks) {
    const y = Y(t).toFixed(1);
    body += `<line x1="${padL}" x2="${padL + iw}" y1="${y}" y2="${y}" class="bc-grid"/><text x="${w - 2}" y="${(+y + 4).toFixed(1)}" text-anchor="end" class="bc-axis">${esc(`${fmtNum(t, dp)}%`)}</text>`;
  }
  // columns: dots of the chosen projections
  cols.forEach((c, i) => {
    const counts = new Map();
    for (const v of c.rates) counts.set(v, (counts.get(v) || 0) + 1);
    for (const [v, n] of counts) {
      const y = Y(v).toFixed(1);
      for (let k = 0; k < n; k++) body += `<circle cx="${(X(i) + (k - (n - 1) / 2) * gap).toFixed(1)}" cy="${y}" r="${r.toFixed(2)}" class="bc-dot"/>`;
    }
    const label = c.label === 'LR' ? (isDesktop() ? 'Lungo periodo' : 'Lungo p.') : c.label;
    body += `<text x="${X(i).toFixed(1)}" y="${h - 12}" text-anchor="middle" class="bc-axis bc-year">${esc(label)}</text>`;
    if (i > 0) body += `<line x1="${(padL + colW * i).toFixed(1)}" x2="${(padL + colW * i).toFixed(1)}" y1="${padT}" y2="${padT + ih}" class="bc-sep"/>`;
  });
  // medians: the chosen projections solid, the other ones dashed; the market as diamonds
  const medLine = (list, cls) => {
    const pts = list.map((c, i) => (finiteNum(c.median) && c.label !== 'LR' ? [X(i), Y(c.median)] : null));
    let d = '';
    let pen = false;
    for (const pt of pts) {
      if (!pt) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`;
      pen = true;
    }
    let marks = '';
    list.forEach((c, i) => {
      if (finiteNum(c.median)) marks += `<line x1="${(X(i) - colW * 0.34).toFixed(1)}" x2="${(X(i) + colW * 0.34).toFixed(1)}" y1="${Y(c.median).toFixed(1)}" y2="${Y(c.median).toFixed(1)}" class="${cls}-tick"/>`;
    });
    return `${d ? `<path d="${d}" class="${cls}"/>` : ''}${marks}`;
  };
  if (other.length) body += medLine(other, 'bc-med-other');
  body += medLine(cols, 'bc-med');
  cols.forEach((c, i) => {
    const v = market[c.label];
    if (!finiteNum(v)) return;
    const x = X(i);
    const y = Y(v);
    const s = 5.5;
    body += `<path d="M${x.toFixed(1)},${(y - s).toFixed(1)}L${(x + s).toFixed(1)},${y.toFixed(1)}L${x.toFixed(1)},${(y + s).toFixed(1)}L${(x - s).toFixed(1)},${y.toFixed(1)}Z" class="bc-market"/>`;
  });
  return `<svg class="bc-dots" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Dot plot della Fed">${body}</svg>`;
}

function dotSection(view, rows, today, p) {
  const cb = eco.data('cb');
  const seps = cb && Array.isArray(cb.dots) ? cb.dots.filter((x) => x && Array.isArray(x.dots)) : [];
  if (!seps.length) return '';
  const pick = Math.min(seps.length - 1, Math.max(0, +p.cbDots || 0));
  const cols = dotColumns(seps[pick]);
  const otherSep = seps.length > 1 ? seps[pick === 0 ? 1 : 0] : null;
  const other = otherSep ? dotColumns(otherSep) : [];
  // align the other projections to the same years
  const otherByYear = new Map(other.map((c) => [c.label, c]));
  const otherAligned = cols.map((c) => otherByYear.get(c.label) || { label: c.label, rates: [], median: null });
  const market = fedYearEnds(view, rows, today);
  const w = contentWidth() - 32;
  const h = isDesktop() ? 360 : 300;
  const monthName = (d) => `${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
  const chips = seps.slice(0, 2).map((s, i) => `<button class="chip" type="button" data-act="bc-dots" data-v="${i}" aria-pressed="${i === pick}">${esc(i === 0 ? `Ultimo · ${monthName(s.date)}` : `Precedente · ${monthName(s.date)}`)}</button>`).join('');
  const fmt = (v) => (finiteNum(v) ? `${fmtNum(v, 3)}%` : '—');
  const yearsRow = cols.map((c) => `<th scope="col" class="num">${esc(c.label === 'LR' ? 'Lungo p.' : c.label)}</th>`).join('');
  const key = (cls, label) => `<span class="chart-key"><i class="${cls}" aria-hidden="true"></i><span>${esc(label)}</span></span>`;
  return `<section class="section eco-sec" aria-label="Dot plot della Fed">
    <div class="sec-head"><h2>Dot plot della Fed</h2><span class="hint">Dove i membri vedono il tasso</span></div>
    <div class="chips bc-dot-chips" role="group" aria-label="Proiezioni mostrate">${chips}</div>
    <div class="card bc-dots-card">${dotPlotSvg(cols, otherAligned, market, w, h)}
      <div class="chart-legend bc-legend">${key('bc-k-dot', `Membri (${monthName(seps[pick].date)})`)}${key('bc-k-med', 'Mediana')}${otherSep ? key('bc-k-other', `Mediana ${monthName(otherSep.date)}`) : ''}${Object.keys(market).length ? key('bc-k-market', 'Mercato (futures)') : ''}</div>
    </div>
    <div class="table-wrap bc-dots-table-wrap" data-keep-x="bc-dots-table"><table class="table bc-dots-table">
      <thead><tr><th scope="col">Fine anno</th>${yearsRow}</tr></thead>
      <tbody>
        <tr><th scope="row">Mediana ${esc(monthName(seps[pick].date))}</th>${cols.map((c) => `<td class="num">${fmt(c.median)}</td>`).join('')}</tr>
        ${otherSep ? `<tr><th scope="row">Mediana ${esc(monthName(otherSep.date))}</th>${otherAligned.map((c) => `<td class="num">${fmt(c.median)}</td>`).join('')}</tr>` : ''}
        <tr><th scope="row">Mercato</th>${cols.map((c) => `<td class="num">${fmt(market[c.label])}</td>`).join('')}</tr>
      </tbody>
    </table></div>
    <p class="hint">Quattro volte l'anno ogni membro del comitato della Fed indica dove vede il tasso a fine anno (punto medio della forchetta): un punto per membro. La linea unisce le mediane; i rombi sono il livello che oggi pagano i futures. Fonte: Federal Reserve, Summary of Economic Projections.</p>
  </section>`;
}

function methodNote(key) {
  const bank = BANKS[key];
  if (bank.src === 'fed') return 'Probabilità calcolate con il metodo del CME FedWatch dai futures sui Fed Funds a 30 giorni (prezzi TradingView, ritardo fino a 15 minuti). Dicono cosa pagano oggi gli operatori, non cosa farà la Fed. Calendari e dot plot dal sito della Federal Reserve.';
  if (bank.src === 'quarterly') return `Stima dai futures trimestrali sul tasso overnight ${esc(bank.overnight)} (prezzi TradingView): quando in un trimestre ci sono due riunioni, la ripartizione tra le due è approssimata. Il dot plot lo pubblica solo la Fed: le altre banche centrali non diffondono le previsioni dei singoli membri. Calendario dal sito della banca centrale.`;
  return 'In Giappone non ci sono futures sui tassi tra i nostri dati: la stima usa i rendimenti dei titoli di Stato a 3, 6 e 12 mesi ed è solo indicativa. Il dot plot lo pubblica solo la Fed. Calendario dal sito della Bank of Japan.';
}

export function renderRates() {
  const p = prefs();
  const key = bankOf(p);
  const cb = eco.data('cb');
  const chips = bankChips(key);
  if (!cb) return `${chips}${emptyState('cb', { what: 'i dati delle banche centrali' })}`;
  const fut = eco.data('cbfut');
  const today = todayISO();
  const view = bankView(key, { cb, fut: fut && fut.rows, jp: key === 'JPY' ? jpBills() : null, today });
  if (!view) return `${chips}<div class="empty compact"><p>Dati non disponibili per questa banca centrale: riprova più tardi.</p></div>`;
  const probs = meetingProbs(view, 'delta');
  return `${chips}
    ${stampLine(fut ? 'cbfut' : 'cb')}
    ${heroCard(key, view, today, probs)}
    ${meetingsSection(key, view, today, p)}
    ${pathSection(key, view)}
    ${key === 'USD' ? dotSection(view, fut && fut.rows, today, p) : ''}
    <p class="hint eco-foot">${methodNote(key)}</p>`;
}

/* ---------- Actions ---------- */
Object.assign(ACTIONS, {
  'bc-bank': (el) => {
    const p = prefs();
    if (!Object.hasOwn(BANKS, el.dataset.k) || p.cbBank === el.dataset.k) return;
    p.cbBank = el.dataset.k;
    app.render();
  },
  'bc-meet': (el) => {
    const p = prefs();
    const id = el.dataset.id || '';
    // the first time, the meeting open by default counts as open
    const list = Array.isArray(p.cbOpen) ? [...p.cbOpen] : [el.closest('.bc-meets') ? (el.closest('.bc-meets').querySelector('.bc-meet.open [data-id]') || {}).dataset?.id : null].filter(Boolean);
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else list.push(id);
    p.cbOpen = list.slice(-12);
    app.render();
  },
  'bc-dots': (el) => {
    prefs().cbDots = Math.max(0, Math.min(1, +el.dataset.v || 0));
    app.render();
  },
});

export const _test = { target, moveText, countdown, dotPlotSvg };

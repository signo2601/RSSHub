// Central banks (Mercati → Tassi): futures tickers and periods, CME FedWatch method, least-squares path
// for quarterly futures, probability tree, dot plot medians, the view of one bank.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  imm, fedTickers, quarterContracts, futuresTickers, fedPath, lsqPath, probTree, mostLikely, dotColumns, median,
  bankView, meetingProbs, meetingsOf, fedYearEnds, priceAt, STATIC_MEETINGS, BANK_KEYS,
} from '../js/cbank.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('IMM dates, Fed Funds and quarterly tickers', () => {
  assert.equal(imm('2026-12'), '2026-12-16');
  assert.equal(imm('2027-03'), '2027-03-17');
  assert.equal(imm('2027-06'), '2027-06-16');
  const zq = fedTickers('2026-12-12');
  assert.equal(zq[0], 'CBOT:ZQZ2026');
  assert.equal(zq[1], 'CBOT:ZQF2027');
  assert.equal(zq.length, 37);
  const q = quarterContracts('CME:ESR', '2026-12-12');
  assert.deepEqual(q[0], { ticker: 'CME:ESRZ2026', start: '2026-12-16', end: '2027-03-17' });
  assert.equal(q[1].ticker, 'CME:ESRH2027');
  assert.equal(q.length, 9);
  // inside a period: that contract first (its period is not over yet)
  assert.equal(quarterContracts('ICEEUR:SO3', '2027-01-20')[0].ticker, 'ICEEUR:SO3Z2026');
  // the day the period ends, the next one
  assert.equal(quarterContracts('ICEEUR:SO3', '2027-03-17')[0].ticker, 'ICEEUR:SO3H2027');
  const all = futuresTickers('2026-12-12');
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.includes('ICEEUR:SA3Z2026') && all.includes('ICEEUR:SO3U2028'));
});

test('quotes rows: today, yesterday (price − change), a week ago (weekly % change)', () => {
  const row = [95.835, 0.1, 0.095, 0.2];
  assert.equal(priceAt(row), 95.835);
  close(priceAt(row, 'day'), 95.74);
  close(priceAt(row, 'week'), 95.835 / 1.002);
  assert.equal(priceAt(null), null);
  assert.equal(priceAt([95.8, 0, null, null], 'day'), null);
});

test('FedWatch: next month without a meeting gives the rate after; consecutive meetings solved from the average', () => {
  // a hike fully priced on January 27: February averages 0,25 more than today
  const one = fedPath({ meetings: ['2027-01-27'], effr: 4.14, prices: { '2027-01': 100 - 4.1719, '2027-02': 100 - 4.39 }, today: '2026-12-12' });
  assert.equal(one.length, 1);
  close(one[0].start, 4.14);
  close(one[0].end, 4.39);
  close(one[0].delta, 0.25);
  // June 9 and July 28 in consecutive months: June's rate after comes from June's average
  const two = fedPath({
    meetings: ['2027-06-09', '2027-07-28'],
    effr: 4.0,
    prices: { '2027-05': 96, '2027-06': 100 - (9 * 4 + 21 * 4.25) / 30, '2027-07': 100 - 4.25, '2027-08': 100 - 4.25 },
    today: '2027-05-20',
  });
  close(two[0].start, 4.0);
  close(two[0].end, 4.25);
  close(two[1].start, 4.25);
  close(two[1].delta, 0);
  // no futures that far: the path stops
  assert.equal(fedPath({ meetings: ['2030-01-30'], effr: 4, prices: {}, today: '2026-12-12' }).length, 0);
});

test('probability tree: 80% of a hike, then the moves add up; a small cut', () => {
  const t = probTree([0.2, 0.166]);
  close(t[0].get(0), 0.2);
  close(t[0].get(1), 0.8);
  const f = 0.166 / 0.25;
  close(t[1].get(0), 0.2 * (1 - f));
  close(t[1].get(1), 0.2 * f + 0.8 * (1 - f));
  close(t[1].get(2), 0.8 * f);
  close([...t[1].values()].reduce((a, b) => a + b, 0), 1);
  const cut = probTree([-0.1])[0];
  close(cut.get(-1), 0.4);
  close(cut.get(0), 0.6);
  assert.deepEqual(mostLikely(cut), { steps: 0, p: cut.get(0) });
  // a move of more than one step: 0,30 = 0,25 for sure plus 20% of another 0,25
  const big = probTree([0.3])[0];
  close(big.get(1), 0.8);
  close(big.get(2), 0.2);
});

test('least squares: a step priced between two meetings is found at the right one', () => {
  const path = lsqPath({
    meetings: ['2027-02-04', '2027-03-18'],
    lag: 0,
    on0: 2.0,
    today: '2027-01-10',
    instruments: [
      { start: '2027-01-10', end: '2027-02-04', rate: 2.0 },
      { start: '2027-02-04', end: '2027-03-18', rate: 2.25 },
      { start: '2027-03-18', end: '2027-05-01', rate: 2.25 },
    ],
  });
  assert.equal(path.length, 2);
  assert.ok(Math.abs(path[0].delta - 0.25) < 0.01, `first ${path[0].delta}`);
  assert.ok(Math.abs(path[1].delta) < 0.01, `second ${path[1].delta}`);
  // a quarter that averages half a hike with its meeting in the middle: about one hike
  const q = lsqPath({ meetings: ['2027-02-01'], on0: 2, today: '2027-01-01', instruments: [{ start: '2027-01-01', end: '2027-03-02', rate: 2.125 }] });
  assert.ok(Math.abs(q[0].delta - 0.25) < 0.02, `${q[0].delta}`);
  // nothing to fit
  assert.deepEqual(lsqPath({ meetings: ['2027-02-01'], on0: 2, today: '2027-01-01', instruments: [] }), []);
});

test('dot plot: one entry per participant, medians of odd and even counts', () => {
  const cols = dotColumns({ years: ['2026', 'LR'], dots: [[0, 4.125, 3], [0, 3.875, 2], [1, 3, 1], [1, 3.5, 1]] });
  assert.deepEqual(cols[0].rates, [3.875, 3.875, 4.125, 4.125, 4.125]);
  assert.equal(cols[0].median, 4.125);
  assert.equal(cols[1].median, 3.25);
  assert.equal(median([]), null);
  assert.deepEqual(dotColumns(null), []);
});

test('meetings: the API calendar when it has dates, else the published one', () => {
  assert.deepEqual(meetingsOf('EUR', { banks: { EUR: { meetings: ['2027-02-04', '2026-12-17', 'x'] } } }), ['2026-12-17', '2027-02-04']);
  assert.deepEqual(meetingsOf('EUR', { banks: { EUR: { meetings: [] } } }), STATIC_MEETINGS.EUR);
  assert.deepEqual(meetingsOf('JPY', null), STATIC_MEETINGS.JPY);
  for (const k of BANK_KEYS) assert.ok(STATIC_MEETINGS[k].every((d, i, a) => /^\d{4}-\d{2}-\d{2}$/.test(d) && (!i || a[i - 1] < d)), k);
});

test('bank view: Fed meetings with probabilities today, yesterday and a week ago; year-end path', () => {
  const today = '2026-12-12';
  const fut = {};
  // flat at 4,14 until the January meeting, then 4,39 (hike fully priced), unchanged afterwards
  for (const t of fedTickers(today)) {
    const ym = `${t.slice(-4)}-${String('FGHJKMNQUVXZ'.indexOf(t.slice(-5, -4)) + 1).padStart(2, '0')}`;
    const r = ym < '2027-01' ? 4.14 : ym === '2027-01' ? (27 * 4.14 + 4 * 4.39) / 31 : 4.39;
    fut[t] = [100 - r, 0, 0.05, 0];
  }
  const cb = { banks: { USD: { rate: 4, hi: 4.25, on: 4.14, meetings: ['2026-12-09', '2027-01-27', '2027-03-17'] } } };
  const v = bankView('USD', { cb, fut, today });
  assert.equal(v.policy, 4);
  assert.equal(v.meetings.length, 2);
  close(v.meetings[0].delta, 0.25);
  close(v.meetings[0].after, 4.25);
  close(v.meetings[1].delta, 0);
  // yesterday the prices were 0,05 lower, so the rates 0,05 higher everywhere except the anchor
  assert.ok(Number.isFinite(v.meetings[0].deltaDay));
  const probs = meetingProbs(v);
  close(probs.get('2027-01-27').get(1), 1);
  const ends = fedYearEnds(v, fut, today);
  close(ends['2026'], 4.125);
  close(ends['2027'], 4.375);
  // no data for a bank
  assert.equal(bankView('GBP', { cb, fut, today }), null);
});

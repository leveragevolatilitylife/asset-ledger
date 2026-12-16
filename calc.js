/* 資產計算:瀏覽器(window.Calc)與 GitHub Actions(node require)共用,公式只寫在這裡 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const fin = n => typeof n === 'number' && isFinite(n);
  const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
  const round = (n, d = 0) => fin(n) ? Math.round(n * 10 ** d) / 10 ** d : null;
  const DAY = 864e5;
  const toTime = d => Date.parse(d + 'T00:00:00Z');

  /* ---------- 每日快照 ----------
   * data:   data.json(持股股數、現金、外幣部位、負債)
   * prices: { tw:{date,px:{代號:價}}, us:{date,px}, fx:{date,USD,CHF,JPY} }(台幣計價匯率)
   * 沒有新價格的標的沿用 data.json 內的價格,並記在 stale 裡 */
  function snapshot(data, prices, date) {
    const fx = Object.assign({}, data.fx, prices && prices.fx ? pick(prices.fx, ['USD', 'CHF', 'JPY']) : {});
    const stale = [];
    const priceOf = h => {
      const book = prices && prices[h.market === 'US' ? 'us' : 'tw'];
      const p = book && book.px && book.px[h.symbol];
      if (fin(p)) return p;
      if (h.qty) stale.push(h.symbol);
      return h.price;
    };
    let tw = 0, us = 0, pledgePx = null;
    data.holdings.forEach(h => {
      const p = priceOf(h);
      if (h.symbol === data.liabilities.pledgeSymbol) pledgePx = p;
      if (h.market === 'US') us += h.qty * p * fx.USD; else tw += h.qty * p;
    });
    const cash = sum(data.cashAccounts, a => a.amount);
    const L = data.liabilities;
    const ibLoan = sum(data.fxPositions || [], p => -p.units * fx[p.currency]);
    const total = cash + tw + us;
    const debt = (L.mortgage || 0) + (L.pledge || 0) + (L.pledgeInterest || 0) + ibLoan + (L.creditCard || 0);
    const netEx = total - (debt - (L.mortgage || 0));
    const pledged = data.holdings.find(h => h.symbol === L.pledgeSymbol);
    const loan = (L.pledge || 0) + (L.pledgeInterest || 0);
    const collateral = pledged && fin(pledgePx) ? Math.min(L.pledgeQty || 0, pledged.qty) * pledgePx : null;
    return {
      date, cash: round(cash), tw: round(tw), us: round(us), total: round(total), debt: round(debt),
      net: round(total - debt), netEx: round(netEx), leverage: netEx > 0 ? round(total / netEx, 4) : null,
      pledgeRatio: loan && fin(collateral) ? round(collateral / loan, 4) : null,
      bench0050: prices && prices.tw && prices.tw.px && fin(prices.tw.px['0050']) ? prices.tw.px['0050'] : null,
      priceDates: { tw: prices && prices.tw ? prices.tw.date : null, us: prices && prices.us ? prices.us.date : null, fx: prices && prices.fx ? prices.fx.date : null },
      stale
    };
  }
  function pick(o, keys) { const r = {}; keys.forEach(k => { if (fin(o[k])) r[k] = o[k]; }); return r; }

  /* ---------- 月紀錄 + 每日快照 → 一條曲線 ----------
   * 月紀錄視為月底數值;每日快照開始的那個月起只用每日資料 */
  function monthPoint(m) {
    const total = (m.cash || 0) + (m.tw || 0) + (m.us || 0);
    const debt = (m.mortgage || 0) + (m.pledge || 0) + (m.pledgeInterest || 0) + (m.ibLoan || 0) + (m.creditCard || 0);
    const hasDebt = debt > 0, netEx = total - (debt - (m.mortgage || 0));
    const [y, mo] = m.month.split('-').map(Number);
    const end = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
    return { date: end, kind: 'M', total, net: hasDebt ? total - debt : null, netEx: hasDebt ? netEx : null,
      leverage: hasDebt && netEx > 0 ? total / netEx : null, pledgeRatio: null };
  }
  // bench:0050 月底收盤價 { 'YYYY-MM': 價格 };每日快照的 0050 價格放在 point.bench0050。結果每點多一個 bench 欄位
  function series(monthly, daily, bench) {
    bench = bench || {};
    const days = (daily || []).slice().sort((a, b) => a.date.localeCompare(b.date))
      .map(p => Object.assign({ kind: 'D' }, p, { bench: fin(p.bench0050) ? p.bench0050 : null }));
    const start = days.length ? days[0].date.slice(0, 7) : '9999-99';
    const months = (monthly || []).filter(m => m.month < start)
      .map(m => Object.assign(monthPoint(m), { bench: fin(bench[m.month]) ? bench[m.month] : null })).filter(p => fin(p.netEx));
    return months.sort((a, b) => a.date.localeCompare(b.date)).concat(days);
  }

  // 個人與 0050 對照:以 from 日期(含)之後第一個兩者都有值的點為基準 = 100
  function compare(points, from, { riskFree = 0 } = {}) {
    const both = points.filter(p => fin(p.netEx) && fin(p.bench));
    const inRange = both.filter(p => p.date >= (from || ''));
    if (inRange.length < 2) return null;
    const b0 = inRange[0], last = inRange[inRange.length - 1];
    const mine = metrics(both, { key: 'netEx', riskFree }), bench = metrics(both, { key: 'bench', riskFree });
    return {
      base: b0.date, dates: inRange.map(p => p.date),
      mineIdx: inRange.map(p => p.netEx / b0.netEx * 100), benchIdx: inRange.map(p => p.bench / b0.bench * 100),
      period: { mine: last.netEx / b0.netEx - 1, bench: last.bench / b0.bench - 1 }, mine, bench
    };
  }

  /* ---------- 指標(以 key 欄位計算,預設淨資產不含房貸) ---------- */
  function stdev(a) {
    if (a.length < 2) return null;
    const m = a.reduce((s, x) => s + x, 0) / a.length;
    return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
  }
  function metrics(points, { key = 'netEx', riskFree = 0, minDaily = 20 } = {}) {
    const pts = points.filter(p => fin(p[key]));
    if (!pts.length) return null;
    const last = pts[pts.length - 1], v = p => p[key];
    // 回撤與水下時間(日曆天)
    let peak = pts[0], mdd = { value: 0, peak: pts[0].date, trough: pts[0].date }, longest = 0, dd = [];
    pts.forEach(p => {
      if (v(p) >= v(peak)) peak = p;
      const d = v(p) / v(peak) - 1;
      dd.push({ date: p.date, value: d });
      if (d < mdd.value) mdd = { value: d, peak: peak.date, trough: p.date };
      longest = Math.max(longest, (toTime(p.date) - toTime(peak.date)) / DAY);
    });
    const underwater = (toTime(last.date) - toTime(peak.date)) / DAY;
    // 期間報酬:以前一期最後一點為基準
    const before = prefix => { for (let i = pts.length - 1; i >= 0; i--) if (pts[i].date < prefix) return pts[i]; return null; };
    const mBase = before(last.date.slice(0, 7)), yBase = before(last.date.slice(0, 4));
    const prev = pts.length > 1 ? pts[pts.length - 2] : null;
    // 波動度與 Sharpe:每日點數足夠用日報酬(×√252),否則用月報酬(×√12)
    const daily = pts.filter(p => p.kind === 'D'), useDaily = daily.length > minDaily;
    const base = useDaily ? daily : pts.filter(p => p.kind === 'M');
    const rets = [];
    for (let i = 1; i < base.length; i++) rets.push(v(base[i]) / v(base[i - 1]) - 1);
    const n = useDaily ? 252 : 12, sd = stdev(rets);
    const mean = rets.length ? rets.reduce((s, x) => s + x, 0) / rets.length : null;
    const vol = fin(sd) ? sd * Math.sqrt(n) : null;
    return {
      last, prev, change: prev ? v(last) - v(prev) : null,
      mtd: mBase ? v(last) / v(mBase) - 1 : null, ytd: yBase ? v(last) / v(yBase) - 1 : null,
      mtdBase: mBase && mBase.date, ytdBase: yBase && yBase.date,
      dd: dd[dd.length - 1].value, mdd, underwater, longestUnderwater: longest, peak: peak.date, drawdowns: dd,
      vol, sharpe: fin(vol) && vol > 0 ? (mean * n - riskFree) / vol : null,
      basis: useDaily ? `日報酬 ${rets.length} 筆` : `月報酬 ${rets.length} 筆`
    };
  }

  return { snapshot, series, metrics, compare, monthPoint, fin };
});

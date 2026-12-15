/* 主程式:狀態、計算、四個頁面與事件 */
(() => {
  const { esc, fin, money, wan, pct, sign, signed, chart, form, COLORS } = UI;
  const $ = id => document.getElementById(id);
  let data = null, cfg = null, sha = null, dirty = false, tab = 'overview', range = 24, market = 'ALL', local = false, idle;

  /* ---------- 計算(所有衍生數字只在這裡算) ---------- */
  const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
  const DEBTS = [['mortgage', '房貸(本利和)'], ['pledge', '股票質押本金'], ['pledgeInterest', '質押未償利息'], ['ibLoan', 'IB 外幣融資'], ['creditCard', '信用卡']];
  function calc(m) {
    const total = (m.cash || 0) + (m.tw || 0) + (m.us || 0);
    const hasDebt = DEBTS.some(([k]) => fin(m[k]));
    const debt = sum(DEBTS, ([k]) => m[k]);
    const netEx = total - (debt - (m.mortgage || 0));
    return { ...m, total, debt, hasDebt, net: hasDebt ? total - debt : null, netEx: hasDebt ? netEx : null,
      cashRatio: total ? (m.cash || 0) / total : null, leverage: hasDebt && netEx > 0 ? total / netEx : null,
      unrealizedRate: m.invCost ? m.unrealized / m.invCost : null };
  }
  const months = () => data.monthly.map(calc).sort((a, b) => a.month.localeCompare(b.month));
  const rate = h => h.currency === 'USD' ? data.fx.USD : 1;
  const value = h => h.qty * h.price * rate(h);
  const cost = h => h.qty * h.avgCost * rate(h);
  const cashTotal = () => sum(data.cashAccounts, a => a.amount);
  // 外幣融資:負部位 = 借款,換算台幣
  const ibLoan = () => sum(data.fxPositions, p => -p.units * data.fx[p.currency]);
  const pledgeStock = () => data.holdings.find(h => h.symbol === data.liabilities.pledgeSymbol);
  const thisMonth = () => new Date().toLocaleDateString('sv-SE').slice(0, 7);

  function commit() {
    data.updatedAt = new Date().toLocaleString('sv-SE').replace(' ', 'T');
    dirty = true; render();
  }

  /* ---------- 共用片段 ---------- */
  const kpi = (label, v, sub = '', cls = '') => `<div class="kpi"><label>${label}</label><b class="${cls}">${v}</b><span>${sub}</span></div>`;
  const panel = (title, body, actions = '') => `<div class="panel"><div class="head"><h2>${title}</h2><div>${actions}</div></div>${body}</div>`;
  const table = (heads, rows) => `<div class="scroll"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${heads.length}" class="muted">尚無資料</td></tr>`}</tbody></table></div>`;
  const btn = (act, label, arg = '', cls = '') => `<button class="btn ${cls}" data-act="${act}" data-arg="${esc(arg)}">${label}</button>`;
  const bar = (label, ratio, text, target) => `<div class="bar"><span>${esc(label)}</span><div class="track"><div class="fill" style="width:${Math.max(0, Math.min(1, ratio || 0)) * 100}%"></div>${fin(target) ? `<div class="mark" style="left:${target * 100}%"></div>` : ''}</div><span class="val">${text}</span></div>`;

  /* ---------- 頁面 ---------- */
  const views = {
    overview() {
      const all = months(), last = all.at(-1), prev = all.at(-2);
      if (!last) return panel('月紀錄', '尚無資料', btn('month', '＋ 新增月紀錄'));
      const shown = range ? all.slice(-range) : all, labels = shown.map(m => m.month);
      const diff = (k) => prev && fin(last[k]) && fin(prev[k]) ? last[k] - prev[k] : null;
      const change = k => `<span class="${sign(diff(k))}">${signed(diff(k), wan)}</span> vs 上月`;
      return `<div class="kpis">
        ${kpi('總資產', wan(last.total), change('total'))}
        ${kpi('淨資產(含房貸)', wan(last.net), change('net'))}
        ${kpi('淨資產(不含房貸)', wan(last.netEx), change('netEx'))}
        ${kpi('槓桿比', fin(last.leverage) ? last.leverage.toFixed(2) + 'x' : '—', '總資產 ÷ 淨資產(不含房貸)')}
        ${kpi('現金水位', pct(last.cashRatio), wan(last.cash))}
        ${kpi('台股未實現報酬', pct(last.unrealizedRate), fin(last.unrealized) ? wan(last.unrealized) : last.month + ' 尚未填寫', sign(last.unrealized))}
      </div>
      <div class="actions" style="margin:0 0 10px">${[[12, '1 年'], [24, '2 年'], [0, '全部']].map(([n, t]) => btn('range', t, n, range === n ? 'on' : '')).join('')}</div>
      ${panel('資產組成', chart(labels, [['現金', 'cash'], ['台股', 'tw'], ['海外', 'us']].map(([name, k], i) => ({ name, color: COLORS[i], values: shown.map(m => m[k] || 0) })), { type: 'stack', width: 1040, height: 280 }))}
      <div class="two">
        ${panel('淨資產走勢', chart(labels, [['含房貸', 'net'], ['不含房貸', 'netEx']].map(([name, k], i) => ({ name, color: COLORS[i], values: shown.map(m => m[k]) }))))}
        ${panel('總資產月增減', chart(labels, [{ name: '月增減', values: shown.map(m => { const i = all.indexOf(m); return i > 0 ? m.total - all[i - 1].total : null; }) }], { type: 'bar' }))}
      </div>
      ${panel('月紀錄', table(['月份', '現金', '台股', '海外', '總資產', '淨資產', '槓桿', ''],
        [...all].reverse().map(m => `<tr><td>${esc(m.month)}</td><td>${money(m.cash)}</td><td>${money(m.tw)}</td><td>${money(m.us)}</td><td>${money(m.total)}</td><td>${money(m.net)}</td><td>${fin(m.leverage) ? m.leverage.toFixed(2) : '—'}</td><td>${btn('month', '編輯', m.month)}</td></tr>`)), btn('month', '＋ 新增月紀錄'))}`;
    },

    holdings() {
      const active = data.holdings.filter(h => h.qty), tw = sum(active.filter(h => h.market === 'TW'), value), us = sum(active.filter(h => h.market === 'US'), value);
      const cash = cashTotal(), total = tw + us + cash;
      const buckets = {};
      active.forEach(h => buckets[h.bucket] = (buckets[h.bucket] || 0) + value(h));
      buckets['現金'] = cash;
      const names = [...new Set([...Object.keys(data.targets), ...Object.keys(buckets)])];
      const rows = mk => data.holdings.map((h, i) => ({ h, i })).filter(x => x.h.market === mk).sort((a, b) => value(b.h) - value(a.h)).map(({ h, i }) => {
        const pl = value(h) - cost(h);
        return `<tr><td>${esc(h.symbol)} <span class="muted small">${esc(h.name)}</span></td><td>${money(h.qty, h.qty % 1 ? 6 : 0)}</td><td>${money(h.avgCost, 2)}</td>
          <td><input type="number" step="any" data-price="${i}" value="${h.price}" aria-label="${esc(h.symbol)} 現價"></td><td>${money(value(h))}</td>
          <td class="${sign(pl)}">${signed(pl, money)}</td><td class="${sign(pl)}">${cost(h) ? signed(pl / cost(h), pct) : '—'}</td><td>${btn('holding', '編輯', i)}</td></tr>`;
      });
      const heads = ['標的', '股數', '均價', '現價', '市值(TWD)', '損益(TWD)', '報酬率', ''];
      return `<div class="kpis">${kpi('台股市值', wan(tw))}${kpi('海外市值', wan(us), 'USD/TWD ' + data.fx.USD)}${kpi('持股＋現金', wan(total))}</div>
      ${panel('配置:實際 vs 目標', names.map(n => { const w = total ? (buckets[n] || 0) / total : 0, t = data.targets[n];
        return bar(n, w, `${pct(w)} / ${fin(t) ? pct(t, 0) : '—'}`, t); }).join('') + '<p class="note">長條=實際占比,白線=目標。</p>', btn('targets', '修改目標'))}
      ${panel('台股', table(heads, rows('TW')), btn('holding', '＋ 新增標的', 'new'))}
      ${panel('海外(價格為 USD)', table(heads, rows('US')))}
      <div class="two">
        ${panel('現金帳戶', table(['帳戶', '金額(TWD)', ''], data.cashAccounts.map((a, i) => `<tr><td>${esc(a.account)}</td><td>${money(a.amount)}</td><td>${btn('cash', '編輯', i)}</td></tr>`)), btn('cash', '＋ 帳戶', 'new'))}
        ${panel('匯率與外幣部位', table(['項目', '數值'], [...Object.entries(data.fx).map(([k, v]) => `<tr><td>${esc(k)}/TWD</td><td>${money(v, 4)}</td></tr>`),
          ...data.fxPositions.map(p => `<tr><td>${esc(p.currency)} 部位(負=借款)</td><td>${money(p.units)}</td></tr>`)]), btn('fx', '更新'))}
      </div>
      ${panel('寫入月紀錄', `<p class="muted">用目前的持股、現金、匯率與負債,建立或覆蓋某個月份的紀錄。</p>`, btn('snapshot', '寫入月紀錄', '', 'primary'))}`;
    },

    risk() {
      const L = data.liabilities, all = months(), h = pledgeStock();
      const now = { ...L, ibLoan: ibLoan() }, debt = sum(DEBTS, ([k]) => now[k]);
      const loan = (L.pledge || 0) + (L.pledgeInterest || 0), qty = Math.min(L.pledgeQty || 0, h ? h.qty : 0), coll = h ? qty * h.price : 0;
      const ratio = loan ? coll / loan : null, canDrop = coll ? 1 - L.marginCallRatio * loan / coll : null;
      const ib = data.ib || {}, ibRatio = ib.margin ? ib.nlv / ib.margin : null;
      const stress = [0, .1, .2, .3, .35, .4, .5].map(d => {
        const v = coll * (1 - d), r = loan ? v / loan : null, need = Math.max(0, loan - v / L.targetRatio);
        return `<tr><td>-${pct(d, 0)}</td><td>${money(h ? h.price * (1 - d) : null, 2)}</td><td class="${r < L.marginCallRatio ? 'up' : ''}">${pct(r, 0)}${r < L.marginCallRatio ? ' 追繳' : ''}</td><td>${money(need)}</td></tr>`;
      });
      const hist = all.filter(m => m.hasDebt), labels = hist.map(m => m.month);
      return `${fin(ratio) && ratio < L.targetRatio ? `<div class="warn">質押維持率 ${pct(ratio, 0)} 低於你設定的目標 ${pct(L.targetRatio, 0)}。</div>` : ''}
      <div class="kpis">
        ${kpi('質押維持率', pct(ratio, 0), `追繳線 ${pct(L.marginCallRatio, 0)}`)}
        ${kpi('可承受跌幅', pct(canDrop), h ? `${esc(h.symbol)} 追繳價 ${money(h.price * (1 - canDrop), 2)}` : '')}
        ${kpi('IB 維持率', pct(ibRatio, 0), `淨清算 ÷ 維持保證金${ib.asOf ? ' · ' + esc(ib.asOf) : ''}`)}
      </div>
      <div class="two">
        ${panel('目前負債', DEBTS.map(([k, n]) => bar(n, debt ? (now[k] || 0) / debt : 0, wan(now[k]))).join('') + `<p class="note">合計 ${wan(debt)}。IB 融資由外幣部位自動換算。</p>`, btn('liab', '修改'))}
        ${panel('質押壓力測試', table(['跌幅', '股價', '維持率', `補回 ${pct(L.targetRatio, 0)} 需還款`], stress) + `<p class="note">擔保品 ${esc(L.pledgeSymbol)} ${money(qty)} 股;債務=本金＋未償利息。實際追繳規則以券商為準。</p>`)}
      </div>
      <div class="two">
        ${panel('負債歷史', chart(labels, DEBTS.map(([k, name], i) => ({ name, color: COLORS[i], values: hist.map(m => m[k] || 0) })), { type: 'stack' }))}
        ${panel('槓桿比歷史', chart(labels, [{ name: '槓桿比', color: COLORS[0], values: hist.map(m => m.leverage) }], { format: v => fin(v) ? v.toFixed(2) + 'x' : '—' }))}
      </div>`;
    },

    flow() {
      const list = data.trades.map((t, i) => ({ t, i })).filter(x => market === 'ALL' || x.t.market === market).sort((a, b) => b.t.date.localeCompare(a.t.date) || b.i - a.i);
      const byYear = {};
      months().forEach(m => { if (fin(m.dividendYTD)) byYear[m.month.slice(0, 4)] = m.dividendYTD; }); // 當年最後一筆累計值
      const years = Object.keys(byYear).sort(), maxDiv = Math.max(1, ...Object.values(byYear));
      const b = data.budget, inc = sum(b.income, x => x.amount), exp = sum(b.expense, x => x.amount);
      const items = kind => table(['項目', '金額', ''], b[kind].map((x, i) => `<tr><td>${esc(x.item)}</td><td>${money(x.amount)}</td><td>${btn('budget', '編輯', kind + ':' + i)}</td></tr>`));
      return `<div class="two">
        ${panel('年度股利', years.map(y => bar(y, byYear[y] / maxDiv, money(byYear[y]))).join('') + '<p class="note">取各年度最後一筆「已領股利」累計值,請在月紀錄更新。</p>')}
        ${panel(`${esc(b.year)} 收支預估`, `<div class="kpis compact">${kpi('收入', wan(inc))}${kpi('支出', wan(exp))}${kpi('結餘', wan(inc - exp), '', sign(inc - exp))}</div>`)}
      </div>
      <div class="two">${panel('收入項目', items('income'), btn('budget', '＋', 'income:new'))}${panel('支出項目', items('expense'), btn('budget', '＋', 'expense:new'))}</div>
      ${panel('台股月損益', chart(data.twPnl.map(x => x.month), [{ name: '已實現＋未實現', values: data.twPnl.map(x => x.realized + x.unrealized) }], { type: 'bar', width: 1040 })
        + '<p class="note">匯入自原 Excel 的月結表;新月份可在下方新增。</p>', btn('pnl', '＋ 月結'))}
      ${panel(`交易紀錄(${list.length} 筆)`, table(['日期', '市場', '標的', '買賣', '數量', '價格', '金額', '費用＋稅', ''], list.map(({ t, i }) =>
        `<tr><td>${esc(t.date)}</td><td>${t.market === 'TW' ? '台股' : '美股'}</td><td>${esc(t.symbol)}</td><td class="${t.side === 'buy' ? 'up' : 'down'}">${t.side === 'buy' ? '買' : '賣'}</td><td>${money(t.qty, t.qty % 1 ? 4 : 0)}</td><td>${money(t.price, 2)}</td><td>${money(t.qty * t.price, t.market === 'US' ? 2 : 0)}</td><td>${money(t.fee + t.tax, t.market === 'US' ? 2 : 0)}</td><td>${btn('trade', '編輯', i)}</td></tr>`)),
        [['ALL', '全部'], ['TW', '台股'], ['US', '美股']].map(([k, n]) => btn('market', n, k, market === k ? 'on' : '')).join(' ') + ' ' + btn('trade', '＋ 新增交易', 'new', 'primary'))}`;
    }
  };

  /* ---------- 編輯動作 ---------- */
  const fieldsFrom = (obj, spec) => spec.map(([key, label, type, options]) => ({ key, label, type, options, value: obj[key] ?? '' }));
  async function edit(title, list, index, spec, defaults = {}, check = () => true) {
    const isNew = index === 'new';
    const res = await form(title, fieldsFrom(isNew ? defaults : list[index], spec), { remove: !isNew });
    if (!res) return;
    if (res === 'delete') list.splice(Number(index), 1);
    else { if (!check(res)) return; isNew ? list.push(res) : Object.assign(list[index], res); }
    commit();
  }
  const need = (ok, msg) => { if (!ok) alert(msg); return ok; };

  const actions = {
    range: a => { range = Number(a); render(); },
    market: a => { market = a; render(); },
    async month(m) {
      const old = data.monthly.find(x => x.month === m), last = months().at(-1) || {};
      const base = old || { ...last, month: thisMonth(), income: null, expense: null, bench0050: null };
      const spec = [['month', '月份 (YYYY-MM)', 'month'], ['cash', '現金'], ['tw', '台股市值'], ['us', '海外市值'], ['invCost', '台股投資成本'], ['unrealized', '台股未實現損益'], ['dividendYTD', '今年已領股利'],
        ...DEBTS, ['ibNlv', 'IB 淨清算 (USD)'], ['ibMargin', 'IB 維持保證金 (USD)'], ['income', '本月收入'], ['expense', '本月支出']];
      const res = await form(old ? `編輯 ${m}` : '新增月紀錄', fieldsFrom(base, spec), { remove: !!old, note: old ? '' : '數字預先帶入上一筆,改成本月即可。' });
      if (!res) return;
      if (res === 'delete') data.monthly = data.monthly.filter(x => x !== old);
      else {
        if (!need(/^\d{4}-\d{2}$/.test(res.month), '月份格式需為 YYYY-MM')) return;
        if (!need(!data.monthly.some(x => x !== old && x.month === res.month), '這個月份已有紀錄,請直接編輯')) return;
        Object.keys(res).forEach(k => res[k] === null && delete res[k]);
        const next = { ...(old || {}), ...res };
        spec.forEach(([k]) => { if (!(k in res)) delete next[k]; });
        data.monthly = data.monthly.filter(x => x !== old).concat(next);
        if (next.ibNlv && next.ibMargin && next.month >= (data.ib.asOf || '')) data.ib = { nlv: next.ibNlv, margin: next.ibMargin, asOf: next.month };
      }
      commit();
    },
    holding: i => edit('持股', data.holdings, i, [['symbol', '代號', 'text'], ['name', '名稱', 'text'], ['market', '市場', 'select', [['TW', '台股'], ['US', '海外']]], ['qty', '股數'], ['avgCost', '均價'], ['price', '現價'], ['bucket', '配置分類', 'text']],
      { market: 'TW', bucket: '台股波動率輪動' }, r => need(r.symbol && fin(r.qty) && fin(r.price) && fin(r.avgCost), '代號、股數、均價、現價都要填') && (r.currency = r.market === 'US' ? 'USD' : 'TWD')),
    cash: i => edit('現金帳戶', data.cashAccounts, i, [['account', '帳戶', 'text'], ['amount', '金額(TWD)']], {}, r => need(r.account && fin(r.amount), '請填帳戶與金額')),
    async fx() {
      const fields = Object.entries(data.fx).map(([k, v]) => ({ key: k, label: k + '/TWD', value: v }));
      data.fxPositions.forEach((p, i) => fields.push({ key: 'u' + i, label: p.currency + ' 部位(負=借款)', value: p.units }));
      const res = await form('匯率與外幣部位', fields);
      if (!res) return;
      if (!need(Object.values(res).every(fin), '每一欄都要填數字')) return;
      Object.keys(data.fx).forEach(k => data.fx[k] = res[k]);
      data.fxPositions.forEach((p, i) => { p.units = res['u' + i]; });
      commit();
    },
    async targets() {
      const names = [...new Set([...Object.keys(data.targets), ...data.holdings.map(h => h.bucket), '現金'])];
      const res = await form('目標配置 (%)', names.map((n, i) => ({ key: 't' + i, label: n, value: +((data.targets[n] || 0) * 100).toFixed(2) })));
      if (!res) return;
      const total = sum(Object.values(res), v => v);
      if (!need(Math.abs(total - 100) < .01, `目標合計需為 100%,目前 ${total}%`)) return;
      data.targets = Object.fromEntries(names.map((n, i) => [n, (res['t' + i] || 0) / 100]).filter(x => x[1]));
      commit();
    },
    async liab() {
      const res = await form('負債與質押設定', fieldsFrom(data.liabilities, [['mortgage', '房貸(本利和)'], ['pledge', '質押本金'], ['pledgeInterest', '質押未償利息'], ['creditCard', '信用卡'],
        ['pledgeSymbol', '擔保品代號', 'text'], ['pledgeQty', '質押股數'], ['pledgeRate', '質押年利率 (小數)'], ['marginCallRatio', '追繳線 (1.3=130%)'], ['targetRatio', '維持率下限目標 (1.85=185%)']]), { note: 'IB 融資請到「持股與配置 → 匯率與外幣部位」更新。' });
      if (!res || !need(res.targetRatio > 0 && res.marginCallRatio > 0, '追繳線與目標維持率要大於 0')) return;
      Object.assign(data.liabilities, res); commit();
    },
    async snapshot() {
      const res = await form('寫入月紀錄', [{ key: 'month', label: '月份', type: 'month', value: thisMonth() }], { note: '會覆蓋該月的現金、市值、成本與負債;股利、收支不變。歷史月份請勿用目前數字覆蓋。' });
      if (!res || !need(/^\d{4}-\d{2}$/.test(res.month), '月份格式需為 YYYY-MM')) return;
      let row = data.monthly.find(x => x.month === res.month);
      if (!row) data.monthly.push(row = { month: res.month });
      const tw = data.holdings.filter(h => h.market === 'TW'), us = data.holdings.filter(h => h.market === 'US'), L = data.liabilities;
      const r = n => Math.round(n);
      Object.assign(row, { cash: r(cashTotal()), tw: r(sum(tw, value)), us: r(sum(us, value)), invCost: r(sum(tw, cost)), unrealized: r(sum(tw, value) - sum(tw, cost)),
        mortgage: L.mortgage, pledge: L.pledge, pledgeInterest: L.pledgeInterest, ibLoan: r(ibLoan()), creditCard: L.creditCard });
      tab = 'overview'; commit();
    },
    async trade(i) {
      const isNew = i === 'new';
      const base = isNew ? { date: new Date().toLocaleDateString('sv-SE'), market: 'TW', side: 'buy', fee: 0, tax: 0 } : data.trades[i];
      const fields = fieldsFrom(base, [['date', '日期', 'date'], ['market', '市場', 'select', [['TW', '台股'], ['US', '美股']]], ['symbol', '代號', 'text'], ['side', '買賣', 'select', [['buy', '買進'], ['sell', '賣出']]], ['qty', '數量'], ['price', '價格'], ['fee', '手續費'], ['tax', '交易稅']]);
      if (isNew) fields.push({ key: 'apply', label: '同步更新持股股數與均價', type: 'checkbox', value: true });
      const res = await form(isNew ? '新增交易' : '編輯交易', fields, { remove: !isNew, note: isNew ? '現金帳戶不會自動扣款,請另行更新。' : '修改或刪除舊交易不會回推持股。' });
      if (!res) return;
      if (res === 'delete') data.trades.splice(Number(i), 1);
      else {
        res.symbol = res.symbol.toUpperCase(); res.fee = res.fee || 0; res.tax = res.tax || 0;
        if (!need(res.date && res.symbol && res.qty > 0 && res.price > 0, '日期、代號、數量、價格都要填,且大於 0')) return;
        const { apply, ...t } = res;
        if (apply) {
          let h = data.holdings.find(x => x.symbol === t.symbol && x.market === t.market);
          if (t.side === 'sell' && !need(h && h.qty >= t.qty - 1e-9, '賣出數量大於持股,請確認或取消勾選同步')) return;
          if (!h) data.holdings.push(h = { symbol: t.symbol, name: t.symbol, market: t.market, currency: t.market === 'US' ? 'USD' : 'TWD', qty: 0, avgCost: 0, price: t.price, bucket: t.market === 'US' ? '美股波動率輪動' : '台股波動率輪動' });
          if (t.side === 'buy') { h.avgCost = (h.qty * h.avgCost + t.qty * t.price) / (h.qty + t.qty); h.qty += t.qty; }
          else h.qty = Math.max(0, +(h.qty - t.qty).toFixed(8));
          data.trades.push(t);
        } else isNew ? data.trades.push(t) : (data.trades[i] = t);
      }
      commit();
    },
    budget(arg) {
      const [kind, i] = arg.split(':');
      return edit(kind === 'income' ? '收入項目' : '支出項目', data.budget[kind], i, [['item', '項目', 'text'], ['amount', '年度金額']], {}, r => need(r.item && fin(r.amount), '請填項目與金額'));
    },
    async pnl() {
      const res = await form('台股月結', [{ key: 'month', label: '月份', type: 'month', value: thisMonth() }, { key: 'realized', label: '已實現損益', value: 0 }, { key: 'unrealized', label: '未實現損益', value: 0 }]);
      if (!res || !need(res.month, '請填月份')) return;
      res.realized = res.realized || 0; res.unrealized = res.unrealized || 0;
      data.twPnl = data.twPnl.filter(x => x.month !== res.month).concat(res).sort((a, b) => a.month.localeCompare(b.month));
      commit();
    }
  };

  /* ---------- 畫面與事件 ---------- */
  function render() {
    const tabs = [['overview', '資產總覽'], ['holdings', '持股與配置'], ['risk', '負債與風險'], ['flow', '交易・股利・收支']];
    $('tabs').innerHTML = tabs.map(([k, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('');
    $('view').innerHTML = views[tab]() + `<div class="actions">${local ? btn('export', '下載 data.json') : btn('excel', '下載 Excel') + btn('reset', '清除此裝置設定')}</div>`;
    $('saveBtn').hidden = local || !dirty; $('lockBtn').hidden = false;
    $('status').textContent = local ? '本機試用(不會上傳)' : dirty ? '有未儲存的修改' : '已同步';
  }
  function download(blob, name) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  actions.export = () => download(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), 'data.json');
  actions.excel = async () => {
    if (dirty && !confirm('尚有未儲存的修改,Excel 不會包含。仍要下載?')) return;
    try { download(await Store.downloadExcel(cfg), '資產紀錄.xlsx'); }
    catch (e) { alert(e.message + '\n若剛儲存,請等 GitHub Actions 產生完成(約 1 分鐘)。'); }
  };
  actions.reset = () => { if (confirm('清除此瀏覽器儲存的加密金鑰?(資料仍在 repo)')) { Store.forget(); dirty = false; location.reload(); } };

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab],[data-act]');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; render(); } else actions[t.dataset.act](t.dataset.arg);
  });
  document.addEventListener('change', e => {
    const i = e.target.dataset.price;
    if (i === undefined) return;
    const v = Number(e.target.value);
    if (v > 0) { data.holdings[i].price = v; commit(); } else render();
  });
  $('saveBtn').onclick = async () => {
    $('saveBtn').disabled = true; $('status').textContent = '儲存中…';
    const snapshot = data.updatedAt;
    try { sha = await Store.save(cfg, data, sha); if (data.updatedAt === snapshot) dirty = false; render(); }
    catch (e) { $('status').textContent = '儲存失敗'; alert(e.message); }
    $('saveBtn').disabled = false;
  };
  const lock = () => { if (dirty && !confirm('有未儲存的修改,鎖定後會遺失。確定?')) return; dirty = false; location.reload(); };
  $('lockBtn').onclick = lock;
  addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
  // 閒置 15 分鐘自動鎖定(有未儲存修改時不鎖,避免遺失)
  const poke = () => { clearTimeout(idle); idle = setTimeout(() => { if (data && !dirty) location.reload(); }, 15 * 60 * 1000); };
  ['pointerdown', 'keydown'].forEach(n => addEventListener(n, poke));

  /* ---------- 登入畫面 ---------- */
  function start() {
    $('gate').hidden = true; $('app').hidden = false; render(); poke();
  }
  function gate() {
    const has = Store.hasConfig();
    const input = (id, label, type, extra = '') => `<label>${label}<input id="${id}" type="${type}" ${extra}></label>`;
    $('gate').innerHTML = `<div class="panel"><h2>${has ? '解鎖' : '第一次設定'}</h2><form id="login" class="form">
      ${has ? '' : input('owner', 'GitHub 帳號', 'text', 'value="leveragevolatilitylife" required autocomplete="off"') + input('repo', '私人資料 repo', 'text', 'value="asset-data" required autocomplete="off"')
        + input('token', 'Fine-grained token(只開該 repo 的 Contents 讀寫)', 'password', 'required autocomplete="off"')}
      ${input('pw', has ? '密碼' : '設定解鎖密碼(至少 10 字)', 'password', `required ${has ? '' : 'minlength="10"'}`)}
      <button class="btn primary">${has ? '解鎖' : '連線並記住'}</button></form><p class="error" id="err"></p>
      <div class="actions">${has ? '<button class="btn" id="forget">重新設定</button>' : ''}<label class="btn">用本機 data.json 試用<input type="file" id="file" accept=".json" hidden></label></div></div>`;
    $('login').onsubmit = async e => {
      e.preventDefault(); $('err').textContent = '連線中…';
      try {
        const next = has ? await Store.openConfig($('pw').value) : { owner: $('owner').value.trim(), repo: $('repo').value.trim(), token: $('token').value.trim() };
        ({ data, sha } = await Store.load(next));
        if (!has) await Store.saveConfig(next, $('pw').value);
        cfg = next; $('gate').innerHTML = ''; start();
      } catch (err) { $('err').textContent = err.message; }
    };
    if (has) $('forget').onclick = () => { if (confirm('清除此瀏覽器的設定?')) { Store.forget(); gate(); } };
    $('file').onchange = async e => {
      try {
        const d = JSON.parse(await e.target.files[0].text());
        if (!Array.isArray(d.monthly) || !Array.isArray(d.holdings)) throw new Error('不是資產資料格式');
        data = d; local = true; $('gate').innerHTML = ''; start();
      } catch (err) { $('err').textContent = err.message; }
    };
  }
  gate();
})();

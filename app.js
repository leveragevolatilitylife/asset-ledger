/* 主程式:每日資產曲線(唯讀)+ 部位設定(寫回私人 repo 的 data.json) */
(() => {
  const { esc, fin, money, wan, pct, sign, signed, tchart, form, COLORS } = UI;
  const $ = id => document.getElementById(id);
  let data = null, daily = { points: [] }, cfg = null, sha = null, dirty = false, tab = 'curve', range = 365, local = false, idle;

  /* ---------- 共用片段 ---------- */
  const kpi = (label, v, sub = '', cls = '') => `<div class="kpi"><label>${label}</label><b class="${cls}">${v}</b><span>${sub}</span></div>`;
  const panel = (title, body, actions = '') => `<div class="panel"><div class="head"><h2>${title}</h2><div>${actions}</div></div>${body}</div>`;
  const table = (heads, rows) => `<div class="scroll"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${heads.length}" class="muted">尚無資料</td></tr>`}</tbody></table></div>`;
  const btn = (act, label, arg = '', cls = '') => `<button class="btn ${cls}" data-act="${act}" data-arg="${esc(arg)}">${label}</button>`;
  const days = n => fin(n) ? `${Math.round(n)} 天` : '—';
  const ratio = v => fin(v) ? pct(v, 0) : '—';

  /* ---------- 資產曲線 ---------- */
  function curve() {
    const all = Calc.series(data.monthly, daily.points, daily.bench);
    if (!all.length) return panel('資產曲線', '<p class="muted">尚無資料</p>');
    const L = data.liabilities, rf = (data.settings || {}).riskFree || 0;
    const m = Calc.metrics(all, { riskFree: rf }), last = m.last;
    const cut = range ? new Date(Date.parse(last.date) - range * 864e5).toISOString().slice(0, 10) : '';
    const shown = all.filter(p => p.date >= cut), dates = shown.map(p => p.date);
    const firstDaily = (all.find(p => p.kind === 'D') || {}).date;
    const ddMap = Object.fromEntries(m.drawdowns.map(d => [d.date, d.value]));
    const pr = daily.prices || {}, pd = last.priceDates || {};
    const pledgeWarn = fin(last.pledgeRatio) && last.pledgeRatio < L.targetRatio;
    const recent = all.slice(-40).reverse().map((p, i, arr) => {
      const prev = arr[i + 1], chg = prev && fin(p.netEx) && fin(prev.netEx) ? p.netEx - prev.netEx : null;
      return `<tr><td>${esc(p.date)}${p.kind === 'M' ? ' <span class="muted small">月底</span>' : ''}</td><td>${money(p.total)}</td><td>${money(p.netEx)}</td><td class="${sign(chg)}">${signed(chg, money)}</td><td class="${sign(ddMap[p.date])}">${pct(ddMap[p.date])}</td><td>${fin(p.leverage) ? p.leverage.toFixed(2) + 'x' : '—'}</td><td>${ratio(p.pledgeRatio)}</td></tr>`;
    });
    return `${pledgeWarn ? `<div class="warn">質押維持率 ${pct(last.pledgeRatio, 0)} 低於你設定的目標 ${pct(L.targetRatio, 0)}(追繳線 ${pct(L.marginCallRatio, 0)})。</div>` : ''}
      <div class="kpis four">
        ${kpi('淨資產(不含房貸)', wan(last.netEx), `<span class="${sign(m.change)}">${signed(m.change, wan)}</span> vs ${esc(m.prev ? m.prev.date.slice(5) : '—')}`)}
        ${kpi('MTD', signed(m.mtd, pct), `基準 ${esc(m.mtdBase || '—')}`, sign(m.mtd))}
        ${kpi('YTD', signed(m.ytd, pct), `基準 ${esc(m.ytdBase || '—')}`, sign(m.ytd))}
        ${kpi('目前回撤 DD', pct(m.dd), `高點 ${esc(m.peak)}`, m.dd < 0 ? 'down' : '')}
        ${kpi('最大回撤 MDD', pct(m.mdd.value), `${esc(m.mdd.peak.slice(2))} → ${esc(m.mdd.trough.slice(2))}`, 'down')}
        ${kpi('水下時間', days(m.underwater), `最長 ${days(m.longestUnderwater)}`)}
        ${kpi('年化標準差', pct(m.vol), esc(m.basis))}
        ${kpi('Sharpe', fin(m.sharpe) ? m.sharpe.toFixed(2) : '—', `無風險利率 ${pct(rf, 1)}`)}
        ${kpi('總資產', wan(last.total), `淨資產(含房貸) ${wan(last.net)}`)}
        ${kpi('槓桿比', fin(last.leverage) ? last.leverage.toFixed(2) + 'x' : '—', '總資產 ÷ 淨資產(不含房貸)')}
        ${kpi('質押維持率', ratio(last.pledgeRatio), `追繳線 ${pct(L.marginCallRatio, 0)} · 目標 ${pct(L.targetRatio, 0)}`, pledgeWarn ? 'up' : '')}
        ${kpi('資料日期', esc(last.date.slice(5)), last.kind === 'D' ? `台股 ${esc((pd.tw || '—').slice(5))} · 美股 ${esc((pd.us || '—').slice(5))} · 匯率 ${esc((pd.fx || '—').slice(5))}` : '尚無每日快照,顯示月紀錄')}
      </div>
      <div class="actions" style="margin:0 0 10px">${[[90, '3 個月'], [365, '1 年'], [1095, '3 年'], [0, '全部']].map(([n, t]) => btn('range', t, n, range === n ? 'on' : '')).join('')}</div>
      ${panel('資產曲線', tchart(dates, [['淨資產(不含房貸)', 'netEx'], ['淨資產(含房貸)', 'net'], ['總資產', 'total']].map(([name, k], i) => ({ name, color: COLORS[i], values: shown.map(p => p[k]) })), { width: 1040, height: 300, split: firstDaily }))}
      ${(() => {
        const c = Calc.compare(all, cut, { riskFree: rf });
        if (!c) return panel('對照 0050', '<p class="muted">這段期間的 0050 價格資料不足。</p>');
        const row = (label, a, b, f = v => signed(v, pct), diff = true) => `<tr><td>${label}</td><td class="${diff ? sign(a) : ''}">${f(a)}</td><td class="${diff ? sign(b) : ''}">${f(b)}</td><td class="${diff && fin(a) && fin(b) ? sign(a - b) : ''}">${diff && fin(a) && fin(b) ? signed(a - b, pct) : '—'}</td></tr>`;
        return panel(`對照 0050 <span class="muted small">基準日 ${esc(c.base)} = 100 · 截至 ${esc(c.dates[c.dates.length - 1])}</span>`,
          tchart(c.dates, [{ name: '淨資產(不含房貸)', color: COLORS[0], values: c.mineIdx }, { name: '0050', color: COLORS[1], values: c.benchIdx }],
            { width: 1040, height: 260, format: v => fin(v) ? v.toFixed(0) : '—', refs: [{ value: 100, label: '基準 100', color: '#55626f' }], split: firstDaily })
          + table(['', '個人', '0050', '差距'], [
            row('區間報酬', c.period.mine, c.period.bench),
            row('MTD', c.mine.mtd, c.bench.mtd), row('YTD', c.mine.ytd, c.bench.ytd),
            row('目前回撤 DD', c.mine.dd, c.bench.dd, v => pct(v)), row('最大回撤 MDD', c.mine.mdd.value, c.bench.mdd.value, v => pct(v)),
            row('年化標準差', c.mine.vol, c.bench.vol, v => pct(v), false),
            row('Sharpe', c.mine.sharpe, c.bench.sharpe, v => fin(v) ? v.toFixed(2) : '—', false)])
          + `<p class="note">0050 用月底與每日收盤價(已調整分割、不含配息,會略為低估 0050 的總報酬);個人曲線含薪資存入等資金進出。表中指標只用兩者都有資料的時點計算(${esc(c.mine.basis)})。</p>`);
      })()}
      <div class="two">
        ${panel('回撤(淨資產不含房貸)', tchart(dates, [{ name: '回撤', color: '#34d399', values: shown.map(p => ddMap[p.date]) }], { format: v => pct(v), area: true, max: 0, split: firstDaily }))}
        ${panel('槓桿比', tchart(dates, [{ name: '槓桿比', color: COLORS[0], values: shown.map(p => p.leverage) }], { format: v => fin(v) ? v.toFixed(2) + 'x' : '—', split: firstDaily }))}
      </div>
      ${panel('質押維持率', shown.filter(p => fin(p.pledgeRatio)).length < 2 ? `<p class="muted">每日快照累積中,目前 ${ratio(last.pledgeRatio)}(追繳線 ${pct(L.marginCallRatio, 0)}、目標 ${pct(L.targetRatio, 0)})。有兩天以上資料後會畫出走勢。</p>` : tchart(dates.filter((d, i) => fin(shown[i].pledgeRatio)), [{ name: '維持率', color: COLORS[1], values: shown.filter(p => fin(p.pledgeRatio)).map(p => p.pledgeRatio) }],
        { width: 1040, format: v => ratio(v), refs: [{ value: L.marginCallRatio, label: `追繳 ${pct(L.marginCallRatio, 0)}`, color: '#f87171' }, { value: L.targetRatio, label: `目標 ${pct(L.targetRatio, 0)}`, color: '#fbbf24' }] })
        + '<p class="note">只有每日快照才有維持率(月紀錄沒有 00713 當時股價)。</p>')}
      ${panel('近期紀錄', table(['日期', '總資產', '淨資產(不含房貸)', '變化', '回撤', '槓桿', '維持率'], recent)
        + `<p class="note">每個平日收盤後由 GitHub Actions 依 stock-data-collection 的收盤價自動更新${daily.updatedAt ? `,最近一次 ${esc(daily.updatedAt)}` : ''}。月底點來自月紀錄。${last.stale && last.stale.length ? ` 沒有每日報價、沿用部位設定價格的標的:${esc(last.stale.join('、'))}。` : ''}報酬直接以淨資產變化計算,含薪資存入等資金進出。</p>`)}`;
  }

  /* ---------- 部位設定 ---------- */
  function positions() {
    const L = data.liabilities, px = daily.prices || {};
    const price = h => { const b = px[h.market === 'US' ? 'us' : 'tw']; return b && b.px && fin(b.px[h.symbol]) ? b.px[h.symbol] : h.price; };
    const rows = mk => data.holdings.map((h, i) => ({ h, i })).filter(x => x.h.market === mk).map(({ h, i }) =>
      `<tr><td>${esc(h.symbol)} <span class="muted small">${esc(h.name)}</span></td><td>${money(h.qty, h.qty % 1 ? 6 : 0)}</td><td>${money(price(h), 2)}</td><td>${btn('holding', '編輯', i)}</td></tr>`);
    return `<p class="muted">股數、現金、負債改了之後按右上「儲存」。資產曲線在下一次收盤快照時套用;想立刻重算,到 asset-data 的 Actions → daily-snapshot → Run workflow。</p>
      <div class="two">
        ${panel('台股持股', table(['標的', '股數', '最新價', ''], rows('TW')), btn('holding', '＋ 新增', 'new'))}
        ${panel('海外持股(USD)', table(['標的', '股數', '最新價', ''], rows('US')))}
      </div>
      <div class="two">
        ${panel('現金帳戶', table(['帳戶', '金額(TWD)', ''], data.cashAccounts.map((a, i) => `<tr><td>${esc(a.account)}</td><td>${money(a.amount)}</td><td>${btn('cash', '編輯', i)}</td></tr>`)), btn('cash', '＋ 帳戶', 'new'))}
        ${panel('外幣融資部位', table(['幣別', '部位(負=借款)', ''], (data.fxPositions || []).map((p, i) => `<tr><td>${esc(p.currency)}</td><td>${money(p.units)}</td><td>${btn('fxpos', '編輯', i)}</td></tr>`)), btn('fxpos', '＋', 'new'))}
      </div>
      ${panel('負債與參數', table(['項目', '數值'], [['房貸(本利和)', money(L.mortgage)], ['質押本金', money(L.pledge)], ['質押未償利息', money(L.pledgeInterest)], ['信用卡', money(L.creditCard)],
        ['擔保品', `${esc(L.pledgeSymbol)} ${money(L.pledgeQty)} 股`], ['追繳線', pct(L.marginCallRatio, 0)], ['維持率目標', pct(L.targetRatio, 0)], ['Sharpe 無風險利率', pct((data.settings || {}).riskFree || 0, 2)]]
        .map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`)), btn('liab', '修改'))}`;
  }

  /* ---------- 編輯 ---------- */
  function commit() { data.updatedAt = new Date().toLocaleString('sv-SE').replace(' ', 'T'); dirty = true; render(); }
  const need = (ok, msg) => { if (!ok) alert(msg); return ok; };
  const fieldsFrom = (obj, spec) => spec.map(([key, label, type, options]) => ({ key, label, type, options, value: obj[key] ?? '' }));
  async function edit(title, list, index, spec, defaults, check) {
    const isNew = index === 'new';
    const res = await form(title, fieldsFrom(isNew ? defaults : list[index], spec), { remove: !isNew });
    if (!res) return;
    if (res === 'delete') list.splice(Number(index), 1);
    else { if (!check(res)) return; isNew ? list.push(res) : Object.assign(list[index], res); }
    commit();
  }
  const actions = {
    range: a => { range = Number(a); render(); },
    holding: i => edit('持股', data.holdings, i, [['symbol', '代號', 'text'], ['name', '名稱', 'text'], ['market', '市場', 'select', [['TW', '台股'], ['US', '海外']]], ['qty', '股數'], ['price', '備用價格(沒有每日報價時使用)']],
      { market: 'TW', avgCost: 0 }, r => need(r.symbol && fin(r.qty) && fin(r.price), '代號、股數、備用價格都要填') && (r.currency = r.market === 'US' ? 'USD' : 'TWD')),
    cash: i => edit('現金帳戶', data.cashAccounts, i, [['account', '帳戶', 'text'], ['amount', '金額(TWD)']], {}, r => need(r.account && fin(r.amount), '請填帳戶與金額')),
    fxpos: i => { data.fxPositions = data.fxPositions || []; return edit('外幣部位', data.fxPositions, i, [['currency', '幣別', 'select', [['CHF', 'CHF'], ['JPY', 'JPY'], ['USD', 'USD']]], ['units', '部位(負=借款)']], { currency: 'CHF' }, r => need(fin(r.units), '請填部位')); },
    async liab() {
      const L = data.liabilities;
      const res = await form('負債與參數', [...fieldsFrom(L, [['mortgage', '房貸(本利和)'], ['pledge', '質押本金'], ['pledgeInterest', '質押未償利息'], ['creditCard', '信用卡'], ['pledgeSymbol', '擔保品代號', 'text'], ['pledgeQty', '質押股數'],
        ['marginCallRatio', '追繳線 (1.4=140%)'], ['targetRatio', '維持率目標 (1.85=185%)']]), { key: 'riskFree', label: '無風險利率 (0.015=1.5%)', value: (data.settings || {}).riskFree || 0 }]);
      if (!res || !need(res.marginCallRatio > 0 && res.targetRatio > 0, '追繳線與目標要大於 0')) return;
      data.settings = Object.assign({}, data.settings, { riskFree: res.riskFree || 0 }); delete res.riskFree;
      Object.assign(L, res); commit();
    }
  };

  /* ---------- 畫面與事件 ---------- */
  function render() {
    const tabs = [['curve', '資產曲線'], ['positions', '部位設定']];
    $('tabs').innerHTML = tabs.map(([k, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('');
    $('view').innerHTML = (tab === 'curve' ? curve() : positions()) + (local ? '' : `<div class="actions">${btn('reset', '清除此裝置設定')}</div>`);
    $('saveBtn').hidden = local || !dirty; $('lockBtn').hidden = false;
    $('status').textContent = local ? '本機試用(不會上傳)' : dirty ? '有未儲存的修改' : '已同步';
  }
  actions.reset = () => { if (confirm('清除此瀏覽器儲存的加密金鑰?(資料仍在 repo)')) { Store.forget(); dirty = false; location.reload(); } };
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab],[data-act]');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; render(); } else actions[t.dataset.act](t.dataset.arg);
  });
  $('saveBtn').onclick = async () => {
    $('saveBtn').disabled = true; $('status').textContent = '儲存中…';
    const stamp = data.updatedAt;
    try { sha = await Store.save(cfg, data, sha); if (data.updatedAt === stamp) dirty = false; render(); }
    catch (e) { $('status').textContent = '儲存失敗'; alert(e.message); }
    $('saveBtn').disabled = false;
  };
  $('lockBtn').onclick = () => { if (dirty && !confirm('有未儲存的修改,鎖定後會遺失。確定?')) return; dirty = false; location.reload(); };
  addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
  // 閒置 15 分鐘自動鎖定(有未儲存修改時不鎖)
  const poke = () => { clearTimeout(idle); idle = setTimeout(() => { if (data && !dirty) location.reload(); }, 15 * 60 * 1000); };
  ['pointerdown', 'keydown'].forEach(n => addEventListener(n, poke));

  /* ---------- 登入 ---------- */
  function start() { $('gate').hidden = true; $('app').hidden = false; render(); poke(); }
  function gate() {
    const has = Store.hasConfig();
    const input = (id, label, type, extra = '') => `<label>${label}<input id="${id}" type="${type}" ${extra}></label>`;
    $('gate').innerHTML = `<div class="panel"><h2>${has ? '解鎖' : '第一次設定'}</h2><form id="login" class="form">
      ${has ? '' : input('owner', 'GitHub 帳號', 'text', 'value="leveragevolatilitylife" required autocomplete="off"') + input('repo', '私人資料 repo', 'text', 'value="asset-data" required autocomplete="off"')
        + input('token', 'Fine-grained token(只開該 repo 的 Contents 讀寫)', 'password', 'required autocomplete="off"')}
      ${input('pw', has ? '密碼' : '設定解鎖密碼(至少 10 字)', 'password', `required ${has ? '' : 'minlength="10"'}`)}
      <button class="btn primary">${has ? '解鎖' : '連線並記住'}</button></form><p class="error" id="err"></p>
      <div class="actions">${has ? '<button class="btn" id="forget">重新設定</button>' : ''}<label class="btn">用本機檔案試用(data.json＋daily.json)<input type="file" id="file" accept=".json" multiple hidden></label></div></div>`;
    $('login').onsubmit = async e => {
      e.preventDefault(); $('err').textContent = '連線中…';
      try {
        const next = has ? await Store.openConfig($('pw').value) : { owner: $('owner').value.trim(), repo: $('repo').value.trim(), token: $('token').value.trim() };
        ({ data, sha, daily } = await Store.load(next));
        if (!has) await Store.saveConfig(next, $('pw').value);
        cfg = next; $('gate').innerHTML = ''; start();
      } catch (err) { $('err').textContent = err.message; }
    };
    if (has) $('forget').onclick = () => { if (confirm('清除此瀏覽器的設定?')) { Store.forget(); gate(); } };
    $('file').onchange = async e => {
      try {
        for (const f of e.target.files) {
          const d = JSON.parse(await f.text());
          if (Array.isArray(d.holdings)) data = d; else if (Array.isArray(d.points)) daily = d;
        }
        if (!data) throw new Error('請至少選 data.json');
        local = true; $('gate').innerHTML = ''; start();
      } catch (err) { $('err').textContent = err.message; }
    };
  }
  gate();
})();

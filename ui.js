/* 畫面小工具:格式化、安全建立 HTML、SVG 圖表、表單彈窗 */
const UI = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fin = n => typeof n === 'number' && isFinite(n);
  const money = (n, d = 0) => fin(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) : '—';
  const wan = n => fin(n) ? (n / 1e4).toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' 萬' : '—';
  const pct = (n, d = 1) => fin(n) ? (n * 100).toFixed(d) + '%' : '—';
  const sign = n => fin(n) && n !== 0 ? (n > 0 ? 'up' : 'down') : '';
  const signed = (n, f) => fin(n) ? (n > 0 ? '+' : '') + f(n) : '—';
  const COLORS = ['#c9805f', '#5f8fc9', '#c9a688', '#9b7fc9', '#d6b34a', '#6f7d8c'];

  const legend = series => `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;

  // type: 'stack' 堆疊面積 | 'line' 折線 | 'bar' 正負長條
  function chart(labels, series, { type = 'line', format = wan, height = 240, width = 640 } = {}) {
    if (!labels.length) return '<p class="muted">尚無資料</p>';
    const W = width, L = 68, R = 8, T = 8, B = 22, H = height, n = labels.length;
    const tops = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] || 0), 0));
    const all = type === 'stack' ? tops : series.flatMap(s => s.values.filter(fin));
    let max = Math.max(0, ...all), min = Math.min(0, ...all);
    if (type === 'line') { max = Math.max(...all); min = Math.min(...all); }
    const pad = (max - min) * .08 || Math.abs(max) * .1 || 1;
    max += pad; if (min < 0 || type === 'line') min -= pad;
    const x = i => type === 'bar' ? L + (i + .5) * (W - L - R) / n : L + (n === 1 ? .5 : i / (n - 1)) * (W - L - R);
    const y = v => T + (max - v) / (max - min) * (H - T - B);
    let g = '';
    for (let k = 0; k <= 4; k++) {
      const v = min + (max - min) * k / 4;
      g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#171e26"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${esc(format(v).replace(/\.\d 萬/, '萬').replace(' ', ''))}</text>`;
    }
    const step = Math.max(1, Math.ceil(n / 6));
    labels.forEach((l, i) => { if ((n - 1 - i) % step === 0) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === n - 1 ? 'end' : 'middle'}">${esc(l.slice(2))}</text>`; });
    if (type === 'stack') {
      let base = labels.map(() => 0);
      series.forEach(s => {
        const next = base.map((b, i) => b + (s.values[i] || 0));
        const pts = next.map((v, i) => `${x(i)},${y(v)}`).concat(base.map((v, i) => `${x(i)},${y(v)}`).reverse());
        g += `<polygon points="${pts.join(' ')}" fill="${s.color}" fill-opacity=".75"/>`;
        base = next;
      });
    } else if (type === 'bar') {
      const bw = Math.min(24, (W - L - R) / n * .7);
      series[0].values.forEach((v, i) => { if (fin(v)) g += `<rect x="${x(i) - bw / 2}" y="${Math.min(y(v), y(0))}" width="${bw}" height="${Math.abs(y(v) - y(0))}" fill="${v >= 0 ? 'var(--up)' : 'var(--down)'}"/>`; });
    } else {
      series.forEach(s => {
        let d = '', pen = false;
        s.values.forEach((v, i) => { if (fin(v)) { d += `${pen ? 'L' : 'M'}${x(i)},${y(v)}`; pen = true; } else pen = false; });
        g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2"/>`;
        if (n === 1) g += `<circle cx="${x(0)}" cy="${y(s.values[0])}" r="3" fill="${s.color}"/>`;
      });
    }
    const slot = (W - L - R) / Math.max(1, type === 'bar' ? n : n - 1);
    labels.forEach((l, i) => {
      const text = [l, ...series.map(s => `${s.name} ${format(s.values[i])}`)].join('\n');
      g += `<rect x="${x(i) - slot / 2}" y="${T}" width="${slot}" height="${H - T - B}" fill="transparent" data-tip="${esc(text)}"/>`;
    });
    return (series.length > 1 ? legend(series) : '') + `<svg class="chart" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  }

  // fields: [{key,label,type,options,value}] -> 按儲存回傳物件,取消回傳 null
  function form(title, fields, { note = '', remove = false } = {}) {
    const dlg = document.getElementById('dlg');
    const input = f => f.type === 'select'
      ? `<select name="${f.key}">${f.options.map(o => `<option value="${esc(o[0])}" ${o[0] === f.value ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`
      : f.type === 'checkbox' ? `<input type="checkbox" name="${f.key}" ${f.value ? 'checked' : ''}>`
      : `<input name="${f.key}" type="${f.type || 'number'}" ${!f.type ? 'step="any" inputmode="decimal"' : ''} value="${esc(f.value)}" ${f.required ? 'required' : ''}>`;
    dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><div class="form">${fields.map(f =>
      `<label class="${f.type === 'checkbox' ? 'check' : ''}">${f.type === 'checkbox' ? input(f) + esc(f.label) : esc(f.label) + input(f)}</label>`).join('')}</div>
      ${note ? `<p class="note">${esc(note)}</p>` : ''}
      <div class="actions">${remove ? '<button class="btn" value="delete" formnovalidate>刪除</button>' : ''}<button class="btn" value="cancel" formnovalidate>取消</button><button class="btn primary" value="ok">確定</button></div></form>`;
    // 按 Enter 時送出的是第一顆按鈕,改成等同「確定」
    dlg.querySelector('form').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); dlg.querySelector('[value=ok]').click(); } });
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise(resolve => dlg.addEventListener('close', () => {
      if (dlg.returnValue === 'delete') return resolve(confirm('確定刪除這筆紀錄?') ? 'delete' : null);
      if (dlg.returnValue !== 'ok') return resolve(null);
      const out = {};
      fields.forEach(f => {
        const el = dlg.querySelector(`[name="${f.key}"]`);
        out[f.key] = f.type === 'checkbox' ? el.checked : f.type ? el.value.trim() : el.value === '' ? null : Number(el.value);
      });
      resolve(out);
    }, { once: true }));
  }

  document.addEventListener('pointermove', e => {
    const tip = document.getElementById('tip'), text = e.target.dataset && e.target.dataset.tip;
    if (!text) { tip.style.display = 'none'; return; }
    tip.textContent = text; tip.style.display = 'block';
    tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = e.clientY + 14 + 'px';
  });

  return { esc, fin, money, wan, pct, sign, signed, chart, form, COLORS };
})();

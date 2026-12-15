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

  // 時間軸折線/面積圖:x 依日期等比例(月資料與每日資料混合也不變形)
  // series: [{name,color,values:[...]}];opts: refs=[{value,label,color}], split=日期(畫分界線), area=true 填到 0
  function tchart(dates, series, { format = wan, height = 240, width = 640, refs = [], split = null, area = false, min: fixMin, max: fixMax } = {}) {
    if (!dates.length) return '<p class="muted">尚無資料</p>';
    const W = width, L = 68, R = 10, T = 10, B = 22, H = height;
    const t = dates.map(d => Date.parse(d + 'T00:00:00Z')), t0 = t[0], t1 = t[t.length - 1] === t0 ? t0 + 864e5 : t[t.length - 1];
    const vals = series.flatMap(s => s.values.filter(fin)).concat(refs.map(r => r.value));
    if (area) vals.push(0);
    if (!vals.length) return '<p class="muted">尚無資料</p>';
    let max = fin(fixMax) ? fixMax : Math.max(...vals), min = fin(fixMin) ? fixMin : Math.min(...vals);
    const pad = (max - min) * .08 || Math.abs(max) * .05 || 1;
    if (!fin(fixMax)) max += pad; if (!fin(fixMin) && !(area && min === 0)) min -= pad;
    const x = v => L + (v - t0) / (t1 - t0) * (W - L - R), y = v => T + (max - v) / (max - min) * (H - T - B);
    let g = '';
    for (let k = 0; k <= 4; k++) {
      const v = min + (max - min) * k / 4;
      g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#171e26"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${esc(format(v).replace(/\.\d 萬/, '萬').replace(' ', ''))}</text>`;
    }
    const span = (t1 - t0) / 864e5, ticks = 6;
    for (let k = 0; k <= ticks; k++) {
      const v = t0 + (t1 - t0) * k / ticks, d = new Date(v).toISOString();
      g += `<text x="${x(v)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === ticks ? 'end' : 'middle'}">${span > 150 ? d.slice(2, 7) : d.slice(5, 10)}</text>`;
    }
    if (split) { const sx = x(Date.parse(split + 'T00:00:00Z')); if (sx > L && sx < W - R) g += `<line x1="${sx}" x2="${sx}" y1="${T}" y2="${H - B}" stroke="#55626f" stroke-dasharray="3 3"/>${sx > W - R - 60 ? `<text x="${sx - 4}" y="${T + 10}" text-anchor="end">← 月底 | 每日</text>` : `<text x="${sx + 4}" y="${T + 10}" text-anchor="start">每日 →</text>`}`; }
    refs.forEach(r => { if (r.value > min && r.value < max) g += `<line x1="${L}" x2="${W - R}" y1="${y(r.value)}" y2="${y(r.value)}" stroke="${r.color || '#fbbf24'}" stroke-dasharray="5 4"/><text x="${W - R - 4}" y="${y(r.value) - 4}" text-anchor="end" style="fill:${r.color || '#fbbf24'}">${esc(r.label)}</text>`; });
    series.forEach(s => {
      let d = '', pen = false, first = null, lastX = null;
      s.values.forEach((v, i) => { if (fin(v)) { d += `${pen ? 'L' : 'M'}${x(t[i]).toFixed(1)},${y(v).toFixed(1)}`; if (first === null) first = x(t[i]); lastX = x(t[i]); pen = true; } else pen = false; });
      if (area && d) g += `<path d="${d}L${lastX},${y(0)}L${first},${y(0)}Z" fill="${s.color}" fill-opacity=".25"/>`;
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="1.8"/>`;
      s.values.forEach((v, i) => { if (fin(v) && (dates.length < 40 || i === dates.length - 1)) g += `<circle cx="${x(t[i])}" cy="${y(v)}" r="2.4" fill="${s.color}"/>`; });
    });
    dates.forEach((d, i) => {
      const a = i ? (x(t[i - 1]) + x(t[i])) / 2 : L, b = i < dates.length - 1 ? (x(t[i]) + x(t[i + 1])) / 2 : W - R;
      const text = [d, ...series.map(s => `${s.name} ${format(s.values[i])}`)].join('\n');
      g += `<rect x="${a}" y="${T}" width="${Math.max(1, b - a)}" height="${H - T - B}" fill="transparent" data-tip="${esc(text)}"/>`;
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

  return { esc, fin, money, wan, pct, sign, signed, tchart, form, COLORS };
})();

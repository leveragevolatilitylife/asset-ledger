/* 資料存取層:金鑰加密、讀寫私人 repo。畫面程式不直接碰 GitHub。 */
const Store = (() => {
  const KEY = 'asset-ledger-v1';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = buf => { let s = ''; new Uint8Array(buf).forEach(b => s += String.fromCharCode(b)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));

  // 密碼 --PBKDF2--> AES 金鑰;瀏覽器只留加密後的 GitHub token
  async function derive(password, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function saveConfig(cfg, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derive(password, salt), enc.encode(JSON.stringify(cfg)));
    localStorage.setItem(KEY, JSON.stringify({ salt: b64(salt), iv: b64(iv), ct: b64(ct) }));
  }
  async function openConfig(password) {
    const box = JSON.parse(localStorage.getItem(KEY));
    try {
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await derive(password, unb64(box.salt)), unb64(box.ct));
      return JSON.parse(dec.decode(pt));
    } catch { throw new Error('密碼錯誤'); }
  }
  const hasConfig = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };
  const forget = () => localStorage.removeItem(KEY);

  async function api(cfg, path, options = {}) {
    const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}${path}`, {
      ...options, cache: 'no-store',
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: options.accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
    });
    if (res.status === 401) throw new Error('GitHub token 無效或已過期,請重新設定');
    if (res.status === 404) throw new Error('找不到 repo 或 data.json,請確認名稱與 token 權限');
    if (res.status === 409 || res.status === 422) throw new Error('遠端資料已被其他裝置更新,請重新整理後再修改');
    if (!res.ok) throw new Error(`GitHub 回應 ${res.status}`);
    return res;
  }
  // 讀取一個 JSON 檔;檔案不存在且 optional 時回傳 null
  async function getJson(cfg, path, optional = false) {
    let meta;
    try { meta = await (await api(cfg, '/contents/' + path)).json(); }
    catch (e) { if (optional && /找不到/.test(e.message)) return { json: null, sha: null }; throw e; }
    const raw = meta.content ? dec.decode(unb64(meta.content))
      : await (await api(cfg, '/contents/' + path, { accept: 'application/vnd.github.raw+json' })).text();
    return { json: JSON.parse(raw), sha: meta.sha };
  }
  async function load(cfg) {
    // 私人 repo 絕不能是 public,先檢查
    const repo = await (await api(cfg, '')).json();
    if (!repo.private) throw new Error('資料 repo 目前是 Public!請先到 GitHub 改成 Private');
    const [d, y] = await Promise.all([getJson(cfg, 'data.json'), getJson(cfg, 'daily.json', true)]);
    return { data: d.json, sha: d.sha, daily: y.json || { points: [] } };
  }
  async function save(cfg, data, sha) {
    const body = { message: `update positions ${data.updatedAt}`, sha, content: b64(enc.encode(JSON.stringify(data, null, 1))) };
    const res = await (await api(cfg, '/contents/data.json', { method: 'PUT', body: JSON.stringify(body) })).json();
    return res.content.sha;
  }
  return { saveConfig, openConfig, hasConfig, forget, load, save };
})();

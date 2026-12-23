export const $ = (sel, root = document) => root.querySelector(sel);

/** 建立元素。文字一律走 textContent，玩家輸入不會被當成 HTML。 */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked') el[k] = v;
    else if (k === 'style') for (const [n, x] of Object.entries(v)) el.style.setProperty(n, x);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

/** 內容的 key 變了才重畫，並把鍵盤焦點還給同一個 data-fid 的元素。 */
export function patch(el, key, build) {
  const k = JSON.stringify(key);
  if (el._key === k) return;
  el._key = k;
  const fid = el.contains(document.activeElement) ? document.activeElement.dataset.fid : null;
  el.replaceChildren(...[build()].flat().filter(Boolean));
  if (fid) el.querySelector(`[data-fid="${CSS.escape(fid)}"]`)?.focus();
}

const pad = (n) => String(n).padStart(2, '0');
export const avatar = (n, cls = 'avatar') => h('img', { class: cls, src: `assets/avatars/${pad(n)}.svg`, alt: '', width: 64, height: 64, draggable: 'false' });
export const dish = (n) => h('img', { src: `assets/dishes/${pad(n)}.svg`, alt: '', width: 56, height: 56, draggable: 'false' });

export function toast(text) {
  const t = h('div', { class: 'toast' }, text);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 2800);
}

export function ask(text, yes) {
  const d = $('#ask');
  $('#askText').textContent = text;
  $('#askYes').textContent = yes;
  d.showModal();
  return new Promise((done) => {
    const off = new AbortController();
    const end = (v) => { off.abort(); done(v); };
    d.querySelector('form').addEventListener('submit', (e) => end(e.submitter?.value === 'yes'), { signal: off.signal });
    d.addEventListener('cancel', () => end(false), { signal: off.signal });
  });
}

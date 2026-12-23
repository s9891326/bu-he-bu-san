// 各畫面。每個函式回傳 { el, update(view) }。
import { h, patch, avatar, dish, toast, ask } from './dom.js';
import { PACKS, parseCustom } from './questions.js';
import { OPTIONS, LIMITS, AVATARS } from './game.js';
import { cleanCode } from './net.js';
import { REACTIONS } from './session.js';
import { play } from './sound.js';

const DISHES = ['冷盤', '龍蝦', '佛跳牆', '清蒸魚', '紅蟳米糕', '烤雞', '炸芋捲', '滷蹄膀', '鮑魚', '羹湯', '水果', '甜湯'];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- 首頁 ----------
export function home({ profile, code, onCreate, onJoin }) {
  let av = profile.av;
  const name = h('input', { class: 'field', id: 'name', maxlength: LIMITS.name, value: profile.name, placeholder: '大家怎麼叫你', autocomplete: 'nickname', enterkeyhint: 'done' });
  const codeIn = h('input', { class: 'field field-code', id: 'code', value: code, placeholder: '6 碼桌號', maxlength: 12, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', 'aria-label': '桌號' });
  const picks = h('div', { class: 'avatar-grid', role: 'radiogroup', 'aria-label': '選角色' },
    Array.from({ length: AVATARS }, (_, i) => h('label', { class: 'avatar-pick' },
      h('input', { type: 'radio', name: 'av', value: String(i + 1), checked: i + 1 === av, 'aria-label': `角色 ${i + 1}`, onchange: () => { av = i + 1; play('tap'); } }),
      avatar(i + 1))));
  const ready = () => {
    const n = name.value.trim();
    if (n) return { name: n, av };
    toast('先取個名字');
    name.focus();
    return null;
  };
  const join = (e) => {
    e.preventDefault();
    const c = cleanCode(codeIn.value);
    const me = ready();
    if (!me) return;
    if (c.length !== 6) { toast('桌號是 6 個英文或數字'); codeIn.focus(); return; }
    onJoin(me, c);
  };
  const createBtn = h('button', { class: code ? 'btn btn-big' : 'btn btn-main btn-big', type: 'button', onclick: () => { const me = ready(); if (me) onCreate(me); } }, '我來開桌');
  const joinForm = h('form', { class: 'join-form', onsubmit: join }, codeIn, h('button', { class: code ? 'btn btn-main' : 'btn' }, '入座'));
  const el = h('section', { class: 'screen home' },
    h('div', { class: 'home-hero' },
      h('img', { class: 'hero-art', src: 'assets/hero.svg', alt: '一桌人圍著蓋起來的菜互相打量' }),
      h('h1', { class: 'title' }, '不合不散'),
      h('p', { class: 'tagline' }, '全桌答案一致才上菜。菜沒出完，誰都不准離席。')),
    h('div', { class: 'home-panel panel' },
      code ? h('p', { class: 'invite' }, `你被邀請到 ${code} 這一桌`) : null,
      h('label', { class: 'label', for: 'name' }, '名字'), name,
      h('p', { class: 'label' }, '角色'), picks,
      h('div', { class: code ? 'home-actions is-invited' : 'home-actions' }, createBtn, joinForm)));
  return { el, update() {} };
}

// ---------- 連線中 ----------
export function connecting(code) {
  return { el: h('section', { class: 'screen connecting' }, h('img', { class: 'waiting-cloche', src: 'assets/cloche.svg', alt: '' }), h('p', {}, `正在找 ${code} 這一桌…`)), update() {} };
}

// ---------- 等候區 ----------
const LABELS = {
  target: ['要出幾道菜', (v) => `${v} 道`],
  mode: ['怎麼算', (v) => ({ total: '累積就好', streak: '要連續（不合歸零）' })[v]],
  tolerance: ['多合才算合', (v) => ({ all: '全員一致', minus1: '差一人也行（4 人以上）' })[v]],
  timer: ['作答時間', (v) => (v ? `${v} 秒` : '不限')],
};

export function lobby(s) {
  const seats = h('ul', { class: 'lobby-seats' });
  const count = h('h2', {});
  const settings = h('div', { class: 'settings' });
  const packs = h('div', { class: 'packs' });
  const suggested = h('div', { class: 'suggested' });
  const foot = h('div', { class: 'lobby-foot' });
  const link = `${location.origin}${location.pathname}${location.search}#${s.code}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast('邀請連結已複製'); } catch { toast(link); }
  };
  const share = navigator.share ? h('button', { class: 'btn', type: 'button', onclick: () => navigator.share({ title: '不合不散', text: '來一桌！答案不合不准散會。', url: link }).catch(() => {}) }, '分享') : null;

  const line = h('input', { class: 'field', maxlength: 160, placeholder: '例：夜市第一攤吃什麼？', 'aria-label': '投稿題目' });
  const suggestForm = h('form', { class: 'row', onsubmit: (e) => {
    e.preventDefault();
    if (!line.value.trim()) return;
    s.suggest(line.value);
    line.value = '';
    toast('題目送出了');
  } }, line, h('button', { class: 'btn' }, '投稿'));

  const el = h('section', { class: 'screen lobby' },
    h('div', { class: 'lobby-main' },
      h('div', { class: 'panel ticket' },
        h('p', { class: 'label' }, '桌號'),
        h('p', { class: 'code' }, s.code),
        h('div', { class: 'row' }, h('button', { class: 'btn btn-main', type: 'button', onclick: copy }, '複製邀請連結'), share)),
      h('div', { class: 'panel' }, count, seats)),
    h('div', { class: 'lobby-side' },
      h('div', { class: 'panel' }, h('h2', {}, '桌規'), settings),
      h('div', { class: 'panel' }, h('h2', {}, '題庫'), packs, s.host ? customEditor(s) : null,
        h('h3', {}, '投稿一題'), h('p', { class: 'hint' }, '用「|」分隔就是選擇題；{玩家} 會換成在座的人。'), suggestForm, suggested)),
    foot);

  const option = (k, v, st) => h('label', { class: 'chip' },
    h('input', { type: 'radio', name: k, checked: st[k] === v, disabled: !s.host, 'data-fid': `${k}-${v}`, onchange: () => s.do('configure', { [k]: v }) }),
    h('span', {}, LABELS[k][1](v)));

  return {
    el,
    update(v) {
      const on = v.players.filter((p) => p.on).length;
      patch(count, on, () => `已入座 ${on} 人`);
      patch(seats, v.players.map((p) => [p.id, p.name, p.av, p.on]), () => v.players.map((p) => h('li', { class: `lobby-seat${p.on ? '' : ' is-off'}` },
        avatar(p.av), h('span', { class: 'seat-name' }, p.name),
        h('span', { class: 'seat-tag' }, p.id === v.hostId ? '桌長' : !p.on ? '斷線' : p.id === s.me.id ? '你' : ''),
        s.host && p.id !== v.hostId ? h('button', { class: 'btn-x', type: 'button', 'aria-label': `請 ${p.name} 離席`, onclick: async () => { if (await ask(`請 ${p.name} 離席？之後不能再回到這一桌。`, '請離席')) s.do('kick', p.id); } }, '×') : null)));
      patch(settings, v.settings, () => Object.keys(OPTIONS).map((k) => h('fieldset', { class: 'setting' }, h('legend', {}, LABELS[k][0]), h('div', { class: 'chips' }, OPTIONS[k].map((x) => option(k, x, v.settings))))));
      patch(packs, [v.settings.packs, v.settings.useCustom, v.custom, v.pool], () => [
        h('div', { class: 'pack-grid' },
          PACKS.map((p) => packBox(p.id, p.name, `${p.desc}・${p.questions.length} 題`, v.settings.packs.includes(p.id), !s.host, (c) => {
            const now = s.view.settings.packs;
            s.do('configure', { packs: c ? [...now, p.id] : now.filter((x) => x !== p.id) });
          })),
          v.custom ? packBox('custom', '自訂題', `桌長準備的・${v.custom} 題`, v.settings.useCustom, !s.host, (c) => s.do('configure', { useCustom: c })) : null),
        h('p', { class: 'hint' }, `這一桌共 ${v.pool} 題`)]);
      patch(suggested, v.suggestions, () => v.suggestions.length ? h('ul', { class: 'suggest-list' }, v.suggestions.map((q, i) => h('li', {},
        h('span', {}, q.t + (q.o ? `（${q.o.join('／')}）` : '')), h('small', {}, q.by),
        s.host ? h('button', { class: 'btn-x', type: 'button', 'aria-label': '刪掉這題', onclick: () => s.do('removeSuggestion', i) }, '×') : null))) : null);
      const why = on < 2 ? '至少要 2 個人才能開動' : !v.pool ? '至少選一包題庫' : '';
      patch(foot, [why, s.host], () => s.host
        ? [h('button', { class: 'btn btn-main btn-big', type: 'button', 'data-fid': 'start', disabled: !!why, onclick: () => s.do('start') }, '開動！'), why ? h('p', { class: 'hint' }, why) : null]
        : h('p', { class: 'wait-line' }, '等桌長喊開動…'));
    },
  };
}

function packBox(id, name, desc, on, disabled, change) {
  return h('label', { class: 'pack' },
    h('input', { type: 'checkbox', checked: on, disabled, 'data-fid': `pack-${id}`, onchange: (e) => change(e.target.checked) }),
    h('span', { class: 'pack-name' }, name), h('span', { class: 'pack-desc' }, desc));
}

function customEditor(s) {
  const KEY = 'bhbs.custom';
  const area = h('textarea', { class: 'field', rows: 6, 'aria-label': '自訂題，一行一題', placeholder: '一行一題\n說到我們公司，第一個想到？\n員工旅遊去哪？ | 花蓮 | 墾丁 | 日本' });
  area.value = localStorage.getItem(KEY) || '';
  let timer;
  const apply = () => {
    localStorage.setItem(KEY, area.value);
    s.do('setCustom', area.value);
  };
  area.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(apply, 500); });
  area.addEventListener('blur', () => { clearTimeout(timer); apply(); });
  const file = h('input', { type: 'file', accept: '.txt,text/plain', hidden: true, onchange: async () => {
    const f = file.files[0];
    if (!f) return;
    area.value = [area.value.trim(), (await f.text()).trim()].filter(Boolean).join('\n');
    file.value = '';
    apply();
    toast(`現在有 ${parseCustom(area.value).length} 題自訂題`);
  } });
  const save = () => {
    const a = h('a', { href: URL.createObjectURL(new Blob([area.value], { type: 'text/plain' })), download: '不合不散-題目.txt' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (area.value) queueMicrotask(() => s.do('setCustom', area.value));
  return h('details', { class: 'custom' }, h('summary', {}, '編輯自訂題'), area,
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, '匯入文字檔'), h('button', { class: 'btn', type: 'button', onclick: save }, '匯出'), file),
    h('p', { class: 'hint' }, `最多 ${LIMITS.custom} 題，會存在這台裝置。`));
}

// ---------- 上菜進度 ----------
function courses(v) {
  const n = v.settings.target;
  return h('ol', { class: 'courses', 'aria-label': `已上 ${v.score} 道，共 ${n} 道` }, Array.from({ length: n }, (_, i) => {
    const d = n === 12 ? i + 1 : n === 10 ? [1, 2, 3, 4, 5, 6, 8, 10, 11, 12][i] : [1, 3, 5, 6, 12][n === 3 ? i * 2 : i];
    return h('li', { class: i < v.score ? 'course is-served' : 'course', title: DISHES[d - 1] }, dish(d));
  }));
}

// ---------- 作答與揭曉（同一題共用畫面，餐蓋才能從蓋上接到掀開） ----------
export function round(s, first) {
  const key = first.round.key;
  const q = first.round.q;
  const playing = first.round.part.includes(s.me.id);
  let mine = '';
  let revealed = false; // 掀蓋動畫播完
  let started = false;
  let hurry = 99;
  const timers = [];

  const progress = h('div', { class: 'progress' });
  const clock = h('div', { class: 'clock', hidden: true, 'aria-hidden': 'true' });
  const table = h('ul', { class: 'table' });
  const desk = h('div', { class: 'desk' });
  const host = h('div', { class: 'host-bar' });
  const verdict = h('div', { class: 'verdict', 'aria-live': 'polite' });
  const seats = new Map();

  const send = (text) => {
    mine = text;
    s.submit(text);
    play('cover');
    draw();
  };

  let input;
  if (q.o) {
    desk.append(h('div', { class: 'options' }, q.o.map((o) => h('button', { class: 'option', type: 'button', 'data-o': o, onclick: () => send(o) }, o))));
  } else {
    input = h('input', { class: 'field field-answer', maxlength: LIMITS.answer, placeholder: '猜大家會寫什麼', 'aria-label': '你的答案', autocomplete: 'off', enterkeyhint: 'send' });
    desk.append(h('form', { class: 'answer-form', onsubmit: (e) => {
      e.preventDefault();
      const t = input.value.trim();
      if (t) { send(t); input.blur(); } else input.focus();
    } }, input, h('button', { class: 'btn btn-main' }, '蓋上')));
  }
  const status = h('p', { class: 'desk-status' });
  desk.append(status);

  const reacts = h('div', { class: 'reacts', role: 'group', 'aria-label': '喊一聲' }, REACTIONS.map((r, i) => h('button', { class: 'react', type: 'button', onclick: () => s.react(i) }, r)));

  const el = h('section', { class: 'screen round' }, progress,
    h('div', { class: 'question' }, h('p', { class: 'q-meta' }, `第 ${first.round.n} 題${q.by ? `・${q.by} 投稿` : ''}`), h('h1', { class: 'q-text' }, q.t), clock),
    table, verdict, playing ? desk : h('p', { class: 'wait-line desk-out' }, '這題先旁觀，下一題就輪到你。'), host, reacts);

  const seat = (id) => {
    if (seats.has(id)) return seats.get(id);
    const x = { answer: h('div', { class: 'seat-answer' }), name: h('span', { class: 'seat-name' }), face: h('div', { class: 'seat-face' }) };
    x.el = h('li', { class: 'seat', 'data-id': id }, x.answer,
      h('div', { class: 'serving' }, h('img', { class: 'plate', src: 'assets/plate.svg', alt: '' }), h('img', { class: 'cloche', src: 'assets/cloche.svg', alt: '' })),
      h('div', { class: 'seat-who' }, x.face, x.name));
    seats.set(id, x);
    table.append(x.el);
    return x;
  };

  function reveal(v) {
    started = true;
    const list = v.round.result.answers;
    const step = reduced.matches ? 0 : Math.min(750, 5200 / list.length);
    list.forEach((a, i) => timers.push(setTimeout(() => { seats.get(a.id)?.el.classList.add('is-open'); if (step || !i) play('lift'); }, 500 + i * step)));
    timers.push(setTimeout(() => {
      revealed = true;
      el.classList.add('is-revealed');
      play(s.view.round?.result?.match ? 'match' : 'miss');
      draw();
    }, 500 + list.length * step + 500));
  }

  function draw() {
    const v = s.view;
    const r = v.round;
    if (!r || r.key !== key) return;
    const res = r.result;
    el.classList.toggle('is-answering', !res);
    // 動畫播完前不透露分數
    const shown = res && !revealed ? null : v;
    if (shown) patch(progress, [v.score, v.streak, v.settings.target], () => [courses(v), h('p', { class: 'progress-text' }, `${v.score} / ${v.settings.target} 道`, v.streak > 1 ? h('strong', {}, `連續 ${v.streak} 題一致`) : null)]);

    const ids = res ? res.answers.map((a) => a.id) : r.part;
    table.style.setProperty('--n', ids.length);
    table.dataset.n = ids.length;
    for (const [id, x] of seats) if (!ids.includes(id)) { x.el.remove(); seats.delete(id); }
    const sizes = {};
    res?.answers.forEach((a) => { if (a.g >= 0) sizes[a.g] = (sizes[a.g] || 0) + 1; });
    const top = Math.max(0, ...Object.values(sizes));
    for (const id of ids) {
      const p = v.players.find((y) => y.id === id) || { name: '離席者', av: 1, on: false };
      const x = seat(id);
      x.el.classList.toggle('is-done', !!res || r.done.includes(id));
      x.el.classList.toggle('is-off', !p.on);
      x.el.classList.toggle('is-me', id === s.me.id);
      patch(x.face, p.av, () => avatar(p.av));
      patch(x.name, p.name, () => p.name);
      const a = res?.answers.find((y) => y.id === id);
      if (a) {
        patch(x.answer, a.text, () => a.text || '沒作答');
        x.el.classList.toggle('is-blank', !a.text);
        x.el.classList.toggle('is-odd', revealed && !res.match && !(sizes[a.g] === top && top > 1));
      }
    }

    if (!res) {
      const sent = r.done.includes(s.me.id);
      desk.classList.toggle('is-sent', sent);
      desk.querySelectorAll('.option').forEach((b) => { b.classList.toggle('is-picked', b.dataset.o === mine); b.setAttribute('aria-pressed', b.dataset.o === mine); });
      const wait = r.part.filter((id) => !r.done.includes(id) && v.players.find((p) => p.id === id)?.on).length;
      const text = mine && !sent ? '送出中…' : sent ? (wait ? `蓋好了，還在等 ${wait} 個人。掀蓋前都能改。` : '蓋好了，等更多人入座。') : `${r.done.length} / ${r.part.length} 人蓋好了`;
      patch(status, text, () => text);
    } else {
      desk.hidden = true;
      if (!started) reveal(v);
      if (revealed) patch(verdict, [res.match, res.judged], () => [
        h('img', { class: 'stamp', src: `assets/stamp-${res.match ? 'match' : 'miss'}.svg`, alt: '' }),
        h('p', { class: 'verdict-text' }, res.match ? '一致！上菜！' : v.settings.mode === 'streak' ? '不合，菜全部端回去' : '不合，誰都不准走', res.judged ? h('small', {}, '桌長改判') : null)]);
      el.classList.toggle('is-match', revealed && res.match);
      el.classList.toggle('is-miss', revealed && !res.match);
    }

    if (s.host) {
      const few = v.players.filter((p) => p.on).length < 2;
      const last = v.score >= v.settings.target;
      patch(host, [!!res, revealed, res?.match, few, last, r.done.length > 0], () => {
        const quit = h('button', { class: 'btn btn-quiet', type: 'button', onclick: async () => { if (await ask('菜還沒出完，真的要散會？', '散會')) s.do('quit'); } }, '提早散會');
        if (!res) return [
          h('button', { class: 'btn', type: 'button', disabled: few, onclick: () => s.do('skip') }, '換一題'),
          h('button', { class: 'btn', type: 'button', disabled: !r.done.length, onclick: () => s.do('reveal') }, '不等了，掀蓋'), quit];
        if (!revealed) return null;
        return [
          h('button', { class: 'btn btn-main btn-big', type: 'button', disabled: few && !last, onclick: () => s.do('next', key) }, last ? '出完菜了，散會！' : '下一題'),
          h('button', { class: 'btn', type: 'button', onclick: () => s.do('override', key, !res.match) }, res.match ? '改判不合' : '改判一致'), last ? null : quit];
      });
    } else patch(host, revealed, () => (revealed ? h('p', { class: 'wait-line' }, '等桌長繼續…') : null));
  }

  if (first.round.until) {
    clock.hidden = false;
    const tick = () => {
      const r = s.view.round;
      if (r?.key !== key || r.result) { clock.hidden = true; return; }
      const sec = Math.max(0, Math.ceil((r.until - Date.now()) / 1000));
      clock.textContent = sec;
      clock.classList.toggle('is-hurry', sec <= 10);
      if (sec <= 5 && sec > 0 && sec < hurry && !r.done.includes(s.me.id)) play('hurry');
      hurry = sec;
    };
    timers.push(setInterval(tick, 250));
    queueMicrotask(tick);
  }

  play('deal');
  if (input && matchMedia('(pointer: fine)').matches) setTimeout(() => input.focus(), 50);
  return {
    el,
    update: draw,
    react(id, text) {
      const x = seats.get(id);
      if (!x) return;
      const b = h('span', { class: 'shout' }, text);
      x.el.append(b);
      setTimeout(() => b.remove(), 1800);
    },
    destroy() { timers.forEach(clearTimeout); },
  };
}

// ---------- 散會 ----------
export function ending(s, v) {
  const { end, players } = v;
  const total = v.rounds;
  const best = (key) => {
    const list = players.filter((p) => p.played > 0);
    const top = Math.max(0, ...list.map((p) => p[key] / p.played));
    return top ? list.filter((p) => p[key] / p.played === top) : [];
  };
  const award = (title, desc, who) => (who.length && who.length < Math.max(2, players.length) ? h('div', { class: 'award' }, h('div', { class: 'award-faces' }, who.slice(0, 4).map((p) => avatar(p.av))), h('h3', {}, title), h('p', { class: 'award-name' }, who.map((p) => p.name).join('、')), h('p', { class: 'hint' }, desc)) : null);
  const min = Math.floor(end.ms / 60000);
  const sec = Math.round((end.ms % 60000) / 1000);
  const stat = (n, label) => h('div', { class: 'stat' }, h('strong', {}, n), h('span', {}, label));
  const rowOf = (x) => h('li', { class: x.match ? 'log is-match' : 'log' }, h('p', { class: 'log-q' }, x.t, h('span', { class: 'log-tag' }, x.match ? '一致' : '不合')), h('p', { class: 'log-a' }, x.a.map((a) => h('span', {}, h('b', {}, a.n), ` ${a.t || '沒作答'}`))));
  const awards = [award('默契王', '最常跟大家想的一樣', best('same')), award('獨行俠', '最常想得跟別人不一樣', best('alone'))].filter(Boolean);
  const el = h('section', { class: `screen ending${end.forced ? ' is-forced' : ''}` },
    h('h1', { class: 'title' }, end.forced ? '提早散會' : '出完菜，散會！'),
    h('p', { class: 'tagline' }, end.forced ? `上了 ${v.score} 道就走，下次補齊。` : `${v.settings.target} 道菜全部上桌，辛苦大家了。`),
    courses(v),
    h('div', { class: 'stats' }, stat(total, '題'), stat(total ? `${Math.round((end.matches / total) * 100)}%` : '–', '一致率'), stat(v.best, '最長連續一致'), stat(min ? `${min} 分 ${sec} 秒` : `${sec} 秒`, '坐了多久')),
    awards.length ? h('div', { class: 'awards' }, awards) : null,
    s.host ? h('div', { class: 'row end-actions' },
      h('button', { class: 'btn btn-main btn-big', type: 'button', onclick: () => { if (s.game.canStart()) s.do('start'); else toast('至少要 2 個人在線上'); } }, '再來一桌'),
      h('button', { class: 'btn btn-big', type: 'button', onclick: () => s.do('toLobby') }, '回等候區改桌規')) : h('p', { class: 'wait-line' }, '等桌長決定要不要續攤…'),
    total ? h('div', { class: 'panel' }, h('h2', {}, '每題回顧'), total > end.history.length ? h('p', { class: 'hint' }, `只列出最後 ${end.history.length} 題`) : null, h('ol', { class: 'logs' }, end.history.map(rowOf))) : null);
  if (!end.forced) play('finish');
  return { el, update() {} };
}

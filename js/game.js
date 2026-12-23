// 桌長端的權威遊戲邏輯。不碰 DOM、不碰網路，方便測試。
import { groupAnswers, isMatch } from './judge.js';
import { PACKS, parseCustom } from './questions.js';

export const LIMITS = { players: 12, name: 10, answer: 30, question: 80, custom: 300, suggestions: 100 };
export const OPTIONS = {
  target: [3, 5, 10, 12],
  mode: ['total', 'streak'],
  tolerance: ['all', 'minus1'],
  timer: [0, 30, 60, 90],
};
export const OFFLINE_MS = 14000;
export const AVATARS = 12;

const clean = (v, max) => [...String(v ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
// 這些題包要懂梗才好玩，預設不勾選，由桌長自行開啟。
const OPT_IN = ['lng', 'anime', 'lol', 'meme'];
const defaults = () => ({ target: 10, mode: 'total', tolerance: 'all', timer: 0, packs: PACKS.map((p) => p.id).filter((id) => !OPT_IN.includes(id)), useCustom: true });

export class Game {
  constructor({ code, hostId, now = Date.now, random = Math.random, saved = null }) {
    this.now = now;
    this.random = random;
    this.s = saved || {
      code, hostId, rev: 0, phase: 'lobby', settings: defaults(), players: [], custom: [], suggestions: [],
      used: [], round: null, score: 0, streak: 0, best: 0, history: [], startedAt: 0, endedAt: 0, forced: false,
    };
    this.seen = new Map(this.s.players.map((p) => [p.id, this.now()]));
  }

  // ---- 座位 ----
  player(id) { return this.s.players.find((p) => p.id === id); }
  online() { return this.s.players.filter((p) => p.on); }

  /** 回傳 {ok} 或 {error}。error: full | name | kicked */
  join(id, name, avatar) {
    name = clean(name, LIMITS.name);
    if (!name) return { error: 'name' };
    avatar = Number.isInteger(avatar) && avatar >= 1 && avatar <= AVATARS ? avatar : 1;
    if (this.s.kicked?.includes(id)) return { error: 'kicked' };
    let p = this.player(id);
    if (!p) {
      const ghost = this.s.players.find((q) => q.name === name && !q.on && q.id !== this.s.hostId);
      if (ghost) {
        this.renameId(ghost.id, id);
        p = ghost;
      } else {
        if (this.s.players.length >= LIMITS.players) {
          const idle = this.s.players.find((q) => !q.on && q.id !== this.s.hostId && !this.s.round?.part.includes(q.id));
          if (!idle) return { error: 'full' };
          this.s.players = this.s.players.filter((q) => q !== idle);
        }
        p = { id, name, av: avatar, on: true, same: 0, alone: 0, played: 0 };
        this.s.players.push(p);
      }
    }
    p.on = true;
    if (this.s.phase === 'lobby') p.av = avatar;
    const base = name;
    for (let i = 2; this.s.players.some((q) => q !== p && q.name === name); i++) name = [...base].slice(0, LIMITS.name - 1).join('') + i;
    p.name = name;
    this.seen.set(id, this.now());
    return { ok: true };
  }

  renameId(from, to) {
    const r = this.s.round;
    this.s.players.forEach((p) => { if (p.id === from) p.id = to; });
    if (r) {
      r.part = r.part.map((x) => (x === from ? to : x));
      if (from in r.answers) { r.answers[to] = r.answers[from]; delete r.answers[from]; }
      r.result?.answers.forEach((a) => { if (a.id === from) a.id = to; });
    }
    this.seen.delete(from);
  }

  touch(id) {
    const p = this.player(id);
    if (!p) return false;
    this.seen.set(id, this.now());
    if (p.on) return false;
    p.on = true;
    return true;
  }

  leave(id) {
    if (id === this.s.hostId || !this.player(id)) return;
    if (this.s.phase === 'lobby' || this.s.phase === 'end') this.s.players = this.s.players.filter((p) => p.id !== id);
    else this.player(id).on = false;
    this.checkAllIn();
  }

  kick(id) {
    if (id === this.s.hostId || !this.player(id)) return;
    (this.s.kicked ||= []).push(id);
    this.s.players = this.s.players.filter((p) => p.id !== id);
    const r = this.s.round;
    if (r && this.s.phase === 'answer') {
      r.part = r.part.filter((x) => x !== id);
      delete r.answers[id];
      this.checkAllIn();
    }
  }

  /** 定期呼叫；有變化回傳 true。 */
  tick() {
    let changed = false;
    const t = this.now();
    for (const p of this.s.players) {
      if (p.id === this.s.hostId) continue;
      if (p.on && t - (this.seen.get(p.id) ?? 0) > OFFLINE_MS) { p.on = false; changed = true; }
    }
    if (changed) this.checkAllIn();
    const r = this.s.round;
    if (this.s.phase === 'answer' && r.deadline && t >= r.deadline) { this.reveal(); changed = true; }
    return changed;
  }

  // ---- 設定與題目 ----
  configure(patch) {
    if (this.s.phase !== 'lobby' || !patch) return;
    for (const k of Object.keys(OPTIONS)) if (OPTIONS[k].includes(patch[k])) this.s.settings[k] = patch[k];
    if (Array.isArray(patch.packs)) this.s.settings.packs = PACKS.map((p) => p.id).filter((id) => patch.packs.includes(id));
    if (typeof patch.useCustom === 'boolean') this.s.settings.useCustom = patch.useCustom;
  }

  setCustom(text) { this.s.custom = parseCustom(text).slice(0, LIMITS.custom); }

  suggest(id, line) {
    if (!this.player(id) || this.s.suggestions.length >= LIMITS.suggestions) return false;
    const q = parseCustom(clean(line, 200))[0];
    if (!q || this.s.suggestions.some((x) => x.t === q.t)) return false;
    this.s.suggestions.push({ ...q, by: this.player(id).name });
    return true;
  }

  removeSuggestion(i) { if (this.s.phase === 'lobby') this.s.suggestions.splice(i, 1); }

  pool() {
    const { packs, useCustom } = this.s.settings;
    const list = PACKS.filter((p) => packs.includes(p.id)).flatMap((p) => p.questions);
    return [...list, ...(useCustom ? this.s.custom : []), ...this.s.suggestions];
  }

  canStart() { return this.online().length >= 2 && this.pool().length > 0; }

  // ---- 回合 ----
  start() {
    if (!['lobby', 'end'].includes(this.s.phase) || !this.canStart()) return false;
    Object.assign(this.s, { score: 0, streak: 0, best: 0, history: [], startedAt: this.now(), endedAt: 0, forced: false });
    this.s.players = this.s.players.filter((p) => p.on);
    this.s.players.forEach((p) => Object.assign(p, { same: 0, alone: 0, played: 0 }));
    this.deal();
    return true;
  }

  draw() {
    const pool = this.pool();
    let fresh = pool.filter((q) => !this.s.used.includes(q.t));
    if (!fresh.length) {
      const last = this.s.round?.q.src;
      this.s.used = [];
      fresh = pool.length > 1 ? pool.filter((q) => q.t !== last) : pool;
    }
    const q = fresh[Math.floor(this.random() * fresh.length)];
    this.s.used.push(q.t);
    const on = this.online();
    const who = on[Math.floor(this.random() * on.length)];
    return { src: q.t, t: q.t.replaceAll('{玩家}', who.name), o: q.o || null, by: q.by || null };
  }

  deal() {
    const q = this.draw();
    const sec = this.s.settings.timer;
    this.s.round = {
      n: this.s.history.length + 1, key: `${this.now().toString(36)}${Math.floor(this.random() * 1e6).toString(36)}`,
      q, part: this.online().map((p) => p.id), answers: {}, deadline: sec ? this.now() + sec * 1000 : 0, result: null,
    };
    this.s.phase = 'answer';
  }

  skip() { if (this.s.phase === 'answer' && this.online().length >= 2) this.deal(); }

  submit(id, key, text) {
    const r = this.s.round;
    if (this.s.phase !== 'answer' || r.key !== key || !r.part.includes(id)) return false;
    text = clean(text, r.q.o ? LIMITS.question : LIMITS.answer);
    if (r.q.o && !r.q.o.includes(text)) return false;
    if (!text) return false;
    r.answers[id] = text;
    this.checkAllIn();
    return true;
  }

  checkAllIn() {
    const r = this.s.round;
    if (this.s.phase !== 'answer') return;
    const waiting = r.part.filter((id) => !(id in r.answers) && this.player(id)?.on);
    if (!waiting.length && Object.keys(r.answers).length >= 2) this.reveal();
  }

  reveal() {
    const r = this.s.round;
    if (this.s.phase !== 'answer') return;
    // 斷線又沒作答的人不算進這一題
    const ids = r.part.filter((id) => id in r.answers || this.player(id)?.on);
    const answers = ids.map((id) => ({ id, text: r.answers[id] ?? '' }));
    const { groups } = groupAnswers(answers);
    answers.forEach((a, i) => { a.g = groups[i]; });
    r.result = { answers, match: isMatch(answers, this.s.settings.tolerance), judged: false, base: { score: this.s.score, streak: this.s.streak, best: this.s.best } };
    r.deadline = 0;
    this.s.phase = 'reveal';
    this.applyScore();
  }

  applyScore() {
    const { match, base } = this.s.round.result;
    const reset = this.s.settings.mode === 'streak' && !match;
    this.s.score = match ? base.score + 1 : reset ? 0 : base.score;
    this.s.streak = match ? base.streak + 1 : 0;
    this.s.best = Math.max(base.best, this.s.streak);
  }

  override(key, match) {
    const r = this.s.round;
    if (this.s.phase !== 'reveal' || r.key !== key) return;
    r.result.match = !!match;
    r.result.judged = true;
    this.applyScore();
  }

  commit() {
    const { q, result } = this.s.round;
    const { groups, sizes, largest } = groupAnswers(result.answers);
    result.answers.forEach((a, i) => {
      const p = this.player(a.id);
      if (!p) return;
      p.played++;
      const size = groups[i] < 0 ? 0 : sizes[groups[i]];
      if (result.match || (size === largest && size > 1)) p.same++;
      else if (size <= 1) p.alone++;
    });
    this.s.history.push({
      t: q.t, match: result.match,
      a: result.answers.map((a) => ({ n: this.player(a.id)?.name ?? '離席者', t: a.text })),
    });
  }

  next(key) {
    if (this.s.phase !== 'reveal' || this.s.round.key !== key) return;
    const done = this.s.score >= this.s.settings.target;
    if (!done && this.online().length < 2) return;
    this.commit();
    if (done) this.finish(false);
    else this.deal();
  }

  finish(forced) {
    this.s.phase = 'end';
    this.s.forced = forced;
    this.s.endedAt = this.now();
  }

  quit() {
    if (this.s.phase === 'reveal') this.commit();
    if (this.s.phase === 'answer' || this.s.phase === 'reveal') this.finish(true);
  }

  toLobby() {
    if (this.s.phase !== 'end') return;
    this.s.phase = 'lobby';
    this.s.round = null;
    this.s.players = this.s.players.filter((p) => p.on);
  }

  /** 給所有人看的狀態；揭曉前絕不包含答案內容。 */
  view() {
    const s = this.s;
    s.rev = Math.max(s.rev + 1, this.now());
    const r = s.round;
    const inGame = s.phase === 'answer' || s.phase === 'reveal';
    return {
      rev: s.rev, code: s.code, hostId: s.hostId, phase: s.phase, settings: s.settings,
      players: s.players, pool: this.pool().length, custom: s.custom.length,
      suggestions: s.phase === 'lobby' ? s.suggestions : [],
      score: s.score, streak: s.streak, best: s.best, rounds: s.history.length,
      round: inGame ? {
        n: r.n, key: r.key, q: { t: r.q.t, o: r.q.o, by: r.q.by }, part: r.part,
        done: Object.keys(r.answers), left: r.deadline ? Math.max(0, r.deadline - this.now()) : null,
        result: s.phase === 'reveal' ? { answers: r.result.answers, match: r.result.match, judged: r.result.judged } : null,
      } : null,
      end: s.phase === 'end' ? { forced: s.forced, ms: s.endedAt - s.startedAt, history: s.history.slice(-60), matches: s.history.filter((h) => h.match).length } : null,
    };
  }
}

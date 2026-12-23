import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, isMatch } from '../js/judge.js';
import { PACKS, parseCustom } from '../js/questions.js';
import { Game, OFFLINE_MS } from '../js/game.js';

function table(names = ['甲', '乙', '丙'], settings = {}) {
  let t = 1e6;
  const g = new Game({ code: 'ABC234', hostId: 'p0', now: () => t });
  names.forEach((n, i) => g.join('p' + i, n, i + 1));
  g.configure({ packs: ['food'], ...settings });
  g.advance = (ms) => { t += ms; };
  g.all = (...texts) => texts.forEach((x, i) => g.submit('p' + i, g.s.round.key, x));
  return g;
}

test('比對會忽略寫法差異', () => {
  assert.equal(normalize(' 臺灣！'), normalize('台灣'));
  assert.equal(normalize('ＡＢＣ'), normalize('a b c'));
  assert.equal(normalize('三'), '3');
  assert.equal(normalize('？？'), '??');
  assert.notEqual(normalize('珍奶'), normalize('珍珠奶茶'));
});

test('差一人也行只在四人以上生效', () => {
  const a = (...x) => x.map((text, id) => ({ id, text }));
  assert.equal(isMatch(a('貓', '貓', '狗'), 'minus1'), false);
  assert.equal(isMatch(a('貓', '貓', '貓', '狗'), 'minus1'), true);
  assert.equal(isMatch(a('貓', '貓', '貓', '狗'), 'all'), false);
  assert.equal(isMatch(a('', '', ''), 'all'), false);
});

test('題庫格式正確、不重複', () => {
  const all = PACKS.flatMap((p) => { assert.ok(p.questions.length >= 28, p.id + p.questions.length); return p.questions.map((q) => q.t); });
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(parseCustom('# 註解\n\n貓還狗 | 貓｜狗\n你好|只有一個\n你好'), [{ t: '貓還狗', o: ['貓', '狗'] }, { t: '你好' }]);
});

test('揭曉前的狀態不含答案', () => {
  const g = table(); g.start();
  g.submit('p1', g.s.round.key, '秘密答案');
  assert.ok(!JSON.stringify(g.view()).includes('秘密答案'));
  assert.deepEqual(g.view().round.done, ['p1']);
});

test('累積模式打到目標就散會，並產生統計', () => {
  const g = table(undefined, { target: 3 }); g.start();
  g.all('A', 'A', 'B');
  assert.equal(g.s.phase, 'reveal'); assert.equal(g.s.score, 0);
  g.next(g.s.round.key);
  for (let i = 0; i < 3; i++) { assert.equal(g.s.phase, 'answer'); g.all('x', 'X', 'ｘ'); g.next(g.s.round.key); }
  assert.equal(g.s.phase, 'end');
  assert.equal(g.s.history.length, 4);
  assert.equal(g.player('p2').alone, 1); assert.equal(g.player('p0').same, 4);
  g.toLobby(); assert.equal(g.s.phase, 'lobby'); assert.ok(g.start());
  assert.equal(g.s.score, 0);
});

test('連續模式不合歸零，改判可復原', () => {
  const g = table(undefined, { mode: 'streak' }); g.start();
  g.all('x', 'x', 'x'); g.next(g.s.round.key);
  g.all('珍奶', '珍珠奶茶', '珍奶'); assert.equal(g.s.score, 0);
  const k = g.s.round.key;
  g.override(k, true); assert.equal(g.s.score, 2); assert.equal(g.s.best, 2);
  g.override(k, false); assert.equal(g.s.score, 0); assert.equal(g.s.best, 1);
});

test('重送的「下一題」不會跳過題目', () => {
  const g = table(); g.start(); g.all('x', 'x', 'x');
  const k = g.s.round.key; g.next(k); g.next(k);
  assert.equal(g.s.history.length, 1); assert.equal(g.s.phase, 'answer');
});

test('斷線者不擋進度，同名可接回座位', () => {
  const g = table(); g.start();
  g.submit('p0', g.s.round.key, 'x'); g.submit('p1', g.s.round.key, 'x');
  g.advance(OFFLINE_MS + 1); g.touch('p1'); g.tick();
  assert.equal(g.s.phase, 'reveal'); assert.equal(g.s.round.result.answers.length, 2); assert.ok(g.s.round.result.match);
  g.join('new', '丙', 3);
  assert.equal(g.s.players.length, 3); assert.equal(g.player('new').name, '丙');
});

test('限時到自動揭曉，沒作答算不合', () => {
  const g = table(undefined, { timer: 30 }); g.start();
  g.submit('p0', g.s.round.key, 'x'); g.submit('p1', g.s.round.key, 'x');
  g.advance(10000); g.touch('p1'); g.touch('p2'); assert.equal(g.tick(), false);
  g.advance(10000); g.touch('p1'); g.touch('p2'); g.advance(10001); g.tick();
  assert.equal(g.s.phase, 'reveal'); assert.equal(g.s.round.result.match, false);
});

test('中途加入者旁觀，下一題才參加', () => {
  const g = table(); g.start(); g.join('p9', '丁', 4);
  assert.equal(g.submit('p9', g.s.round.key, 'x'), false);
  g.all('x', 'x', 'x'); assert.equal(g.s.phase, 'reveal'); g.next(g.s.round.key);
  assert.ok(g.s.round.part.includes('p9'));
});

test('人數上限、重名、踢人', () => {
  const g = table(Array.from({ length: 12 }, (_, i) => '人' + i));
  assert.equal(g.join('x', '多', 1).error, 'full');
  g.kick('p5'); assert.equal(g.join('p5', '人5', 1).error, 'kicked');
  g.join('y', '人1', 1); assert.equal(g.player('y').name, '人12'.slice(0, 3));
});

test('題目抽完才重複，{玩家} 會替換', () => {
  const g = table(undefined, { packs: [], useCustom: true });
  assert.equal(g.canStart(), false);
  g.setCustom('{玩家}一\n二\n三'); g.start();
  const seen = [g.s.round.q.src]; g.skip(); seen.push(g.s.round.q.src); g.skip(); seen.push(g.s.round.q.src);
  assert.equal(new Set(seen).size, 3); assert.ok(!g.s.round.q.t.includes('{玩家}'));
  g.skip(); assert.notEqual(g.s.round.q.src, seen[2]);
});

test('存檔可還原', () => {
  const g = table(); g.start(); g.submit('p1', g.s.round.key, 'x');
  const h = new Game({ code: 'ABC234', hostId: 'p0', saved: JSON.parse(JSON.stringify(g.s)) });
  h.submit('p0', h.s.round.key, 'x'); h.submit('p2', h.s.round.key, 'x');
  assert.equal(h.s.score, 1);
});

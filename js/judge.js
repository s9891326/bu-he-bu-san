// 答案比對：把寫法不同但明顯相同的答案視為一致。
const VARIANTS = { 臺: '台', 裏: '裡', 麪: '麵', 喫: '吃', 着: '著', 妳: '你', 祂: '他', 她: '他', 牠: '他' };
const DIGITS = { 零: '0', 一: '1', 二: '2', 兩: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9', 十: '10' };

export function normalize(text) {
  const raw = String(text ?? '').normalize('NFKC').toLowerCase().trim();
  let s = raw.replace(/[\s\p{P}]/gu, '');
  if (!s) s = raw.replace(/\s/g, ''); // 整個答案都是標點時保留原樣
  s = [...s].map((c) => VARIANTS[c] || c).join('');
  return Object.hasOwn(DIGITS, s) ? DIGITS[s] : s;
}

/** answers: [{id, text}]；text 為空代表沒作答。回傳每人所屬組別（-1 = 沒作答）與最大組人數。 */
export function groupAnswers(answers) {
  const keys = new Map();
  const sizes = [];
  const groups = answers.map(({ text }) => {
    const key = normalize(text);
    if (!key) return -1;
    if (!keys.has(key)) { keys.set(key, sizes.length); sizes.push(0); }
    const g = keys.get(key);
    sizes[g]++;
    return g;
  });
  return { groups, sizes, largest: Math.max(0, ...sizes) };
}

export function isMatch(answers, tolerance = 'all') {
  const n = answers.length;
  if (n < 2) return false;
  const need = tolerance === 'minus1' && n >= 4 ? n - 1 : n;
  return groupAnswers(answers).largest >= need;
}

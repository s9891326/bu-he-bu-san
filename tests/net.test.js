import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCode, cleanCode } from '../js/net.js';

test('桌號 6 碼、可原樣讀回，易混字母會換成數字', () => {
  for (let i = 0; i < 500; i++) { const c = makeCode(); assert.equal(c.length, 6); assert.equal(cleanCode(c), c); }
  assert.equal(cleanCode('#res s8n'), 'RE558N');
  assert.equal(cleanCode('ｚｂｇ２３４'), '286234');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { split, join, cloudRestore, cloudSync, cloudOn } from '../cloud.js';

// 메모리로 흉내 낸 Firestore
function fakeDb(init = {}) {
  const cols = new Map();
  for (const [c, docs] of Object.entries(init)) cols.set(c, new Map(Object.entries(docs)));
  const col = (c) => {
    if (!cols.has(c)) cols.set(c, new Map());
    const m = cols.get(c);
    return { get: async () => ({ docs: [...m].map(([id, d]) => ({ id, get: (k) => d[k] })) }), doc: (id) => ({ m, id }) };
  };
  let writes = 0;
  return {
    cols,
    get writes() {
      return writes;
    },
    collection: col,
    batch() {
      const ops = [];
      return {
        set: (ref, d) => ops.push(() => ref.m.set(ref.id, d)),
        delete: (ref) => ops.push(() => ref.m.delete(ref.id)),
        commit: async () => {
          writes += ops.length;
          ops.forEach((f) => f());
        },
      };
    },
  };
}

test('파일 ↔ 문서 나누기: 되돌리면 그대로', () => {
  const shop = { accounts: { abc12345: { coins: 3 } }, users: { 'a.b@x.com': { visitor: 'abc12345' } }, reviews: { 'https://x.com/a/b': { at: 1 } }, codes: {}, n: 5 };
  assert.deepEqual(join(split(shop, 2), 2), shop);
  const buddy = { abc12345: { day: '2026-12-05', used: 10, bonus: 0 } };
  assert.deepEqual(join(split(buddy, 1), 1), buddy);
  assert.deepEqual(join(split({ d: 'x' }, 0), 0), { d: 'x' });
  for (const id of split(shop, 2).keys()) assert.ok(!id.includes('/') && id !== '.' && id !== '..', id);
});

test('키가 없으면 파이어베이스를 쓰지 않음', async () => {
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-'));
  assert.equal(await cloudRestore(dir), false);
  assert.equal(cloudOn(), false);
  assert.equal(await cloudSync(), 0);
});

test('되살리기 → 바뀐 항목만 올리기 → 지운 항목 지우기', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-'));
  const db = fakeDb({ store_shop: { 'accounts~abc12345': { v: JSON.stringify({ coins: 7 }) } } });
  assert.equal(await cloudRestore(dir, db), true);
  // 서버가 비워진 디스크에서 다시 켜져도 동전이 살아 있음
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'shop.json'), 'utf8')).accounts.abc12345, { coins: 7 });
  assert.equal(await cloudSync(), 0); // 바뀐 게 없으면 쓰기 없음
  fs.writeFileSync(path.join(dir, 'shop.json'), JSON.stringify({ accounts: { abc12345: { coins: 8 }, zzz99999: { coins: 1 } } }));
  fs.writeFileSync(path.join(dir, 'counts.json'), JSON.stringify({ cheers: { e1: 2 }, feedback: { n: 1 } }));
  assert.equal(await cloudSync(), 4);
  assert.equal(JSON.parse(db.cols.get('store_shop').get('accounts~abc12345').v).coins, 8);
  fs.writeFileSync(path.join(dir, 'shop.json'), JSON.stringify({ accounts: { abc12345: { coins: 8 } } }));
  assert.equal(await cloudSync(), 1);
  assert.equal(db.cols.get('store_shop').has('accounts~zzz99999'), false);
});

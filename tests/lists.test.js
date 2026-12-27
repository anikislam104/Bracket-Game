// Backup (export/import) tests. Run with: node --test tests/   (or: npm test)
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanList, mergeLists, cleanGame, makeBackup, readBackup } = require('../lists.js');
const { withByes, derive } = require('../bracket.js');

const list = (id, name, items, updated = 1000) => ({ id, name, size: items.length, items, updated });
const four = ['A', 'B', 'C', 'D'];

test('cleanList keeps good lists and repairs or rejects bad ones', () => {
  assert.deepEqual(cleanList(list('x', 'Snacks', four)), list('x', 'Snacks', four));
  assert.equal(cleanList(null), null);
  assert.equal(cleanList({ name: 'No items' }), null);
  assert.equal(cleanList(list('x', 'Empty', ['', '', '', ''])), null, 'a list with nothing in it is skipped');

  const fixed = cleanList({ name: '  ', items: ['A', 5, null, 'D', 'E'], size: 'big' });
  assert.equal(fixed.name, 'Untitled list');
  assert.deepEqual(fixed.items, ['A', '', '', 'D', 'E'], 'non-text items become empty slots');
  assert.equal(fixed.size, 5);
  assert.ok(fixed.id, 'a missing id is created');

  assert.equal(cleanList({ items: ['A'], size: 1 }).size, 4, 'size is raised to the minimum');
  assert.equal(cleanList({ items: Array(300).fill('X'), size: 300 }).size, 256, 'size is capped');
  assert.equal(cleanList({ name: 'N'.repeat(500), items: four }).name.length, 80, 'long names are cut');
});

test('mergeLists adds new lists and never loses existing ones', () => {
  const current = [list('a', 'Movies', four, 2000)];
  const r = mergeLists(current, [
    list('b', 'Songs', ['W', 'X', 'Y', 'Z']),           // new: added
    list('a', 'Movies (old)', ['P', 'Q', 'R', 'S'], 1000), // same id, older: skipped
    list('c', 'Movies', four),                          // same name and items, other id: skipped
    { nonsense: true },                                 // invalid
  ]);
  assert.deepEqual([r.added, r.updated, r.skipped, r.invalid], [1, 0, 2, 1]);
  assert.deepEqual(r.lists.map((l) => l.id), ['a', 'b']);
  assert.equal(r.lists[0].name, 'Movies', 'the newer local copy is kept');
  assert.deepEqual(current, [list('a', 'Movies', four, 2000)], 'the input array is not changed');
});

test('mergeLists takes the newer version of a list with the same id', () => {
  const r = mergeLists([list('a', 'Movies', four, 1000)], [list('a', 'Movies', ['E', 'F', 'G', 'H'], 5000)]);
  assert.equal(r.updated, 1);
  assert.deepEqual(r.lists[0].items, ['E', 'F', 'G', 'H']);
});

test('importing the same backup twice adds nothing the second time', () => {
  const backup = [list('a', 'Movies', four), list('b', 'Songs', ['W', 'X', 'Y', 'Z'])];
  const once = mergeLists([], backup);
  const twice = mergeLists(once.lists, backup);
  assert.equal(once.added, 2);
  assert.deepEqual([twice.added, twice.updated, twice.skipped], [0, 0, 2]);
  assert.equal(twice.lists.length, 2);
});

test('cleanGame accepts a real tournament and rejects broken ones', () => {
  const items = withByes(['A', 'B', 'C', 'D', 'E']); // 8 slots with 3 byes
  const g = { title: 'Letters', listId: 'a', items, picks: {}, skips: [], cursor: '1-0' };
  const d = derive(g);
  g.picks[d.firstOpen] = d.map[d.firstOpen].a;

  const clean = cleanGame(JSON.parse(JSON.stringify(g)), derive);
  assert.ok(clean);
  assert.deepEqual(clean.items, items);
  assert.deepEqual(clean.picks, g.picks);
  assert.equal(clean.cursor, null);

  assert.equal(cleanGame(null, derive), null);
  assert.equal(cleanGame({ items: ['A', 'B', 'C'] }, derive), null, '3 slots is not a bracket');
  assert.equal(cleanGame({ items: ['A', 'B', 'C', 7] }, derive), null, 'items must be text or byes');

  const badPicks = cleanGame({ items: four, picks: { '0-0': 3, '0-1': 'x' } }, derive);
  assert.deepEqual(badPicks.picks, {}, 'picks that do not fit the bracket are dropped');
});

test('an export file reads back to the same lists and tournament', () => {
  const lists = [list('a', 'Movies', four)];
  const game = { title: 'Movies', items: four, picks: {} };
  const file = JSON.stringify(makeBackup(lists, game, new Date('2026-12-27T10:00:00Z')));
  const back = readBackup(file);
  assert.deepEqual(back.lists, lists);
  assert.deepEqual(back.game, game);
  assert.equal(JSON.parse(file).exported, '2026-12-27T10:00:00.000Z');
});

test('readBackup accepts a plain array and explains bad files', () => {
  assert.deepEqual(readBackup(JSON.stringify([list('a', 'Movies', four)])).lists.length, 1);
  assert.throws(() => readBackup('not json'), /isn't valid JSON/);
  assert.throws(() => readBackup('{"hello":1}'), /isn't a Bracket Game backup/);
});

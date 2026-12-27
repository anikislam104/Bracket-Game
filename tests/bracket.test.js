// Bracket logic tests. Run with: node --test tests/   (or: npm test)
const test = require('node:test');
const assert = require('node:assert/strict');
const { isPow2, sizeInfo, withByes, derive, realItems } = require('../bracket.js');

const makeItems = (n) => Array.from({ length: n }, (_, i) => `Item ${i + 1}`);
const randomWinner = (m) => (Math.random() < 0.5 ? m.a : m.b);

/** Plays a whole tournament, choosing winners with choose(match). Returns the final state and number of picks made. */
function playOut(g, choose = randomWinner) {
  let d = derive(g);
  let steps = 0;
  while (!d.complete) {
    const m = d.map[d.firstOpen];
    assert.ok(m.ready, `next match ${m.key} should be ready`);
    g.picks[m.key] = choose(m);
    d = derive(g);
    steps++;
    assert.ok(steps <= 1000, 'tournament never finished');
  }
  return { d, steps };
}

test('sizeInfo pads to the next power of 2', () => {
  assert.deepEqual(sizeInfo(16), { size: 16, byes: 0, rounds: 4, matches: 16 });
  assert.deepEqual(sizeInfo(27), { size: 32, byes: 5, rounds: 5, matches: 27 });
  assert.deepEqual(sizeInfo(5), { size: 8, byes: 3, rounds: 3, matches: 5 });
  assert.equal(isPow2(64), true);
  assert.equal(isPow2(100), false);
});

test('a full bracket plays one match per item, third place before the final', () => {
  for (const n of [4, 8, 16, 32, 64, 128, 256]) {
    const g = { items: makeItems(n), picks: {} };
    const { d, steps } = playOut(g);
    assert.equal(steps, n, `${n} items should take ${n} matches`);
    assert.deepEqual(d.play.slice(-2), ['third', d.finalKey]);
    const podium = [d.champion, d.runnerUp, d.third, d.fourth];
    assert.equal(new Set(podium).size, 4, 'four different places');
  }
});

test('the podium is right when the lower-numbered item always wins', () => {
  const g = { items: makeItems(16), picks: {} };
  const { d } = playOut(g, (m) => Math.min(m.a, m.b));
  assert.equal(d.champion, 0);  // Item 1 beats everyone
  assert.equal(d.runnerUp, 8);  // best of the other half
  assert.equal(d.third, 4);     // losing semifinalists: Item 5 and Item 13
  assert.equal(d.fourth, 12);
});

test('changing an early pick resets only the matches that depend on it', () => {
  const g = { items: makeItems(16), picks: {} };
  playOut(g, (m) => Math.min(m.a, m.b));
  assert.equal(Object.keys(g.picks).length, 16);

  g.picks['0-0'] = 1; // Item 2 now beats Item 1 in the first match
  const d = derive(g);
  // Item 1's path is reset: quarterfinal, semifinal, third place and final (4 of 16 picks).
  assert.equal(Object.keys(g.picks).length, 12);
  assert.equal(d.map['1-0'].a, 1);
  assert.equal(d.map['1-0'].winner, null);
  assert.equal(d.map['1-1'].winner, 4, 'a quarterfinal on the same side but not affected keeps its result');
  assert.equal(d.map['0-1'].winner, 2, 'other first-round results are kept');
  assert.equal(d.firstOpen, '1-0');
});

test('byes: every item appears once, never bye vs bye, never a bye on the podium', () => {
  for (const n of [4, 5, 7, 8, 9, 27, 33, 100, 128, 129, 255, 256]) {
    for (let run = 0; run < 40; run++) {
      const items = makeItems(n);
      const g = { items: withByes(items), picks: {} };
      assert.equal(g.items.length, sizeInfo(n).size);
      assert.deepEqual(realItems(g.items), items, 'real items keep their order');

      for (let i = 0; i < g.items.length; i += 2) {
        assert.ok(g.items[i] != null || g.items[i + 1] != null, `bye vs bye in first-round match ${i / 2}`);
      }
      const { d, steps } = playOut(g);
      assert.equal(steps, n, `${n} items should take ${n} matches`);
      for (const x of [d.champion, d.runnerUp, d.third, d.fourth]) {
        assert.ok(g.items[x] != null, 'a bye reached the podium');
      }
    }
  }
});

test('skipping: a skipped match comes back at the end of its round, and later rounds wait', () => {
  for (const n of [4, 7, 16, 27, 64]) {
    for (let run = 0; run < 40; run++) {
      const g = { items: withByes(makeItems(n)), picks: {}, skips: [] };
      let d = derive(g);
      let steps = 0;
      let guard = 0;
      while (!d.complete) {
        assert.ok(guard++ < 5000, 'tournament never finished');
        const key = d.firstOpen;
        const m = d.map[key];
        assert.ok(m.ready, 'next match should be ready');
        for (const k of d.order) {
          const x = d.map[k];
          if (!x.bye && x.winner == null && x.stage > m.stage) {
            assert.equal(x.ready, false, `${k} opened before round ${m.stage + 1} was finished`);
          }
        }
        const openInRound = d.play.filter((k) => d.map[k].stage === m.stage && d.map[k].winner == null);
        if (openInRound.length > 1 && Math.random() < 0.3) {
          g.skips = g.skips.filter((k) => k !== key).concat(key);
          d = derive(g);
          assert.notEqual(d.firstOpen, key, 'skip should move on to another match');
          assert.equal(d.map[d.firstOpen].stage, m.stage, 'skip should stay in the same round');
          assert.equal(d.map[key].skipped, true);
          continue;
        }
        g.picks[key] = randomWinner(m);
        d = derive(g);
        steps++;
      }
      assert.equal(steps, n);
    }
  }
});

test('realItems drops bye slots (used by "Play again" when the saved list is gone)', () => {
  const g = { items: withByes(makeItems(27)) };
  const items = realItems(g.items);
  assert.equal(items.length, 27);
  assert.ok(items.every((x) => typeof x === 'string'));
});

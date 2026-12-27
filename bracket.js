// Bracket logic with no DOM access: sizes, byes and the bracket itself.
// Loaded by index.html (as window.BracketLogic) and by the tests in tests/ (via require).
(function (root) {
  'use strict';

  const isPow2 = (n) => n > 0 && (n & (n - 1)) === 0;
  const nextPow2 = (n) => 2 ** Math.ceil(Math.log2(n));
  const prevPow2 = (n) => 2 ** Math.floor(Math.log2(n));
  /** Bracket facts for n items: slots in the bracket, byes needed, rounds, matches (incl. third place). */
  const sizeInfo = (n) => {
    const size = nextPow2(n);
    return { size, byes: size - n, rounds: Math.log2(size), matches: n };
  };

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /**
   * Pads the items up to the next power of 2 with byes (null slots).
   * Each bye goes into a different, randomly chosen first-round match, so the
   * item it faces advances automatically and no match is bye vs bye.
   */
  function withByes(items) {
    const { size, byes } = sizeInfo(items.length);
    if (!byes) return items.slice();
    const matches = shuffleArray([...Array(size / 2).keys()]).slice(0, byes);
    const byeSlots = new Set(matches.map((m) => 2 * m + (Math.random() < 0.5 ? 0 : 1)));
    const slots = [];
    let k = 0;
    for (let i = 0; i < size; i++) slots.push(byeSlots.has(i) ? null : items[k++]);
    return slots;
  }

  function roundLabel(r, R, N) {
    const size = N >> r;
    if (size === 2) return 'Final';
    if (size === 4) return 'Semifinals';
    if (size === 8) return 'Quarterfinals';
    return `Round of ${size}`;
  }

  /**
   * Builds the full bracket from the item order and the picks made so far.
   * Picks that no longer fit (because an earlier pick changed) are removed from g.picks,
   * so changes cascade forward automatically.
   * Play order: every round up to the semifinals, then the third-place match, then the final.
   */
  function derive(g) {
    const N = g.items.length;
    const R = Math.log2(N);
    const finalKey = `${R - 1}-0`;
    const order = [];
    for (let r = 0; r < R - 1; r++) {
      for (let i = 0; i < N >> (r + 1); i++) order.push(`${r}-${i}`);
    }
    order.push('third', finalKey);

    const map = {};
    const winner = (k) => (map[k] ? map[k].winner : null);
    const loser = (k) => {
      const m = map[k];
      if (!m || m.winner == null) return null;
      return m.winner === m.a ? m.b : m.a;
    };

    for (const k of order) {
      let a, b, r, i, label, bye = false;
      if (k === 'third') {
        a = loser(`${R - 2}-0`);
        b = loser(`${R - 2}-1`);
        r = R - 1; i = 0;
        label = 'Third-place match';
      } else {
        [r, i] = k.split('-').map(Number);
        if (r === 0) {
          a = 2 * i; b = 2 * i + 1;
          bye = g.items[a] == null || g.items[b] == null;
        } else { a = winner(`${r - 1}-${2 * i}`); b = winner(`${r - 1}-${2 * i + 1}`); }
        label = roundLabel(r, R, N);
      }
      if (bye) {
        // The real item advances automatically; nothing to pick.
        delete g.picks[k];
        map[k] = { key: k, r, i, a, b, ready: false, bye: true, winner: g.items[a] == null ? b : a, label };
        continue;
      }
      const ready = a != null && b != null;
      let w = g.picks[k];
      if (!ready || (w !== a && w !== b)) {
        if (w !== undefined) delete g.picks[k];
        w = null;
      }
      map[k] = { key: k, r, i, a, b, ready, bye: false, winner: w, label };
    }

    // Stage = the step of the tournament a match belongs to:
    // each round up to the semifinals, then the third-place match, then the final.
    const stageOf = (k) => (k === 'third' ? R - 1 : k === finalKey ? R : map[k].r);
    for (const k of order) map[k].stage = stageOf(k);

    // Matches the player actually decides, in play order (byes left out).
    // Within a stage, skipped matches move to the end, in the order they were skipped.
    const skips = g.skips || [];
    const play = [];
    for (let s = 0; s <= R; s++) {
      const keys = order.filter((k) => !map[k].bye && map[k].stage === s);
      const normal = keys.filter((k) => !skips.includes(k));
      const skipped = skips.filter((k) => keys.includes(k));
      play.push(...normal, ...skipped);
    }
    for (const k of order) map[k].skipped = skips.includes(k) && map[k].winner == null;

    const done = play.filter((k) => map[k].winner != null).length;
    const firstOpen = play.find((k) => map[k].winner == null) || null;
    // A match not yet decided can only be played once every earlier stage is finished.
    const currentStage = firstOpen ? map[firstOpen].stage : Infinity;
    for (const k of order) {
      const m = map[k];
      if (!m.bye && m.winner == null && m.stage > currentStage) m.ready = false;
    }
    // Position of each real item in the player's list, for the "#n" label.
    const seed = [];
    let n = 0;
    g.items.forEach((x, idx) => { if (x != null) seed[idx] = ++n; });
    return {
      N, R, order, play, map, seed, done, total: play.length, firstOpen, finalKey, currentStage,
      complete: !firstOpen,
      champion: winner(finalKey), runnerUp: loser(finalKey),
      third: winner('third'), fourth: loser('third'),
    };
  }

  /** The real items of a tournament in list order, without the bye slots. */
  const realItems = (slots) => slots.filter((x) => x != null);

  const api = { isPow2, nextPow2, prevPow2, sizeInfo, shuffleArray, withByes, roundLabel, derive, realItems };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BracketLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);

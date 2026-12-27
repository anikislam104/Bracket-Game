// Saved-list backup rules with no DOM access: checking imported data and merging it.
// Loaded by index.html (as window.ListTools) and by the tests in tests/ (via require).
(function (root) {
  'use strict';

  const MIN_ITEMS = 4;
  const MAX_ITEMS = 256;
  const MAX_TEXT = 80;
  const FORMAT = 'bracket-game';
  const VERSION = 1;

  const text = (v) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /** Turns one imported list into a valid saved list, or null if it can't be used. */
  function cleanList(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
    const items = raw.items.slice(0, MAX_ITEMS).map(text);
    let size = Number.isInteger(raw.size) ? raw.size : items.length;
    size = Math.min(MAX_ITEMS, Math.max(MIN_ITEMS, size));
    while (items.length < size) items.push('');
    items.length = size;
    if (!items.some((x) => x.trim())) return null; // nothing in it
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : newId(),
      name: text(raw.name).trim() || 'Untitled list',
      size,
      items,
      updated: Number.isFinite(raw.updated) ? raw.updated : Date.now(),
    };
  }

  const sameContent = (a, b) => a.name === b.name && a.size === b.size && a.items.every((x, i) => x === b.items[i]);

  /**
   * Adds imported lists to the current ones without losing anything:
   * - same id: the more recently updated version wins
   * - a different id with the same name and items: already there, skipped
   * - anything else: added
   */
  function mergeLists(current, incoming) {
    const lists = current.map((l) => ({ ...l, items: l.items.slice() }));
    const result = { lists, added: 0, updated: 0, skipped: 0, invalid: 0 };
    for (const raw of incoming) {
      const list = cleanList(raw);
      if (!list) { result.invalid++; continue; }
      const idx = lists.findIndex((l) => l.id === list.id);
      if (idx >= 0) {
        if (list.updated > lists[idx].updated && !sameContent(list, lists[idx])) {
          lists[idx] = list;
          result.updated++;
        } else result.skipped++;
      } else if (lists.some((l) => sameContent(l, list))) {
        result.skipped++;
      } else {
        lists.push(list);
        result.added++;
      }
    }
    return result;
  }

  /** Checks an imported tournament in progress; returns a clean copy or null. */
  function cleanGame(raw, derive) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
    const n = raw.items.length;
    if (n < MIN_ITEMS || n > MAX_ITEMS || (n & (n - 1)) !== 0) return null;
    if (!raw.items.every((x) => x === null || typeof x === 'string')) return null;
    const picks = {};
    if (raw.picks && typeof raw.picks === 'object') {
      for (const [k, v] of Object.entries(raw.picks)) if (Number.isInteger(v)) picks[k] = v;
    }
    const game = {
      title: text(raw.title).trim() || 'Untitled list',
      listId: typeof raw.listId === 'string' ? raw.listId : null,
      items: raw.items.map((x) => (x === null ? null : text(x))),
      picks,
      skips: Array.isArray(raw.skips) ? raw.skips.filter((k) => typeof k === 'string') : [],
      cursor: null,
    };
    if (derive) {
      try { derive(game); } catch { return null; } // also drops picks that don't fit
    }
    return game;
  }

  /** The contents of an export file. */
  function makeBackup(lists, game, now = new Date()) {
    return { app: FORMAT, version: VERSION, exported: now.toISOString(), lists, game: game || null };
  }

  /** Reads an export file (or a plain array of lists). Throws with a readable message if it isn't one. */
  function readBackup(textContent) {
    let data;
    try { data = JSON.parse(textContent); } catch { throw new Error("This file isn't a Bracket Game backup (it isn't valid JSON)."); }
    if (Array.isArray(data)) return { lists: data, game: null };
    if (!data || typeof data !== 'object' || data.app !== FORMAT || !Array.isArray(data.lists)) {
      throw new Error("This file isn't a Bracket Game backup.");
    }
    return { lists: data.lists, game: data.game || null };
  }

  const api = { cleanList, mergeLists, cleanGame, makeBackup, readBackup };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ListTools = api;
})(typeof window !== 'undefined' ? window : globalThis);

(() => {
  'use strict';

  // ---------- Helpers ----------
  const PRESETS = [8, 16, 32, 64, 128];
  const MIN_ITEMS = 4;
  const MAX_ITEMS = 256;
  const { isPow2, prevPow2, sizeInfo, shuffleArray, withByes, roundLabel, derive, realItems } = window.BracketLogic;
  const { mergeLists, cleanGame, makeBackup, readBackup } = window.ListTools;
  const KEY_LISTS = 'bracketGame.lists';
  const KEY_GAME = 'bracketGame.game';
  const KEY_VOICE_LANG = 'bracketGame.voiceLang';
  // Lists are saved only when asked: with Save, or with "Save this list when I start" ticked (off by default).
  const KEY_SAVE_ON_START = 'bracketGame.saveOnStart';
  const saveOnStart = () => localStorage.getItem(KEY_SAVE_ON_START) === 'on';
  const KEY_MIGRATED = 'bracketGame.migratedFrom5173';
  const LEGACY_ORIGIN = 'http://localhost:5173'; // where older versions of the game ran

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  const ICON_MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const ICON_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const googleUrl = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  /** Small link that searches Google for an item in a new tab. */
  const gLink = (q, cls = '', extra = '') => `<a class="glink ${cls}" href="${esc(googleUrl(q))}" target="_blank" rel="noopener noreferrer" title="Search Google for &quot;${esc(q)}&quot;" aria-label="Search Google for ${esc(q)}" ${extra}>${ICON_SEARCH}</a>`;
  const ICON_SHUFFLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const store = {
    lists() {
      try { return JSON.parse(localStorage.getItem(KEY_LISTS)) || []; } catch { return []; }
    },
    saveLists(lists) { localStorage.setItem(KEY_LISTS, JSON.stringify(lists)); },
    game() {
      try { return JSON.parse(localStorage.getItem(KEY_GAME)); } catch { return null; }
    },
    saveGame(g) {
      if (g) localStorage.setItem(KEY_GAME, JSON.stringify(g));
      else localStorage.removeItem(KEY_GAME);
    },
  };

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  // ---------- State ----------
  const app = $('#app');
  let screen = 'home';      // 'home' | 'editor' | 'play'
  let editor = null;        // { id, name, size, items[], dirty }
  let game = store.game();  // { title, listId, items[], picks{}, cursor }
  let view = 'match';       // 'match' | 'bracket'

  function setScreen(name) {
    stopVoice();
    screen = name;
    app.onclick = null;
    app.classList.toggle('wide', name === 'play' && view === 'bracket');
    window.scrollTo(0, 0);
  }

  // ---------- Built-in topics (topics/*.js) ----------
  const TOPICS = (window.BRACKET_TOPICS || []).map(([name, emoji, category, items]) => ({
    name, emoji, category, items: items.split('|'),
  }));
  const CATEGORIES = [...new Set(TOPICS.map((t) => t.category))];

  // ---------- One-line descriptions for built-in topic items (descriptions/*.js) ----------
  // topic (lower case) -> item (lower case) -> description; plus any item name -> the first description found.
  const DESC_TOPICS = new Map();
  const DESC_BY_NAME = new Map();
  for (const [topic, items] of Object.entries(window.BRACKET_DESCRIPTIONS || {})) {
    const m = new Map();
    for (const [item, d] of Object.entries(items)) {
      const key = item.toLowerCase();
      m.set(key, d);
      if (!DESC_BY_NAME.has(key)) DESC_BY_NAME.set(key, d);
    }
    DESC_TOPICS.set(topic.toLowerCase(), m);
  }
  // Shown on the matchup cards only when turned on (off by default).
  const KEY_DESCRIPTIONS = 'bracketGame.descriptions';
  const descriptionsOn = () => localStorage.getItem(KEY_DESCRIPTIONS) === 'on';
  /** The description for an item, or ''. A list named after a topic looks there first ("Mercury" the element vs. the planet). */
  function descFor(item, listName) {
    const key = String(item || '').trim().toLowerCase();
    if (!key) return '';
    const topic = DESC_TOPICS.get(String(listName || '').trim().toLowerCase());
    return (topic && topic.get(key)) || DESC_BY_NAME.get(key) || '';
  }

  // ---------- Pictures for built-in topics (topics/images.js, made by tools/fetch-images.js) ----------
  const KEY_PICTURES = 'bracketGame.pictures';
  const IMAGES = window.BRACKET_IMAGES || {};
  const imageTopic = (name) => Object.keys(IMAGES).find((t) => t.toLowerCase() === String(name || '').trim().toLowerCase());
  // Any item name -> its picture, so typed items like "Siamese" get one too. The first topic that has it wins.
  const IMAGE_BY_NAME = new Map();
  for (const topic of Object.keys(IMAGES)) {
    for (const [item, v] of Object.entries(IMAGES[topic])) {
      const key = item.toLowerCase();
      if (!IMAGE_BY_NAME.has(key)) IMAGE_BY_NAME.set(key, v);
    }
  }
  const picturesOn = () => localStorage.getItem(KEY_PICTURES) !== 'off';
  /**
   * The picture for an item, or null. A list named after a topic with pictures looks there first,
   * so "Jaguar" in "Animals" is the cat even if another topic also has a "Jaguar".
   */
  function imageFor(item, listName, evenIfOff = false) {
    if (item == null || (!evenIfOff && !picturesOn())) return null;
    const topic = imageTopic(listName);
    // Built-in topics without pictures stay text only, even where an item shares a name with a pictured one.
    const name = String(listName || '').trim().toLowerCase();
    if (!topic && TOPICS.some((t) => t.name.toLowerCase() === name)) return null;
    const v = (topic && IMAGES[topic][item]) || IMAGE_BY_NAME.get(String(item).trim().toLowerCase());
    return v ? { src: `images/${v[0]}`, author: v[1], license: v[2], source: v[3] } : null;
  }
  const creditText = (img) => `Photo: ${img.author} · ${img.license} · from Wikimedia Commons`;
  /** Small link to the picture's source page, which names its author and license. */
  const creditLink = (img, cls) => `<a class="credit ${cls}" href="${esc(img.source)}" target="_blank" rel="noopener noreferrer" title="${esc(creditText(img))}" aria-label="${esc(creditText(img))}">ⓘ</a>`;
  const imgTag = (img, cls) => `<img class="${cls}" src="${esc(img.src)}" alt="" loading="lazy" onerror="this.remove()">`;

  // ---------- Saved lists ----------
  function upsertList(list) {
    const lists = store.lists();
    const idx = lists.findIndex((l) => l.id === list.id);
    if (idx >= 0) lists[idx] = list; else lists.push(list);
    store.saveLists(lists);
  }

  function saveEditor(asNew = false) {
    let name = editor.name.trim() || 'Untitled list';
    const lists = store.lists();
    if (asNew) {
      if (lists.some((l) => l.name === name)) name += ' (copy)';
      editor.id = null;
    }
    editor.name = name;
    if (!editor.id) editor.id = uid();
    upsertList({ id: editor.id, name, size: editor.size, items: editor.items.slice(), updated: Date.now() });
    editor.dirty = false;
    const nameInput = $('#list-name');
    if (nameInput) nameInput.value = name;
    toast(asNew ? `Saved as "${name}"` : `Saved "${name}"`);
  }

  // ---------- Home ----------
  function renderHome() {
    setScreen('home');
    const lists = store.lists().sort((a, b) => b.updated - a.updated);
    const d = game && derive(game);

    app.innerHTML = `
      <div class="hero">
        <h1>Who will be <span>the champion?</span></h1>
        <p>Make a list, then pick your favorite one matchup at a time.</p>
      </div>
      ${game ? `
        <section class="card resume">
          <div>
            <h2>${d.complete ? 'Finished tournament' : 'Tournament in progress'}</h2>
            <p class="muted">${esc(game.title)} · ${d.done} of ${d.total} matches played</p>
          </div>
          <div class="row">
            <button class="btn primary" data-act="resume">${d.complete ? 'View results' : 'Continue'}</button>
            <button class="btn ghost danger" data-act="discard">Discard</button>
          </div>
        </section>` : ''}

      <section class="card">
        <h2>New list</h2>
        <p class="muted" style="margin:0 0 12px">How many items will compete?</p>
        <div class="count-row">
          <input type="number" id="count-input" class="count-input" min="${MIN_ITEMS}" max="${MAX_ITEMS}" value="16" inputmode="numeric">
          <button class="btn primary" id="create">Create list →</button>
        </div>
        <div class="chips">
          <span class="muted">Quick picks:</span>
          ${PRESETS.map((n) => `<button class="chip" data-preset="${n}">${n}</button>`).join('')}
        </div>
        <div id="count-info" class="count-info"></div>
      </section>

      <section class="card">
        <div class="section-head">
          <h2>Saved lists</h2>
          <div class="row">
            <button class="btn small" id="export" ${lists.length || game ? '' : 'disabled'} title="Download your saved lists (and any tournament in progress) as a backup file">⬇ Export lists</button>
            <button class="btn small" id="import" title="Add lists from a backup file">⬆ Import lists</button>
            <input type="file" id="import-file" accept=".json,application/json" hidden>
            ${lists.length ? '<button class="btn small ghost danger" id="delete-all" title="Delete every saved list">🗑 Delete all</button>' : ''}
          </div>
        </div>
        ${lists.length ? `
          <ul class="saved">
            ${lists.map((l) => {
              const filled = l.items.filter((x) => x.trim()).length;
              return `
              <li>
                <div>
                  <strong>${esc(l.name)}</strong>
                  <span class="muted">${filled}/${l.size} items · updated ${new Date(l.updated).toLocaleDateString()}</span>
                </div>
                <div class="row">
                  <button class="btn" data-open="${l.id}">Open</button>
                  <button class="btn ghost danger" data-del="${l.id}">Delete</button>
                </div>
              </li>`;
            }).join('')}
          </ul>` : '<p class="muted">No saved lists yet. Lists you save will appear here so you can reuse or edit them.</p>'}
      </section>`;

    const countInput = $('#count-input');
    const readCount = () => {
      const n = Number(countInput.value);
      return Number.isInteger(n) ? n : NaN;
    };
    const updateCountInfo = () => {
      const n = readCount();
      const info = $('#count-info');
      const create = $('#create');
      $$('.chip').forEach((c) => c.classList.toggle('on', Number(c.dataset.preset) === n));
      if (!(n >= MIN_ITEMS && n <= MAX_ITEMS)) {
        info.className = 'count-info warn';
        info.innerHTML = `Enter a whole number from ${MIN_ITEMS} to ${MAX_ITEMS}.`;
        create.disabled = true;
        create.textContent = 'Create list →';
        return;
      }
      create.disabled = false;
      const s = sizeInfo(n);
      if (s.byes === 0) {
        info.className = 'count-info';
        info.innerHTML = `${s.rounds} rounds · ${s.matches} matches including the third-place match`;
        create.textContent = 'Create list →';
      } else {
        const lo = prevPow2(n);
        info.className = 'count-info warn';
        info.innerHTML = `
          <strong>⚠ ${n} is not a power of 2.</strong> A bracket needs 4, 8, 16, 32, 64, 128… items to split evenly every round.
          If you continue with ${n}, the bracket is built for ${s.size} and
          <strong>${s.byes} random item${s.byes === 1 ? ' gets a bye' : 's get a bye'}</strong> (skips round 1 and goes straight to round 2).
          <div class="row" style="margin-top:10px">
            ${lo >= MIN_ITEMS ? `<button class="btn" data-use="${lo}">Use ${lo} instead</button>` : ''}
            <button class="btn" data-use="${s.size}">Use ${s.size} instead</button>
          </div>`;
        create.textContent = `Continue with ${n} →`;
      }
    };
    const create = () => {
      const n = readCount();
      if (n >= MIN_ITEMS && n <= MAX_ITEMS) openEditor(null, n);
    };
    countInput.addEventListener('input', updateCountInfo);
    countInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
    updateCountInfo();

    const importFile = $('#import-file');
    importFile.addEventListener('change', () => {
      const file = importFile.files[0];
      importFile.value = ''; // so the same file can be picked again
      if (file) importBackup(file);
    });

    app.onclick = (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.id === 'create') create();
      else if (t.id === 'export') exportBackup();
      else if (t.id === 'import') importFile.click();
      else if (t.id === 'delete-all') {
        const n = store.lists().length;
        if (confirm(`Delete all ${n} saved list${n === 1 ? '' : 's'}? This can't be undone.\n\nA tournament in progress is not affected.`)) {
          store.saveLists([]);
          renderHome();
          toast(`Deleted ${n} saved list${n === 1 ? '' : 's'}`);
        }
      }
      else if (t.dataset.preset || t.dataset.use) {
        countInput.value = t.dataset.preset || t.dataset.use;
        updateCountInfo();
        countInput.focus();
      } else if (t.dataset.open) {
        const list = store.lists().find((l) => l.id === t.dataset.open);
        if (list) openEditor(list);
      } else if (t.dataset.del) {
        const list = store.lists().find((l) => l.id === t.dataset.del);
        if (list && confirm(`Delete the list "${list.name}"?`)) {
          store.saveLists(store.lists().filter((l) => l.id !== list.id));
          renderHome();
        }
      } else if (t.dataset.act === 'resume') {
        view = 'match';
        renderPlay();
      } else if (t.dataset.act === 'discard') {
        if (confirm('Discard this tournament? Your saved list is not affected.')) {
          game = null;
          store.saveGame(null);
          renderHome();
        }
      }
    };
  }

  // ---------- Backup: export, import and moving lists from the old address ----------
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function exportBackup() {
    const lists = store.lists();
    const data = makeBackup(lists, game);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `bracket-game-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exported ${plural(lists.length, 'list')}${game ? ' and your tournament' : ''}`);
  }

  /** Merges lists (and possibly a tournament) into this browser. Returns a short summary. */
  function applyBackup(data, askBeforeReplacingGame) {
    const r = mergeLists(store.lists(), data.lists || []);
    store.saveLists(r.lists);
    const parts = [];
    if (r.added) parts.push(`added ${plural(r.added, 'list')}`);
    if (r.updated) parts.push(`updated ${r.updated}`);
    if (r.skipped) parts.push(`${r.skipped} already here`);
    if (r.invalid) parts.push(`${r.invalid} couldn't be read`);

    const g = cleanGame(data.game, derive);
    let gameChanged = false;
    if (g && JSON.stringify(g.items) !== JSON.stringify(game && game.items)) {
      if (!game) gameChanged = true;
      else if (askBeforeReplacingGame) {
        gameChanged = confirm(`The backup also has a tournament in progress ("${g.title}").\nReplace your current tournament ("${game.title}") with it?`);
      }
      if (gameChanged) {
        game = g;
        store.saveGame(game);
        parts.push('restored the tournament');
      }
    }
    return { changed: r.added + r.updated > 0 || gameChanged, summary: parts.join(', ') };
  }

  async function importBackup(file) {
    let data;
    try {
      data = readBackup(await file.text());
    } catch (err) {
      toast(err.message);
      return;
    }
    const { summary } = applyBackup(data, true);
    renderHome();
    toast(summary ? cap(summary) : 'That backup has no lists in it.');
  }

  /**
   * Older versions ran at localhost:5173, and saved lists belong to the address they were saved at.
   * The server still answers on that port with migrate.html, which sends its lists here once.
   */
  function migrateFromOldAddress() {
    if (location.protocol !== 'http:' || location.origin === LEGACY_ORIGIN) return;
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) return;
    const state = localStorage.getItem(KEY_MIGRATED);
    if (state === 'done') return;
    const tries = Number(state) || 0;

    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Moving saved lists';
    frame.src = `${LEGACY_ORIGIN}/migrate.html?to=${encodeURIComponent(location.origin)}`;
    let timer;
    const finish = (answered) => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      frame.remove();
      // Stop trying after an answer, or after a few visits with no old server to ask.
      localStorage.setItem(KEY_MIGRATED, answered || tries >= 2 ? 'done' : String(tries + 1));
    };
    const onMessage = (e) => {
      if (e.origin !== LEGACY_ORIGIN || e.source !== frame.contentWindow) return;
      const data = e.data;
      if (!data || data.type !== 'bracket-game-migrate') return;
      finish(true);
      const { changed, summary } = applyBackup({
        lists: Array.isArray(data.lists) ? data.lists : [],
        game: data.game,
      }, false);
      if (!changed) return;
      if (screen === 'home') renderHome();
      toast(`Brought over from the old address: ${summary}`);
    };
    window.addEventListener('message', onMessage);
    timer = setTimeout(() => finish(false), 6000);
    document.body.appendChild(frame);
  }

  // ---------- Editor ----------
  function openEditor(list, size) {
    if (list) {
      const items = list.items.slice(0, list.size);
      while (items.length < list.size) items.push('');
      editor = { id: list.id, name: list.name, size: list.size, items, dirty: false };
    } else {
      editor = { id: null, name: '', size, items: Array(size).fill(''), dirty: false };
    }
    renderEditor();
  }

  function filledCount() { return editor.items.filter((x) => x.trim()).length; }

  function renderEditor() {
    setScreen('editor');
    const voiceOk = !!SR;

    app.innerHTML = `
      <section class="card">
        <div class="editor-head">
          <input id="list-name" class="title-input" placeholder="List name, e.g. Best pizza toppings" value="${esc(editor.name)}" maxlength="80">
          <label class="count-field">Items
            <input type="number" id="size-input" class="count-input small" min="${MIN_ITEMS}" max="${MAX_ITEMS}" value="${editor.size}" inputmode="numeric">
          </label>
        </div>
        ${(() => {
          const s = sizeInfo(editor.size);
          return s.byes
            ? `<p class="count-info warn" style="margin:0 0 12px">⚠ ${editor.size} is not a power of 2. The bracket is built for ${s.size}, and <strong>${s.byes} random item${s.byes === 1 ? ' gets a bye' : 's get a bye'}</strong> into round 2 when you start.</p>`
            : '';
        })()}

        <div class="toolbar">
          <button class="btn" id="dictate" ${voiceOk ? '' : 'disabled title="Voice input needs Chrome, Edge or Safari"'}>${ICON_MIC}<span>Dictate list</span></button>
          ${voiceOk ? `<select id="voice-lang" class="lang-select" title="Language you speak your items in" aria-label="Voice input language">
            <option value="">Auto (${esc(navigator.language || 'en-US')})</option>
            ${VOICE_LANGS.map(([code, label]) => `<option value="${code}" ${code === getVoiceLang() ? 'selected' : ''}>${esc(label)}</option>`).join('')}
          </select>` : ''}
          <button class="btn primary" id="autofill">✨ Auto-fill from a topic</button>
          <button class="btn" id="shuffle">${ICON_SHUFFLE}Shuffle</button>
          <button class="btn ghost" id="clear">Clear all</button>
          <span class="spacer"></span>
          <span id="count" class="muted"></span>
        </div>
        <p id="voice-status" class="voice-status" hidden></p>
        ${voiceOk ? '' : '<p class="voice-status">Voice input is not supported in this browser. Use Chrome, Edge or Safari to speak your items.</p>'}
        ${voiceOk && location.protocol === 'file:' ? '<p class="voice-status">Tip: the browser asks for the microphone every time when the game is opened as a file. Start it with <strong>Start Bracket Game.bat</strong> instead and choose "Allow on every visit" once.</p>' : ''}

        <ol class="items" id="items">
          ${editor.items.map((v, i) => `
            <li>
              <span class="num">${i + 1}</span>
              <input data-i="${i}" value="${esc(v)}" placeholder="Item ${i + 1}" maxlength="80" autocomplete="off">
              ${gLink(v.trim() || 'x', 'row-g', `data-g="${i}" ${v.trim() ? '' : 'hidden'}`)}
              ${voiceOk ? `<button class="mic" data-mic="${i}" title="Speak item ${i + 1}" aria-label="Speak item ${i + 1}">${ICON_MIC}</button>` : ''}
            </li>`).join('')}
        </ol>

        <div class="footer-row">
          <button class="btn ghost" id="back">← Home</button>
          <span class="spacer"></span>
          <button class="btn" id="save">Save</button>
          ${editor.id ? '<button class="btn" id="save-new">Save as new</button>' : ''}
          <label class="save-on-start" title="When ticked, starting a tournament also saves this list. The app remembers your choice.">
            <input type="checkbox" id="save-on-start" ${saveOnStart() ? 'checked' : ''}> Save this list when I start
          </label>
          <button class="btn primary" id="start">Start bracket →</button>
        </div>
        <p class="muted" style="font-size:.85rem;margin:10px 0 0">
          Tips: press Enter to jump to the next item · paste a multi-line list into any box to fill several at once ·
          when dictating, pause between items, say "undo" to remove the last one, or "stop" to finish.
        </p>
      </section>`;

    updateCount();
    app.onclick = null;

    $('#list-name').addEventListener('input', (e) => { editor.name = e.target.value; editor.dirty = true; });

    const itemsEl = $('#items');
    itemsEl.addEventListener('input', (e) => {
      const i = e.target.dataset.i;
      if (i === undefined) return;
      editor.items[i] = e.target.value;
      editor.dirty = true;
      refreshGLink(i);
      updateCount();
    });
    itemsEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.target.dataset.i === undefined) return;
      e.preventDefault();
      const next = $(`#items input[data-i="${Number(e.target.dataset.i) + 1}"]`);
      if (next) next.focus(); else $('#start').focus();
    });
    itemsEl.addEventListener('paste', (e) => {
      const i = e.target.dataset.i;
      if (i === undefined) return;
      const lines = (e.clipboardData.getData('text') || '').split(/\r?\n|\t/).map((s) => s.trim()).filter(Boolean);
      if (lines.length < 2) return;
      e.preventDefault();
      let j = Number(i), n = 0;
      for (const line of lines) {
        if (j >= editor.size) break;
        editor.items[j++] = line;
        n++;
      }
      editor.dirty = true;
      syncInputs();
      toast(`Pasted ${n} item${n === 1 ? '' : 's'}${lines.length > n ? ` (${lines.length - n} didn't fit)` : ''}`);
    });
    itemsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mic]');
      if (!b) return;
      const i = Number(b.dataset.mic);
      if (voiceMode === 'single' && voiceIndex === i) stopVoice();
      else startSingle(i);
    });

    const sizeInput = $('#size-input');
    const applySize = () => {
      const n = Number(sizeInput.value);
      if (!Number.isInteger(n) || n < MIN_ITEMS || n > MAX_ITEMS) {
        toast(`Choose a whole number from ${MIN_ITEMS} to ${MAX_ITEMS}`);
        sizeInput.value = editor.size;
        return;
      }
      if (n !== editor.size && !isPow2(n)) {
        const s = sizeInfo(n);
        if (!confirm(`${n} is not a power of 2.\n\nIf you continue, the bracket is built for ${s.size} and ${s.byes} random item${s.byes === 1 ? ' gets a bye' : 's get a bye'} (skips round 1).\n\nContinue with ${n}?`)) {
          sizeInput.value = editor.size;
          return;
        }
      }
      resize(n);
    };
    sizeInput.addEventListener('change', applySize);
    sizeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applySize(); } });

    const langSelect = $('#voice-lang');
    if (langSelect) {
      langSelect.addEventListener('change', () => {
        const restart = voiceMode === 'list';
        stopVoice();
        localStorage.setItem(KEY_VOICE_LANG, langSelect.value);
        const label = langSelect.options[langSelect.selectedIndex].text;
        if (restart) startList();
        toast(`Voice input: ${label}`);
      });
    }

    $('#dictate').addEventListener('click', () => {
      if (voiceMode === 'list') stopVoice(); else startList();
    });

    $('#autofill').addEventListener('click', openAutofill);

    $('#shuffle').addEventListener('click', () => {
      const filled = editor.items.filter((x) => x.trim());
      if (filled.length < 2) { toast('Add some items first'); return; }
      const empties = editor.items.length - filled.length;
      editor.items = shuffleArray(filled).concat(Array(empties).fill(''));
      editor.dirty = true;
      syncInputs();
      itemsEl.classList.remove('shuffling');
      void itemsEl.offsetWidth;
      itemsEl.classList.add('shuffling');
      toast('Order shuffled');
    });

    $('#clear').addEventListener('click', () => {
      if (!filledCount() || !confirm('Clear all items?')) return;
      editor.items = Array(editor.size).fill('');
      editor.dirty = true;
      syncInputs();
    });

    $('#back').addEventListener('click', () => {
      if (editor.dirty && filledCount() && !confirm('Leave without saving your changes?')) return;
      renderHome();
    });
    $('#save').addEventListener('click', () => saveEditor(false));
    const saveNew = $('#save-new');
    if (saveNew) saveNew.addEventListener('click', () => saveEditor(true));
    $('#start').addEventListener('click', startGame);
    $('#save-on-start').addEventListener('change', (e) => localStorage.setItem(KEY_SAVE_ON_START, e.target.checked ? 'on' : 'off'));

    const firstEmpty = editor.items.findIndex((x) => !x.trim());
    if (!editor.name) $('#list-name').focus();
    else if (firstEmpty >= 0) $(`#items input[data-i="${firstEmpty}"]`).focus();
  }

  function updateCount() {
    const el = $('#count');
    if (el) el.textContent = `${filledCount()} / ${editor.size} filled`;
  }

  /** Keeps an editor row's Google link in step with its text; hidden while the row is empty. */
  function refreshGLink(i) {
    const a = $(`#items a[data-g="${i}"]`);
    if (!a) return;
    const q = (editor.items[i] || '').trim();
    a.hidden = !q;
    if (q) {
      a.href = googleUrl(q);
      a.title = `Search Google for "${q}"`;
      a.setAttribute('aria-label', `Search Google for ${q}`);
    }
  }

  function syncInputs() {
    $$('#items input').forEach((inp) => { inp.value = editor.items[inp.dataset.i]; refreshGLink(inp.dataset.i); });
    updateCount();
  }

  function resize(n) {
    if (n === editor.size) return;
    const lost = editor.items.slice(n).filter((x) => x.trim()).length;
    if (lost && !confirm(`Switching to ${n} will remove ${lost} item${lost === 1 ? '' : 's'} at the end of the list. Continue?`)) {
      const inp = $('#size-input');
      if (inp) inp.value = editor.size;
      return;
    }
    editor.items = editor.items.slice(0, n);
    while (editor.items.length < n) editor.items.push('');
    editor.size = n;
    editor.dirty = true;
    renderEditor();
  }

  /** Topic picker: fills the list with random items from one of the built-in topics. */
  function openAutofill() {
    stopVoice();
    if (!TOPICS.length) { toast('No topics found. Check that the topics folder is next to index.html.'); return; }
    let selected = null;
    let category = 'All';
    let query = '';
    const emptyCount = () => editor.items.filter((x) => !x.trim()).length;
    let mode = emptyCount() === editor.size || emptyCount() === 0 ? 'replace' : 'empty';
    const radioName = `af-mode-${uid()}`;

    const overlay = document.createElement('div');
    overlay.className = 'stage-overlay';
    overlay.innerHTML = `
      <div class="af-card" role="dialog" aria-modal="true" aria-label="Auto-fill from a topic">
        <div class="af-head">
          <div>
            <h2>Auto-fill from a topic</h2>
            <p class="muted">${TOPICS.length} topics with 64 items each. Items are picked at random.</p>
          </div>
          <button class="btn ghost" data-af="close" aria-label="Close">✕</button>
        </div>
        <div class="af-tools">
          <input type="search" class="af-search" placeholder="Search topics… e.g. animals, movies, songs, places" autocomplete="off">
          <button class="btn" data-af="random">🎲 Random topic</button>
        </div>
        <div class="chips af-cats">
          ${['All', ...CATEGORIES].map((c) => `<button class="chip ${c === 'All' ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
        <div class="af-grid"></div>
        <div class="af-foot">
          <div class="af-modes"></div>
          <p class="af-info muted"></p>
          <div class="row">
            <span class="spacer"></span>
            <button class="btn" data-af="close">Cancel</button>
            <button class="btn primary" data-af="fill" disabled>Fill items</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('show'));

    const grid = $('.af-grid', overlay);
    const search = $('.af-search', overlay);

    const visible = () => {
      const q = query.trim().toLowerCase();
      return TOPICS.filter((t) => (category === 'All' || t.category === category)
        && (!q || t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)));
    };

    const renderGrid = () => {
      const list = visible();
      grid.innerHTML = list.length
        ? list.map((t) => `
            <button class="af-topic ${t === selected ? 'on' : ''}" data-topic="${TOPICS.indexOf(t)}">
              <span class="af-emoji">${t.emoji}</span>
              <span class="af-name">${esc(t.name)}</span>
              <span class="af-cat">${esc(t.category)}${IMAGES[t.name] ? ' · 🖼 pictures' : ''}</span>
            </button>`).join('')
        : '<p class="muted af-none">No topics match your search.</p>';
    };

    const renderFoot = () => {
      const empty = emptyCount();
      const hasItems = empty < editor.size;
      $('.af-modes', overlay).innerHTML = hasItems ? `
        <label><input type="radio" name="${radioName}" value="empty" ${mode === 'empty' ? 'checked' : ''} ${empty ? '' : 'disabled'}> Fill the ${empty} empty slot${empty === 1 ? '' : 's'} only</label>
        <label><input type="radio" name="${radioName}" value="replace" ${mode === 'replace' ? 'checked' : ''}> Replace all ${editor.size} items</label>` : '';
      if (!hasItems) mode = 'replace';
      if (mode === 'empty' && !empty) mode = 'replace';

      const info = $('.af-info', overlay);
      const fill = $('[data-af="fill"]', overlay);
      if (!selected) {
        info.textContent = 'Choose a topic.';
        fill.disabled = true;
        fill.textContent = 'Fill items';
        return;
      }
      const need = mode === 'empty' ? empty : editor.size;
      const available = poolFor(selected).length;
      const count = Math.min(need, available);
      fill.disabled = count === 0;
      fill.textContent = `Fill ${count} item${count === 1 ? '' : 's'}`;
      info.innerHTML = `${selected.emoji} <strong>${esc(selected.name)}</strong>: ${count} random item${count === 1 ? '' : 's'} will be added.`
        + (need > available ? ` <span class="af-warn">This topic only has ${available} ${mode === 'empty' ? 'unused ' : ''}items, so ${need - available} slot${need - available === 1 ? '' : 's'} will stay empty. Fill them with another topic or type them in.</span>` : '');
    };

    const poolFor = (topic) => {
      if (mode !== 'empty') return topic.items;
      const have = new Set(editor.items.map((x) => x.trim().toLowerCase()).filter(Boolean));
      return topic.items.filter((x) => !have.has(x.toLowerCase()));
    };

    const close = () => {
      document.removeEventListener('keydown', onKey, true);
      overlay.classList.remove('show');
      overlay.style.pointerEvents = 'none';
      setTimeout(() => overlay.remove(), 200);
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey, true);

    const fill = () => {
      if (!selected) return;
      const picks = shuffleArray(poolFor(selected));
      let k = 0;
      if (mode === 'replace') {
        editor.items = editor.items.map(() => (k < picks.length ? picks[k++] : ''));
      } else {
        editor.items = editor.items.map((x) => (x.trim() || k >= picks.length ? x : picks[k++]));
      }
      editor.dirty = true;
      // Name the list after the topic when it has no name yet, or when replacing a list
      // that still carries another topic's name (e.g. Dog breeds -> Cat breeds).
      const current = editor.name.trim().toLowerCase();
      const namedAfterTopic = TOPICS.some((t) => t.name.toLowerCase() === current);
      if (!current || (mode === 'replace' && namedAfterTopic)) {
        editor.name = selected.name;
        $('#list-name').value = selected.name;
      }
      syncInputs();
      close();
      toast(`Filled ${k} item${k === 1 ? '' : 's'} from ${selected.name}`);
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) { close(); return; }
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.af === 'close') close();
      else if (t.dataset.af === 'fill') fill();
      else if (t.dataset.af === 'random') {
        const list = visible().length ? visible() : TOPICS;
        selected = list[Math.floor(Math.random() * list.length)];
        renderGrid();
        renderFoot();
        const el = $('.af-topic.on', grid);
        if (el) el.scrollIntoView({ block: 'nearest' });
      } else if (t.dataset.cat) {
        category = t.dataset.cat;
        $$('.af-cats .chip', overlay).forEach((c) => c.classList.toggle('on', c === t));
        renderGrid();
      } else if (t.dataset.topic) {
        selected = TOPICS[Number(t.dataset.topic)];
        renderGrid();
        renderFoot();
      }
    });
    overlay.addEventListener('dblclick', (e) => { if (e.target.closest('.af-topic')) fill(); });
    overlay.addEventListener('change', (e) => {
      if (e.target.name === radioName) { mode = e.target.value; renderFoot(); }
    });
    search.addEventListener('input', () => { query = search.value; renderGrid(); });

    renderGrid();
    renderFoot();
    search.focus();
  }

  function startGame() {
    const items = editor.items.map((x) => x.trim());
    const missing = items.filter((x) => !x).length;
    if (missing) {
      toast(`Fill in ${missing} more item${missing === 1 ? '' : 's'} first`);
      const i = items.findIndex((x) => !x);
      $(`#items input[data-i="${i}"]`).focus();
      return;
    }
    const seen = new Set(), dups = new Set();
    items.forEach((x) => { const k = x.toLowerCase(); if (seen.has(k)) dups.add(x); seen.add(k); });
    if (dups.size && !confirm(`These items appear more than once: ${[...dups].join(', ')}.\nStart anyway?`)) return;

    if (game && !derive(game).complete && !confirm(`You have an unfinished tournament ("${game.title}"). Replace it with this one?`)) return;

    editor.items = items;
    if (saveOnStart()) saveEditor(false);
    game = { title: editor.name.trim() || 'Untitled list', listId: editor.id, items: withByes(items), picks: {}, cursor: null };
    store.saveGame(game);
    view = 'match';
    renderPlay();
  }

  // ---------- Voice input (Web Speech API) ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // Languages offered in the editor; "Auto" uses the browser's language.
  const VOICE_LANGS = [
    ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['en-IN', 'English (India)'], ['en-AU', 'English (Australia)'],
    ['bn-BD', 'বাংলা (বাংলাদেশ)'], ['bn-IN', 'বাংলা (ভারত)'], ['hi-IN', 'हिन्दी'], ['ur-PK', 'اردو'], ['ar-SA', 'العربية'],
    ['es-ES', 'Español (España)'], ['es-MX', 'Español (México)'], ['fr-FR', 'Français'], ['de-DE', 'Deutsch'],
    ['it-IT', 'Italiano'], ['pt-BR', 'Português (Brasil)'], ['ru-RU', 'Русский'], ['tr-TR', 'Türkçe'],
    ['id-ID', 'Bahasa Indonesia'], ['ja-JP', '日本語'], ['ko-KR', '한국어'], ['zh-CN', '中文 (普通话)'],
  ];
  const getVoiceLang = () => {
    const v = localStorage.getItem(KEY_VOICE_LANG) || '';
    return VOICE_LANGS.some(([code]) => code === v) ? v : '';
  };
  let rec = null;
  let voiceMode = null;   // 'single' | 'list' | null
  let voiceIndex = -1;
  let dictatedStack = [];

  function newRecognizer(continuous) {
    const r = new SR();
    r.lang = getVoiceLang() || navigator.language || 'en-US';
    r.interimResults = true;
    r.continuous = continuous;
    r.maxAlternatives = 1;
    return r;
  }

  function voiceStatus(msg, isError = false) {
    const el = $('#voice-status');
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || '';
    el.classList.toggle('error', isError);
  }

  function voiceErrorText(code) {
    switch (code) {
      case 'not-allowed':
      case 'service-not-allowed':
        return 'Microphone access is blocked. Allow the microphone for this page in your browser settings and try again.';
      case 'audio-capture': return 'No microphone was found.';
      case 'network': return 'The speech service could not be reached. Voice input needs an internet connection.';
      default: return `Voice input error: ${code}`;
    }
  }

  function updateVoiceUI() {
    const d = $('#dictate');
    if (d) {
      d.classList.toggle('listening', voiceMode === 'list');
      d.querySelector('span').textContent = voiceMode === 'list' ? 'Stop dictation' : 'Dictate list';
    }
    $$('.mic').forEach((b) => b.classList.toggle('listening', voiceMode === 'single' && Number(b.dataset.mic) === voiceIndex));
  }

  function stopVoice() {
    const r = rec;
    rec = null;
    voiceMode = null;
    voiceIndex = -1;
    if (r) { try { r.abort(); } catch { /* ignore */ } }
    voiceStatus('');
    updateVoiceUI();
  }

  function setItem(i, value, flash) {
    editor.items[i] = value;
    editor.dirty = true;
    const inp = $(`#items input[data-i="${i}"]`);
    if (inp) {
      inp.value = value;
      refreshGLink(i);
      if (flash) {
        inp.classList.remove('flash');
        void inp.offsetWidth;
        inp.classList.add('flash');
        inp.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
    updateCount();
  }

  function startSingle(i) {
    stopVoice();
    if (!SR) return;
    const r = newRecognizer(false);
    rec = r;
    voiceMode = 'single';
    voiceIndex = i;
    const original = editor.items[i];
    let heard = false;

    r.onresult = (e) => {
      if (rec !== r) return;
      let text = '';
      for (const res of e.results) text += res[0].transcript;
      text = cap(text.trim());
      if (text) { heard = true; setItem(i, text, false); }
    };
    r.onerror = (e) => {
      if (rec !== r) return;
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      setItem(i, original, false);
      stopVoice();
      voiceStatus(voiceErrorText(e.error), true);
    };
    r.onend = () => {
      if (rec !== r) return;
      stopVoice();
      if (heard) {
        const inp = $(`#items input[data-i="${i}"]`);
        if (inp) { inp.classList.add('flash'); }
        const next = $(`#items input[data-i="${i + 1}"]`);
        if (next) next.focus();
      } else {
        toast("Didn't catch that. Try again.");
      }
    };

    try {
      r.start();
      voiceStatus(`Listening for item ${i + 1}…`);
      updateVoiceUI();
    } catch {
      stopVoice();
    }
  }

  function startList() {
    stopVoice();
    if (!SR) return;
    if (editor.items.every((x) => x.trim())) { toast('All slots are already filled'); return; }
    const r = newRecognizer(true);
    rec = r;
    voiceMode = 'list';
    dictatedStack = [];
    const idleMsg = 'Listening… say an item, then pause. Say "undo" to remove the last one or "stop" to finish.';

    r.onresult = (e) => {
      if (rec !== r) return;
      let interim = '';
      for (let j = e.resultIndex; j < e.results.length; j++) {
        const res = e.results[j];
        if (res.isFinal) handleDictated(res[0].transcript);
        else interim += res[0].transcript;
        if (rec !== r) return; // a command may have stopped dictation
      }
      voiceStatus(interim.trim() ? `Hearing: "${interim.trim()}"` : idleMsg);
    };
    r.onerror = (e) => {
      if (rec !== r) return;
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      stopVoice();
      voiceStatus(voiceErrorText(e.error), true);
    };
    // Browsers end continuous recognition after silence; restart while still dictating.
    r.onend = () => {
      if (rec !== r) return;
      try { r.start(); } catch { stopVoice(); }
    };

    try {
      r.start();
      voiceStatus(idleMsg);
      updateVoiceUI();
    } catch {
      stopVoice();
    }
  }

  function handleDictated(raw) {
    const text = raw.trim();
    if (!text) return;
    const cmd = text.toLowerCase().replace(/[.!?]$/, '');
    if (['stop', 'stop listening', 'done', "that's it", 'finish'].includes(cmd)) {
      stopVoice();
      toast('Dictation stopped');
      return;
    }
    if (['undo', 'delete', 'remove', 'remove last', 'delete last', 'go back'].includes(cmd)) {
      const i = dictatedStack.pop();
      if (i === undefined) { toast('Nothing to undo'); return; }
      setItem(i, '', false);
      toast(`Removed item ${i + 1}`);
      return;
    }
    const i = editor.items.findIndex((x) => !x.trim());
    if (i < 0) { stopVoice(); toast('All slots are filled'); return; }
    setItem(i, cap(text), true);
    dictatedStack.push(i);
    if (editor.items.every((x) => x.trim())) {
      stopVoice();
      toast(`All ${editor.size} items filled!`);
    }
  }

  // ---------- Tournament logic ----------
  function currentKey(d) {
    if (game.cursor && d.map[game.cursor] && d.map[game.cursor].ready) return game.cursor;
    game.cursor = null;
    return d.firstOpen; // null when the tournament is complete -> results
  }

  function saveGame() { store.saveGame(game); }

  function goTo(key) {
    game.cursor = key;
    saveGame();
    renderPlay();
  }

  const stageKeys = (d, s) => d.play.filter((k) => d.map[k].stage === s);
  const stageDone = (d, s) => stageKeys(d, s).every((k) => d.map[k].winner != null);

  function pick(key, w) {
    const before = game.picks[key];
    if (before === w) { stepForward(key); return; }
    const stage = derive(game).map[key].stage;
    const wasDone = stageDone(derive(game), stage);
    game.picks[key] = w;
    const countBefore = Object.keys(game.picks).length;
    const d = derive(game); // removes later picks that no longer apply
    const reset = countBefore - Object.keys(game.picks).length;
    if (before !== undefined && reset > 0) toast(`Changed. ${reset} later result${reset === 1 ? ' was' : 's were'} reset.`);

    if (!wasDone && stageDone(d, stage) && !d.complete) {
      // The round just finished: carry on with the next stage and celebrate it.
      game.cursor = null;
      saveGame();
      renderPlay();
      showStageComplete(d, stage);
      return;
    }
    stepForward(key, d);
  }

  function skip(key) {
    game.skips = (game.skips || []).filter((k) => k !== key);
    game.skips.push(key);
    game.cursor = null;
    saveGame();
    renderPlay();
    toast('Skipped. It comes back after the last matchup of this round.');
  }

  /** Full-screen message shown when a round (stage) finishes. */
  function showStageComplete(d, stage) {
    const { R } = d;
    const stageName = (s) => (s === R - 1 ? 'Third-place match' : s === R ? 'Final' : roundLabel(s, R, d.N));
    const roundNo = (s) => (s <= R - 2 ? `Round ${s + 1}` : s === R ? `Round ${R}` : '');
    const next = stage + 1;
    const nextCount = stageKeys(d, next).length;
    const advancing = stageKeys(d, stage).map((k) => d.map[k].winner);
    // Byes also advance from round 1.
    if (stage === 0) d.order.filter((k) => d.map[k].bye).forEach((k) => advancing.push(d.map[k].winner));

    let title, body;
    if (stage === R - 1) {
      title = 'Third place decided!';
      body = `<p class="sc-lead">🥉 <strong>${esc(game.items[d.third])}</strong> takes third place.</p>`;
    } else {
      title = `${stageName(stage)} complete!`;
      const label = stage === R - 2 ? 'Through to the final' : 'Advancing';
      const finalists = stage === R - 2
        ? advancing
        : advancing.sort((x, y) => x - y);
      body = `
        <p class="sc-label">${label} (${finalists.length})</p>
        <div class="sc-chips">${finalists.map((x) => `<span>${esc(game.items[x])}</span>`).join('')}</div>`;
    }
    const nextLine = `${roundNo(next) ? `${roundNo(next)} · ` : ''}${stageName(next)}${nextCount > 1 ? ` · ${nextCount} matchups` : ''}`;

    const overlay = document.createElement('div');
    overlay.className = 'stage-overlay';
    overlay.innerHTML = `
      <div class="stage-card" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="sc-badge">${roundNo(stage) || 'Bronze match'}</div>
        <h2>${esc(title)}</h2>
        ${body}
        <div class="sc-next"><span>Up next</span><strong>${nextLine}</strong></div>
        <button class="btn primary" id="sc-go">Let's go →</button>
      </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('show'));

    const close = () => {
      document.removeEventListener('keydown', onKey, true);
      overlay.classList.remove('show');
      overlay.style.pointerEvents = 'none';
      setTimeout(() => overlay.remove(), 200);
    };
    const onKey = (e) => {
      if (['Enter', ' ', 'Escape'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); close(); }
      else if (['ArrowLeft', 'ArrowRight', 'Backspace'].includes(e.key)) e.stopPropagation();
    };
    document.addEventListener('keydown', onKey, true);
    overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.id === 'sc-go') close(); });
    $('#sc-go', overlay).focus();
  }

  function stepForward(key, d = derive(game)) {
    const idx = d.play.indexOf(key);
    const next = d.play[idx + 1];
    game.cursor = next && d.map[next].ready ? next : null;
    if (game.cursor === d.firstOpen) game.cursor = null;
    saveGame();
    renderPlay();
  }

  function stepBack(d, cur) {
    if (cur == null) { goTo(d.play[d.play.length - 1]); return; }
    const idx = d.play.indexOf(cur);
    if (idx > 0) goTo(d.play[idx - 1]);
  }

  // ---------- Play screen ----------
  function renderPlay() {
    setScreen('play');
    const d = derive(game);
    const cur = currentKey(d);
    const pct = Math.round((d.done / d.total) * 100);

    app.innerHTML = `
      <div class="play-head">
        <div>
          <h2>${esc(game.title)}</h2>
          <p class="muted">${d.done} of ${d.total} matches played</p>
        </div>
        <div class="row">
          <button class="btn small ghost" id="exit" title="Back to the home screen. Your progress is saved, so you can continue later.">← Exit</button>
          ${realItems(game.items).some((x) => imageFor(x, game.title, true))
            ? `<button class="btn small ${picturesOn() ? 'on' : ''}" id="pics" aria-pressed="${picturesOn()}" title="Show or hide pictures">🖼 Pictures ${picturesOn() ? 'on' : 'off'}</button>` : ''}
          ${realItems(game.items).some((x) => descFor(x, game.title))
            ? `<button class="btn small ${descriptionsOn() ? 'on' : ''}" id="descs" aria-pressed="${descriptionsOn()}" title="Show or hide a one-line description under each name">📝 Descriptions ${descriptionsOn() ? 'on' : 'off'}</button>` : ''}
          <div class="seg" role="tablist">
            <button data-view="match" class="${view === 'match' ? 'on' : ''}">1 v 1</button>
            <button data-view="bracket" class="${view === 'bracket' ? 'on' : ''}">Full bracket</button>
          </div>
        </div>
      </div>
      <div class="progress"><span style="width:${pct}%"></span></div>
      <div id="pane"></div>`;

    $$('[data-view]').forEach((b) => b.addEventListener('click', () => {
      view = b.dataset.view;
      renderPlay();
    }));
    $('#exit').addEventListener('click', () => {
      const done = derive(game).complete;
      renderHome();
      if (!done) toast('Progress saved. Press Continue to pick up where you left off.');
    });
    const descs = $('#descs');
    if (descs) {
      descs.addEventListener('click', () => {
        localStorage.setItem(KEY_DESCRIPTIONS, descriptionsOn() ? 'off' : 'on');
        renderPlay();
      });
    }
    const pics = $('#pics');
    if (pics) {
      pics.addEventListener('click', () => {
        localStorage.setItem(KEY_PICTURES, picturesOn() ? 'off' : 'on');
        renderPlay();
      });
    }

    const pane = $('#pane');
    if (view === 'bracket') renderBracket(pane, d, cur);
    else if (cur == null) renderResults(pane, d);
    else renderMatch(pane, d, cur);
  }

  function renderMatch(pane, d, cur) {
    const m = d.map[cur];
    const idx = d.play.indexOf(cur);
    const name = (x) => esc(game.items[x]);
    const card = (x, other) => {
      const img = imageFor(game.items[x], game.title);
      const desc = descriptionsOn() ? descFor(game.items[x], game.title) : '';
      return `
          <div class="cwrap ${img ? 'has-img' : ''}">
            <button class="contender ${m.winner === x ? 'picked' : ''} ${m.winner === other ? 'lost' : ''}" data-pick="${x}">
              ${img ? `<span class="c-photo"><span class="c-blur" style="background-image:url('${esc(img.src)}')"></span>${imgTag(img, 'c-img')}</span>` : ''}
              <span class="c-name"><span class="seed">#${d.seed[x]}</span>${name(x)}</span>
              ${desc ? `<span class="c-desc">${esc(desc)}</span>` : ''}
            </button>
            ${gLink(game.items[x], 'c-g')}
            ${img ? creditLink(img, 'c-credit') : ''}
          </div>`;
    };
    const roundKeys = stageKeys(d, m.stage);
    const left = roundKeys.filter((k) => d.map[k].winner == null);
    const skippedLeft = left.filter((k) => d.map[k].skipped).length;
    let sub;
    if (m.key === 'third') sub = 'Losing semifinalists play for 3rd place';
    else if (m.key === d.finalKey) sub = 'Winner takes the title';
    else if (left.length) sub = `${left.length} of ${roundKeys.length} matchups left in this round${skippedLeft ? ` · ${skippedLeft} skipped` : ''}`;
    else sub = 'All matchups in this round are decided';
    const reviewing = game.cursor != null && cur !== d.firstOpen;
    const canSkip = m.winner == null && left.length > 1;
    const skipBtn = m.winner != null ? ''
      : `<button class="btn" id="skip" ${canSkip ? '' : 'disabled title="This is the last matchup left in this round. Pick a winner to continue."'}>Skip for now ⤼</button>`;

    pane.innerHTML = `
      <section class="card match-card">
        <div class="match-meta">${m.stage <= d.R - 2 ? `Round ${m.stage + 1} · ` : m.key === d.finalKey ? `Round ${d.R} · ` : ''}${m.label}</div>
        ${m.skipped ? '<div class="skip-tag">⤼ You skipped this one earlier</div>' : ''}
        <div class="match-sub">${sub}</div>
        <div class="versus">
          ${card(m.a, m.b)}
          <div class="vs">VS</div>
          ${card(m.b, m.a)}
        </div>
        <p class="hint">Click your pick, or use the ← → arrow keys · S skips · Backspace goes back</p>
        ${m.winner != null ? `<p class="note">You picked <strong>${name(m.winner)}</strong>. Click the other one to change it. Later matches affected by the change are reset.</p>` : ''}
        <div class="nav-row">
          <button class="btn" id="prev" ${idx === 0 ? 'disabled' : ''}>← Previous match</button>
          <span class="spacer"></span>
          ${reviewing ? `<button class="btn ghost" id="latest">${d.complete ? 'Jump to results' : 'Jump to next unplayed'}</button>` : ''}
          ${skipBtn}
          ${m.winner != null ? `<button class="btn" id="next">${idx === d.total - 1 ? 'See results →' : 'Next match →'}</button>` : ''}
        </div>
      </section>`;

    $$('[data-pick]', pane).forEach((b) => b.addEventListener('click', () => pick(cur, Number(b.dataset.pick))));
    $('#prev').addEventListener('click', () => stepBack(d, cur));
    const next = $('#next');
    if (next) next.addEventListener('click', () => stepForward(cur, d));
    const skipEl = $('#skip');
    if (skipEl) skipEl.addEventListener('click', () => skip(cur));
    const latest = $('#latest');
    if (latest) latest.addEventListener('click', () => goTo(null));
  }

  function renderResults(pane, d) {
    const name = (x) => esc(game.items[x]);
    const champImg = imageFor(game.items[d.champion], game.title);
    const thumb = (x) => {
      const img = imageFor(game.items[x], game.title);
      return img ? imgTag(img, 'p-img') : '';
    };
    pane.innerHTML = `
      <section class="card match-card">
        ${champImg
          ? `<div class="champ-photo">${imgTag(champImg, '')}<span class="champ-cup">🏆</span>${creditLink(champImg, 'champ-credit')}</div>`
          : '<div class="trophy">🏆</div>'}
        <div class="match-meta">Champion</div>
        <h2 style="font-size:1.8rem;margin:4px 0 0">${name(d.champion)}</h2>
        <div class="podium">
          <div class="place first"><span class="medal">🥇</span>${thumb(d.champion)}<div class="who">${name(d.champion)}<small>Champion</small></div>${gLink(game.items[d.champion], 'p-g')}</div>
          <div class="place"><span class="medal">🥈</span>${thumb(d.runnerUp)}<div class="who">${name(d.runnerUp)}<small>Runner-up</small></div>${gLink(game.items[d.runnerUp], 'p-g')}</div>
          <div class="place"><span class="medal">🥉</span>${thumb(d.third)}<div class="who">${name(d.third)}<small>Third place</small></div>${gLink(game.items[d.third], 'p-g')}</div>
          <div class="place"><span class="medal">4</span>${thumb(d.fourth)}<div class="who">${name(d.fourth)}<small>Fourth place</small></div>${gLink(game.items[d.fourth], 'p-g')}</div>
        </div>
        <div class="nav-row" style="justify-content:center">
          <button class="btn" id="review">← Review matches</button>
          <button class="btn" id="to-bracket">Full bracket</button>
          <button class="btn" id="replay">Play again with this list</button>
          <button class="btn primary" id="home">New tournament</button>
        </div>
      </section>`;

    $('#review').addEventListener('click', () => stepBack(d, null));
    $('#to-bracket').addEventListener('click', () => { view = 'bracket'; renderPlay(); });
    $('#home').addEventListener('click', renderHome);
    $('#replay').addEventListener('click', () => {
      // Rebuild the list from the tournament (leaving out the bye slots), so it works whether or not
      // the list was saved. If it was, Save still updates that saved list.
      const items = realItems(game.items);
      const saved = store.lists().some((l) => l.id === game.listId);
      editor = { id: saved ? game.listId : null, name: game.title, size: items.length, items, dirty: false };
      renderEditor();
    });
  }

  function renderBracket(pane, d, cur) {
    const name = (x) => {
      if (x == null) return '<span class="tbd">TBD</span>';
      if (game.items[x] == null) return '<span class="tbd">BYE</span>';
      return esc(game.items[x]);
    };
    const slot = (m, x) => {
      const isBye = x != null && game.items[x] == null;
      const cls = isBye ? 'bye' : m.winner == null || x == null ? '' : m.winner === x ? 'win' : 'lose';
      const real = x != null && !isBye;
      return `<div class="slot ${cls}" title="${real ? esc(game.items[x]) : ''}"><span class="slot-name">${name(x)}</span>${real ? gLink(game.items[x], 's-g') : ''}</div>`;
    };
    const box = (m) => `
      <div class="bm ${m.ready ? 'ready' : ''} ${m.bye ? 'is-bye' : ''} ${m.skipped ? 'skipped' : ''} ${m.key === cur ? 'current' : ''}" data-key="${m.key}" ${m.ready ? `title="Open this match"` : m.bye ? 'title="Bye: advances automatically"' : ''}>
        ${slot(m, m.a)}${slot(m, m.b)}
      </div>`;

    const cols = [];
    for (let r = 0; r < d.R; r++) {
      const ms = d.order.filter((k) => k !== 'third' && d.map[k].r === r).map((k) => d.map[k]);
      cols.push(`
        <div class="round">
          <h4>${roundLabel(r, d.R, d.N)}</h4>
          <div class="round-matches">${ms.map(box).join('')}</div>
        </div>`);
    }

    cols.push(`
      <div class="round podium-col">
        <h4>Champion</h4>
        <div class="round-matches">
          <div class="champ-box"><small>🏆 Champion</small>${d.champion == null ? '<span class="tbd">TBD</span>' : `${esc(game.items[d.champion])} ${gLink(game.items[d.champion], 'champ-g')}`}</div>
          <div>
            <div class="bm-label">Third-place match</div>
            ${box(d.map.third)}
          </div>
        </div>
      </div>`);

    pane.innerHTML = `
      <section class="card">
        <p class="muted" style="margin:0 0 14px;font-size:.9rem">Click a highlighted match to open it in the 1 v 1 view. Matches in later rounds open once the current round is finished. Skipped matches have an amber outline.</p>
        <div class="bracket-wrap"><div class="bracket">${cols.join('')}</div></div>
      </section>`;

    pane.addEventListener('click', (e) => {
      if (e.target.closest('a')) return; // Google links open on their own
      const b = e.target.closest('.bm.ready');
      if (!b) return;
      view = 'match';
      goTo(b.dataset.key);
    });

    const curEl = $('.bm.current', pane);
    if (curEl) {
      // Scroll the bracket sideways to the current round without moving the page.
      const wrap = $('.bracket-wrap', pane);
      const left = curEl.getBoundingClientRect().left - wrap.getBoundingClientRect().left + wrap.scrollLeft;
      wrap.scrollLeft = Math.max(0, left - wrap.clientWidth / 2 + curEl.offsetWidth / 2);
    }
  }

  // ---------- Global events ----------
  $('#brand').addEventListener('click', () => {
    if (screen === 'editor' && editor && editor.dirty && filledCount() && !confirm('Leave without saving your changes?')) return;
    renderHome();
  });

  document.addEventListener('keydown', (e) => {
    if (screen !== 'play' || view !== 'match') return;
    if (e.target.matches('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const d = derive(game);
    const cur = currentKey(d);
    if (e.key === 'Backspace') {
      e.preventDefault();
      stepBack(d, cur);
      return;
    }
    if (cur == null) return;
    const m = d.map[cur];
    if (e.key === 's' || e.key === 'S') {
      const left = stageKeys(d, m.stage).filter((k) => d.map[k].winner == null);
      if (m.winner == null && left.length > 1) skip(cur);
      else if (m.winner == null) toast('This is the last matchup left in this round. Pick a winner to continue.');
      return;
    }
    if (e.key === 'ArrowLeft') { e.preventDefault(); pick(cur, m.a); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); pick(cur, m.b); }
  });

  window.addEventListener('beforeunload', (e) => {
    if (screen === 'editor' && editor && editor.dirty && filledCount()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  renderHome();
  migrateFromOldAddress();
})();

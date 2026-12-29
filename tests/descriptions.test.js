// Checks the one-line descriptions for built-in topic items. Run with: node --test tests/   (or: npm test)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Topic and description files are browser scripts that add to window.BRACKET_TOPICS / window.BRACKET_DESCRIPTIONS.
const sandbox = { window: {} };
vm.createContext(sandbox);
const root = path.join(__dirname, '..');
const load = (dir, pattern) => {
  for (const file of fs.readdirSync(path.join(root, dir)).filter((f) => pattern.test(f)).sort()) {
    vm.runInContext(fs.readFileSync(path.join(root, dir, file), 'utf8'), sandbox, { filename: file });
  }
};
load('topics', /^topics-\d+\.js$/);
load('descriptions', /^desc-\d+\.js$/);
// Copy out of the sandbox so the values compare like ordinary ones.
const topics = JSON.parse(JSON.stringify(sandbox.window.BRACKET_TOPICS || []));
const descs = JSON.parse(JSON.stringify(sandbox.window.BRACKET_DESCRIPTIONS || {}));

test('every description belongs to a built-in topic', () => {
  const names = new Set(topics.map(([name]) => name));
  assert.deepEqual(Object.keys(descs).filter((t) => !names.has(t)), [], 'descriptions for unknown topics');
});

test('every item of every topic has a short one-line description, and nothing extra', () => {
  for (const [name, , , joined] of topics) {
    const items = joined.split('|');
    const d = descs[name];
    assert.ok(d, `no descriptions for ${name}`);
    assert.deepEqual(items.filter((it) => !(it in d)), [], `${name}: items without a description`);
    assert.deepEqual(Object.keys(d).filter((k) => !items.includes(k)), [], `${name}: descriptions for items not in the topic`);
    for (const it of items) {
      const text = d[it];
      assert.ok(typeof text === 'string' && text.trim() === text && text.length > 0, `${name} / ${it}: empty or untidy`);
      assert.ok(text.length <= 120, `${name} / ${it}: longer than 120 characters`);
      assert.ok(!/[\r\n]/.test(text), `${name} / ${it}: more than one line`);
    }
  }
});

test('index.html loads every description file', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const files = fs.readdirSync(path.join(root, 'descriptions')).filter((f) => /^desc-\d+\.js$/.test(f));
  assert.deepEqual(files.filter((f) => !html.includes(`descriptions/${f}`)), [], 'description files missing from index.html');
});

// Checks the built-in topic data. Run with: node --test tests/   (or: npm test)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// The topic files are browser scripts that add to window.BRACKET_TOPICS.
const sandbox = { window: {} };
vm.createContext(sandbox);
const dir = path.join(__dirname, '..', 'topics');
for (const file of fs.readdirSync(dir).filter((f) => /^topics-\d+\.js$/.test(f)).sort()) {
  vm.runInContext(fs.readFileSync(path.join(dir, file), 'utf8'), sandbox, { filename: file });
}
// Copy out of the sandbox so the arrays compare like ordinary ones.
const topics = JSON.parse(JSON.stringify(sandbox.window.BRACKET_TOPICS || []));

test('there are 100 topics with unique names', () => {
  assert.equal(topics.length, 100);
  const names = topics.map(([name]) => name.toLowerCase());
  const dups = names.filter((x, i) => names.indexOf(x) !== i);
  assert.deepEqual(dups, [], 'duplicate topic names');
});

test('every topic has a name, emoji, category and 64 unique, tidy items', () => {
  for (const entry of topics) {
    assert.equal(entry.length, 4, `topic entry should be [name, emoji, category, items]: ${entry[0]}`);
    const [name, emoji, category, joined] = entry;
    assert.ok(name && emoji && category, `missing name, emoji or category: ${name}`);

    const items = joined.split('|');
    assert.equal(items.length, 64, `${name} has ${items.length} items`);
    const lower = items.map((s) => s.toLowerCase());
    const dups = items.filter((_, i) => lower.indexOf(lower[i]) !== i);
    assert.deepEqual(dups, [], `${name} has duplicate items`);
    const messy = items.filter((s) => !s.trim() || s !== s.trim() || s.includes('  '));
    assert.deepEqual(messy, [], `${name} has empty items or stray spaces`);
  }
});

// Checks the pictures for built-in topics (topics/images.js and images/). Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const load = (files) => {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  return JSON.parse(JSON.stringify(sandbox.window));
};
const topicFiles = fs.readdirSync(path.join(ROOT, 'topics')).filter((f) => /^topics-\d+\.js$/.test(f)).sort().map((f) => `topics/${f}`);
const topics = Object.fromEntries(load(topicFiles).BRACKET_TOPICS.map(([name, , , items]) => [name, items.split('|')]));
const hasImages = fs.existsSync(path.join(ROOT, 'topics', 'images.js'));
const images = hasImages ? load(['topics/images.js']).BRACKET_IMAGES : {};

test('every picture belongs to a real topic item, exists, and is credited', { skip: !hasImages && 'no topics/images.js yet' }, () => {
  let count = 0;
  for (const [topic, items] of Object.entries(images)) {
    assert.ok(topics[topic], `"${topic}" is not a built-in topic`);
    for (const [item, entry] of Object.entries(items)) {
      count++;
      assert.ok(topics[topic].includes(item), `"${item}" is not in "${topic}"`);
      const [file, author, license, source] = entry;
      const full = path.join(ROOT, 'images', file);
      assert.ok(fs.existsSync(full), `missing file images/${file}`);
      const size = fs.statSync(full).size;
      assert.ok(size > 500 && size < 400 * 1024, `images/${file} is ${size} bytes`);
      assert.ok(author && license, `no author or license for ${topic} / ${item}`);
      assert.match(source, /^https:\/\/(commons\.wikimedia\.org|en\.wikipedia\.org)\//, `bad source link for ${item}`);
    }
  }
  assert.ok(count > 0, 'no pictures listed');
});

test('no stray picture files that the game never uses', { skip: !hasImages && 'no topics/images.js yet' }, () => {
  const used = new Set(Object.values(images).flatMap((items) => Object.values(items).map(([file]) => file)));
  const onDisk = [];
  for (const dir of fs.readdirSync(path.join(ROOT, 'images'))) {
    for (const f of fs.readdirSync(path.join(ROOT, 'images', dir))) onDisk.push(`${dir}/${f}`);
  }
  assert.deepEqual(onDisk.filter((f) => !used.has(f)), []);
});

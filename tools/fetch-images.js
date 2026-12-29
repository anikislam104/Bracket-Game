// Downloads pictures for built-in topics from Wikipedia (free-licensed images only)
// and writes topics/images.js, which the game uses to show them.
//
// Usage:
//   node tools/fetch-images.js                 fetch images that are missing
//   node tools/fetch-images.js --refresh       fetch everything again
//   node tools/fetch-images.js --report        only list which article each item matched
//
// Each image is a 250 px thumbnail (about 15–25 KB). Author and license come from
// Wikimedia and are shown in the game next to every picture.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const IMG_DIR = path.join(ROOT, 'images');
const OUT_FILE = path.join(ROOT, 'topics', 'images.js');
const API = 'https://en.wikipedia.org/w/api.php';
const UA = 'BracketGameImageFetcher/1.0 (personal hobby project)';
const THUMB = 250; // a standard Wikimedia thumbnail width

// Topics that get pictures.
// titles: article names to try first, in order ({} = the item), looked up 50 at a time.
// hint: words added when searching for items none of those titles fit.
const TOPICS = {
  'Animals': { titles: ['{}'], hint: 'animal' },
  'Dog breeds': { titles: ['{} (dog)', '{} dog', '{}'], hint: 'dog breed' },
  'Cat breeds': { titles: ['{} cat', '{} (cat)', '{}'], hint: 'cat breed' },
  'Birds': { titles: ['{} (bird)', '{}'], hint: 'bird' },
  'Sea creatures': { titles: ['{}'], hint: 'marine animal' },
  'Dinosaurs & prehistoric animals': { titles: ['{}'], hint: 'prehistoric animal' },
  'Flowers': { titles: ['{} (plant)', '{}'], hint: 'flowering plant' },
  'Gemstones & minerals': { titles: ['{} (mineral)', '{}'], hint: 'mineral gemstone' },
  'Fruits': { titles: ['{} (fruit)', '{}'], hint: 'fruit' },
  'Vegetables': { titles: ['{} (vegetable)', '{}'], hint: 'vegetable' },
  'Cheeses': { titles: ['{} cheese', '{}'], hint: 'cheese' },
  'World dishes': { titles: ['{} (dish)', '{} (food)', '{}'], hint: 'dish' },
  'Famous landmarks': { titles: ['{}'], hint: 'landmark' },
  'Natural wonders': { titles: ['{}'], hint: 'natural landmark' },
  'Famous paintings': { titles: ['{} (painting)', '{}'], hint: 'painting' },
  'Musical instruments': { titles: ['{} (instrument)', '{} (musical instrument)', '{}'], hint: 'musical instrument' },
};

// Exact Wikipedia article for items the search gets wrong ("File:..." = a specific picture
// on Wikimedia Commons, for articles whose own picture is a logo, flag or map); null = no picture.
const OVERRIDES = {
  'Animals': { 'Polar Bear': 'Polar bear', 'Buffalo': 'African buffalo' },
  'Dog breeds': { 'Staffordshire Terrier': 'Staffordshire Bull Terrier' },
  'Cat breeds': { 'Domestic Shorthair': 'Domestic short-haired cat' },
  'Birds': {
    'Robin': 'European robin', 'Pigeon': 'Rock dove', 'Dove': 'Eurasian collared dove',
    'Barn Owl': 'Western barn owl', 'Crow': 'Carrion crow', 'Raven': 'Common raven', 'Quail': 'Common quail',
  },
  'Sea creatures': { 'Giant Squid': 'Giant squid' },
  'Flowers': {
    'Lotus': 'Nelumbo nucifera', 'Morning Glory': 'Ipomoea purpurea', 'Bellflower': 'Campanula',
    'Bluebell': 'Hyacinthoides non-scripta', 'Rajanigandha': 'Tuberose',
    'Calla Lily': 'Zantedeschia aethiopica', 'Azalea': 'Rhododendron simsii',
    'Protea': 'Protea cynaroides', 'Rhododendron': 'Rhododendron arboreum',
  },
  'Gemstones & minerals': { 'Red Beryl': 'Red beryl', 'Bloodstone': 'Heliotrope (bloodstone)', 'Diamond': 'Diamond (gemstone)' },
  'Fruits': { 'Currant': 'Redcurrant', 'Plantain': 'Cooking banana' },
  'Vegetables': { 'Napa Cabbage': 'Napa cabbage', 'Bamboo Shoots': 'Bamboo shoot' },
  'Cheeses': { 'Swiss': 'Swiss cheese (North America)' },
  'World dishes': { 'Green Curry': 'Green curry', 'BBQ Ribs': 'Spare ribs', 'Adobo': 'Philippine adobo' },
  'Famous landmarks': {
    'Blue Mosque': 'Sultan Ahmed Mosque', 'Moai Statues': 'Moai', 'Vatican City': "St. Peter's Basilica",
    'Sphinx': 'Great Sphinx of Giza',
    'Petronas Towers': 'File:Petronas Twin Towers, Kuala Lumpur.jpg',
    'CN Tower': 'File:CN Tower from Puente de Luz, Toronto, Ontario, 2025-08-25 01.jpg',
  },
  'Natural wonders': {
    'Northern Lights': 'Aurora', 'Harbor of Rio de Janeiro': 'Sugarloaf Mountain',
    'Serengeti': 'Serengeti National Park', 'Danakil Depression': 'Dallol (hydrothermal system)',
    'Patagonia': 'File:Ainsworth bay and Marinelli Glacier.jpg', 'Guilin Karst Mountains': 'Li River',
    'Fjords of Norway': 'Geirangerfjord', 'Maldives Atolls': 'File:Maldives-resort-island.jpg', 'Lake Louise': 'Lake Louise (Alberta)',
    'Banff': 'Banff National Park', 'Marble Caves': 'General Carrera Lake',
  },
  'Famous paintings': {
    'The Kiss': 'The Kiss (Klimt)', 'Composition VIII': null, 'The Tower of Babel': 'The Tower of Babel (Bruegel)',
    'Dance': 'Dance (Matisse)', 'Ophelia': 'Ophelia (Millais)', 'The Lady of Shalott': 'The Lady of Shalott (Waterhouse)',
  },
};

const args = new Set(process.argv.slice(2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
const stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

// At most one request to Wikipedia per second, as its guidelines ask of scripts.
let lastRequest = 0;
async function pace(gap = 1000) {
  const wait = lastRequest + gap - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequest = Date.now();
}

async function api(params) {
  const url = `${API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })}`;
  for (let attempt = 1; ; attempt++) {
    let problem, wait = 5000 * attempt;
    await pace();
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) wait = Math.max(wait, (Number(res.headers.get('retry-after')) || 60) * 1000);
      const body = await res.text();
      // When busy, Wikipedia may answer with a web page instead of JSON: wait and try again.
      if (res.ok && body.trimStart().startsWith('{')) return JSON.parse(body);
      problem = `HTTP ${res.status}: ${body.slice(0, 80).replace(/\s+/g, ' ')}`;
    } catch (err) {
      problem = err.message;
    }
    if (attempt >= 6) throw new Error(`Wikipedia API failed (${problem}) for ${url}`);
    console.log(`  Wikipedia is busy (${problem.slice(0, 40)}); waiting ${Math.round(wait / 1000)} s`);
    await sleep(wait);
  }
}

function loadTopics() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  for (const f of fs.readdirSync(path.join(ROOT, 'topics')).filter((x) => /^topics-\d+\.js$/.test(x)).sort()) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'topics', f), 'utf8'), sandbox);
  }
  const map = {};
  for (const [name, , , items] of sandbox.window.BRACKET_TOPICS) map[name] = items.split('|');
  return map;
}

function loadExisting() {
  if (!fs.existsSync(OUT_FILE)) return {};
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(OUT_FILE, 'utf8'), sandbox);
  return JSON.parse(JSON.stringify(sandbox.window.BRACKET_IMAGES || {}));
}

const PAGE_PROPS = { prop: 'pageimages|description|pageprops', piprop: 'thumbnail|name', pithumbsize: String(THUMB), pilicense: 'free', ppprop: 'disambiguation' };
const usable = (p) => p && !p.missing && !(p.pageprops && 'disambiguation' in p.pageprops) && !/^(List|Lists|Outline|Index) of /i.test(p.title);

/** Looks up article titles 50 at a time. Returns requested title -> page (following redirects). */
async function pagesByTitle(titles) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const r = await api({ titles: batch.join('|'), redirects: '1', ...PAGE_PROPS });
    const q = r.query || {};
    const step = new Map();
    for (const n of q.normalized || []) step.set(n.from, n.to);
    const redirect = new Map((q.redirects || []).map((x) => [x.from, x.to]));
    const byTitle = new Map((q.pages || []).map((p) => [p.title, p]));
    for (const t of batch) {
      let cur = step.get(t) || t;
      for (let hops = 0; redirect.has(cur) && hops < 5; hops++) cur = redirect.get(cur);
      const page = byTitle.get(cur);
      if (page) out.set(t, page);
    }
  }
  return out;
}

/**
 * Finds the article for each item: an override, else the first of the topic's title patterns
 * that is a real article (not a disambiguation page), else a search with the topic's hint words.
 */
async function resolveTopic(topic, items) {
  const result = new Map();
  const overrides = OVERRIDES[topic] || {};
  const pending = [];
  for (const item of items) {
    if (overrides[item] === null) result.set(item, null);
    else pending.push(item);
  }
  // Specific pictures named in OVERRIDES.
  const files = pending.filter((item) => /^File:/.test(overrides[item] || ''));
  for (let i = 0; i < files.length; i += 50) {
    const batch = files.slice(i, i + 50);
    const r = await api({ titles: batch.map((item) => overrides[item]).join('|'), prop: 'imageinfo', iiprop: 'url', iiurlwidth: String(THUMB) });
    const byTitle = new Map(((r.query && r.query.pages) || []).map((p) => [p.title, p]));
    const norm = new Map(((r.query && r.query.normalized) || []).map((n) => [n.from, n.to]));
    for (const item of batch) {
      const want = overrides[item];
      const p = byTitle.get(norm.get(want) || want);
      const info = p && p.imageinfo && p.imageinfo[0];
      result.set(item, info ? {
        title: p.title, pageimage: p.title.replace(/^File:/, '').replace(/ /g, '_'), thumbnail: { source: info.thumburl },
      } : null);
    }
  }
  pending.splice(0, pending.length, ...pending.filter((item) => !result.has(item)));

  // Overrides first, then each title pattern in turn for whatever is still unresolved.
  const rounds = [(item) => overrides[item], ...TOPICS[topic].titles.map((p) => (item) => (overrides[item] ? null : p.replace('{}', item)))];
  let left = pending;
  for (const toTitle of rounds) {
    const want = left.map((item) => [item, toTitle(item)]).filter(([, t]) => t);
    if (!want.length) continue;
    const pages = await pagesByTitle([...new Set(want.map(([, t]) => t))]);
    for (const [item, title] of want) {
      const page = pages.get(title);
      if (usable(page)) result.set(item, page);
    }
    left = left.filter((item) => !result.has(item));
  }
  // Last resort: search, one item at a time.
  for (const item of left) {
    const r = await api({ generator: 'search', gsrsearch: `${item} ${TOPICS[topic].hint}`, gsrlimit: '3', ...PAGE_PROPS });
    const pages = ((r.query && r.query.pages) || []).sort((a, b) => a.index - b.index);
    const page = pages.find(usable) || null;
    if (page) page.viaSearch = true;
    result.set(item, page);
  }
  return result;
}

/** Author, license and file page for each image file, 50 at a time. */
async function fileCredits(files) {
  const out = {};
  for (let i = 0; i < files.length; i += 50) {
    const batch = files.slice(i, i + 50);
    const r = await api({
      titles: batch.map((f) => `File:${f}`).join('|'), prop: 'imageinfo', iiprop: 'extmetadata|url',
      iiextmetadatafilter: 'Artist|LicenseShortName|Credit',
    });
    const norm = {};
    for (const n of (r.query && r.query.normalized) || []) norm[n.to] = n.from;
    for (const p of (r.query && r.query.pages) || []) {
      const info = p.imageinfo && p.imageinfo[0];
      if (!info) continue;
      const meta = info.extmetadata || {};
      const key = (norm[p.title] || p.title).replace(/^File:/, '');
      out[key.replace(/ /g, '_')] = {
        author: (stripHtml(meta.Artist && meta.Artist.value) || stripHtml(meta.Credit && meta.Credit.value) || 'Unknown').slice(0, 120),
        license: stripHtml(meta.LicenseShortName && meta.LicenseShortName.value) || 'see source',
        source: info.descriptionurl,
      };
    }
  }
  return out;
}

async function download(url, file) {
  for (let attempt = 1; ; attempt++) {
    await pace(500);
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status === 429) {
      if (attempt >= 6) throw new Error(`download refused (429) ${url}`);
      const wait = (Number(res.headers.get('retry-after')) || 30 * attempt) * 1000;
      console.log(`  Image server is busy; waiting ${Math.round(wait / 1000)} s`);
      await sleep(wait);
      continue;
    }
    if (res.ok) {
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      return;
    }
    if (attempt >= 4) throw new Error(`download ${res.status} ${url}`);
    await sleep(2000 * attempt);
  }
}

function writeIndex(data) {
  const lines = ['// Generated by tools/fetch-images.js. Do not edit by hand: change the script and run it again.',
    '// Pictures from Wikipedia / Wikimedia Commons, each under the license named with it.',
    '// Format: topic -> item -> [file in images/, author, license, source page]',
    'window.BRACKET_IMAGES = {'];
  for (const topic of Object.keys(data)) {
    lines.push(`  ${JSON.stringify(topic)}: {`);
    for (const [item, v] of Object.entries(data[topic])) lines.push(`    ${JSON.stringify(item)}: ${JSON.stringify(v)},`);
    lines.push('  },');
  }
  lines.push('};', '');
  fs.writeFileSync(OUT_FILE, lines.join('\n'));
}

(async () => {
  const all = loadTopics();
  const data = args.has('--refresh') ? {} : loadExisting();
  const report = [];
  let fetched = 0, missing = 0;

  for (const topic of Object.keys(TOPICS)) {
    const items = all[topic];
    if (!items) { console.warn(`! No built-in topic called "${topic}"`); continue; }
    const dir = path.join(IMG_DIR, slug(topic));
    fs.mkdirSync(dir, { recursive: true });
    const have = data[topic] || {};
    const found = [];
    const todo = items.filter((item) => args.has('--report') || !have[item] || !fs.existsSync(path.join(IMG_DIR, have[item][0])));
    const pages = todo.length ? await resolveTopic(topic, todo) : new Map();
    for (const item of todo) {
      const page = pages.get(item);
      const thumb = page && page.thumbnail && page.thumbnail.source;
      report.push(`${topic} | ${item} -> ${page ? page.title : '(nothing)'}${page && page.description ? ` [${page.description}]` : ''}${page && page.viaSearch ? ' (search)' : ''}${thumb ? '' : ' NO-IMAGE'}`);
      if (thumb) found.push({ item, page, thumb });
      else missing++;
    }
    if (args.has('--report')) { console.log(`${topic}: matched`); continue; }

    const credits = await fileCredits(found.map((f) => f.page.pageimage));
    for (const { item, page, thumb } of found) {
      const ext = (path.extname(new URL(thumb).pathname) || '.jpg').toLowerCase();
      const rel = `${slug(topic)}/${slug(item)}${ext === '.jpeg' ? '.jpg' : ext}`;
      await download(thumb.split('?')[0], path.join(IMG_DIR, rel));
      const c = credits[page.pageimage] || { author: 'Unknown', license: 'see source', source: `https://en.wikipedia.org/wiki/File:${page.pageimage}` };
      have[item] = [rel, c.author, c.license, c.source];
      fetched++;
    }
    // Keep the topic's items in list order.
    data[topic] = Object.fromEntries(items.filter((x) => have[x]).map((x) => [x, have[x]]));
    writeIndex(data);
    console.log(`${topic}: ${Object.keys(data[topic]).length}/${items.length} pictures`);
  }

  fs.writeFileSync(path.join(__dirname, 'image-report.txt'), report.join('\n') + '\n');
  console.log(args.has('--report') ? `Report written to tools/image-report.txt (${report.length} items).`
    : `Done: ${fetched} downloaded, ${missing} without a free picture. Matches are listed in tools/image-report.txt.`);
})().catch((err) => { console.error(err); process.exit(1); });

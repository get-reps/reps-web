// The 32 Know pages (scripts/build-know.mjs): up to date, body text equals packs.json, every internal link resolves,
// hreflang pairs agree, and the sitemap / llms.txt / markdown wiring covers all of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { build, loadPacks, ROOT, ORIGIN, PACKS_FILE, PACKS_SHA256, fix, urlOf } from './build-know.mjs';
import { parse, find, findAll, textOf } from './build-markdown.mjs';

const files = build();
const topics = loadPacks();
const read = (f) => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const squash = (s) => s.replace(/\s+/g, ' ').trim();

test('the vendored packs.json is the approved file (pinned sha256)', () => {
  assert.equal(createHash('sha256').update(read(PACKS_FILE)).digest('hex'), PACKS_SHA256);
});

test('32 pages plus the sitemap, and each is up to date on disk', () => {
  assert.equal(Object.keys(files).filter((f) => f.endsWith('.html')).length, 32);
  for (const [rel, content] of Object.entries(files)) assert.equal(read(rel), content, `${rel} is stale: run node scripts/build-know.mjs`);
});

test('the only wording changed from packs.json is the documented hard-wrap fix', () => {
  const touched = topics.flatMap((t) => [t.en, t.fr]).filter((p) => fix(JSON.stringify(p.page)) !== JSON.stringify(p.page));
  assert.deepEqual(touched.map((p) => p.slug), ['philosophie']);
});

for (const t of topics) {
  for (const lang of ['en', 'fr']) {
    const pack = t[lang];
    test(`${lang}/${pack.slug}: body text equals packs.json`, () => {
      const doc = parse(read(`${lang === 'en' ? 'know' : 'fr/savoir'}/${pack.slug}.html`));
      const main = find(doc, (n) => n.tag === 'main');
      const p = pack.page;
      assert.equal(textOf(find(doc, (n) => n.tag === 'title')), fix(p.title));
      assert.equal(find(doc, (n) => n.tag === 'meta' && n.attrs.name === 'description').attrs.content, fix(p.meta_description));
      assert.equal(squash(textOf(find(main, (n) => n.tag === 'h1'))), fix(p.title).replace(/ \| REPS$/, ''));
      assert.equal(squash(textOf(find(main, (n) => n.attrs.class === 'intro'))), fix(p.intro));
      const lis = findAll(main, (n) => n.tag === 'li');
      assert.equal(lis.length, 10);
      lis.forEach((li, i) => {
        const q = p.paragraphs[i];
        assert.equal(squash(textOf(find(li, (n) => n.tag === 'h2'))), fix(q.title));
        assert.equal(squash(textOf(findAll(li, (n) => n.tag === 'p')[0])), fix(q.text));
        const a = find(li, (n) => n.tag === 'a');
        assert.equal(a.attrs.href, pack.ideas[i].read_more_url);
        assert.equal(squash(textOf(a)), fix(q.read_more_label));
      });
      const cta = find(main, (n) => n.attrs.class === 'cta');
      const closing = squash(textOf(cta));
      assert.equal(closing, fix(p.closing).replace(/\*\*/g, '').replace(/\[([^\]]+)\]$/, '$1'));
      assert.equal(find(cta, (n) => n.tag === 'a').attrs.href, 'https://apps.apple.com/app/id6759216018');
      assert.equal(find(doc, (n) => n.tag === 'html').attrs.lang, lang);
    });
  }
}

const hrefPath = (href) => (href.startsWith(ORIGIN) ? href.slice(ORIGIN.length) || '/' : href);
const resolves = (path) => {
  const p = path.split('#')[0].split('?')[0];
  return p === '/' || [p, `${p}.html`, `${p}/index.html`].some((c) => existsSync(join(ROOT, c)) && !c.endsWith('/'));
};

test('every internal link, canonical and hreflang on the 32 pages resolves, and EN/FR pairs point at each other', () => {
  for (const rel of Object.keys(files).filter((f) => f.endsWith('.html'))) {
    const doc = parse(read(rel));
    const self = `${ORIGIN}/${rel.replace(/(\/index)?\.html$/, '')}`;
    assert.equal(find(doc, (n) => n.tag === 'link' && n.attrs.rel === 'canonical').attrs.href, self, rel);
    const hrefs = findAll(doc, (n) => (n.tag === 'a' || n.tag === 'link') && n.attrs.href && !/^https?:\/\/(?!www\.getreps\.io)/.test(n.attrs.href) && !/fonts\./.test(n.attrs.href))
      .map((n) => n.attrs.href);
    for (const h of hrefs) assert.ok(resolves(hrefPath(h)), `${rel}: ${h} does not resolve`);
    const alts = Object.fromEntries(findAll(doc, (n) => n.tag === 'link' && n.attrs.hreflang).map((n) => [n.attrs.hreflang, n.attrs.href]));
    const lang = find(doc, (n) => n.tag === 'html').attrs.lang;
    assert.equal(alts[lang], self, `${rel}: hreflang for its own language`);
    const otherLang = lang === 'en' ? 'fr' : 'en';
    const pairRel = `${hrefPath(alts[otherLang]).slice(1)}`;
    assert.ok(resolves(`/${pairRel}`), `${rel}: pair ${alts[otherLang]} missing`);
    const pairDoc = parse(read(existsSync(join(ROOT, `${pairRel}.html`)) ? `${pairRel}.html` : `${pairRel}/index.html`));
    const back = find(pairDoc, (n) => n.tag === 'link' && n.attrs.hreflang === lang).attrs.href;
    assert.equal(back, self, `${rel}: the pair does not point back`);
    assert.equal(alts['x-default'], lang === 'en' ? self : alts.en);
  }
});

test('sitemap-know.xml lists exactly the 32 pages, is in sitemap.xml, and llms.txt links every twin', () => {
  const urls = [...read('sitemap-know.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const expected = [urlOf('en'), urlOf('fr'), ...topics.flatMap((t) => [urlOf('en', t.en.slug), urlOf('fr', t.fr.slug)])];
  assert.deepEqual([...urls].sort(), [...expected].sort());
  assert.match(read('sitemap.xml'), /<loc>https:\/\/www\.getreps\.io\/sitemap-know\.xml<\/loc>/);
  const llms = read('llms.txt');
  for (const u of expected) assert.ok(llms.includes(`${u}.md`), `llms.txt: missing ${u}.md`);
});

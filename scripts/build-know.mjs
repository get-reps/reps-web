#!/usr/bin/env node
/**
 * The 32 "Know" pages: 15 topics x (English /know/<slug>, French /fr/savoir/<slug>) + one index page per language.
 *
 *   node scripts/build-know.mjs          # (re)write the 32 pages and sitemap-know.xml
 *   node scripts/build-know.mjs --check  # exit 1 if any file differs from what would be generated
 *
 * Text comes only from work/topic-starter-packs-261204/packs.json, a vendored copy of the approved file from
 * reps-backend (branch crew/ship-1-canonical-file-checks-for-the-15-d0cf53, head d1b91751f). The copy must match
 * PACKS_SHA256 or the build stops, so pages and packs cannot drift. Wording is never edited here, with one
 * exception, FIXES below: a hard-wrap artefact in the French Philosophy intro.
 *
 * The two index pages (INDEX below) are NEW, UNAPPROVED copy. After building, run node scripts/build-markdown.mjs
 * for the Markdown twins (sitemap-know.xml is in its SITEMAPS list).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const ORIGIN = 'https://www.getreps.io';
export const PACKS_FILE = 'work/topic-starter-packs-261204/packs.json';
export const PACKS_SHA256 = 'b76b5452d2b3bf0f3e0f954ff3de0ceb9e157427133f743b267d7401a6ab3cef';
export const LASTMOD = '2026-12-06';
// Pages whose text changed after LASTMOD (arts: rewritten Arts pack, live in the app 2026-12-18).
export const LASTMOD_BY_SLUG = { arts: '2026-12-18' };
const lastmodOf = (slug) => LASTMOD_BY_SLUG[slug] ?? LASTMOD;
const APP_STORE = 'https://apps.apple.com/app/id6759216018';
// Rendered text that differs from packs.json on purpose (documented in the file header).
export const FIXES = [['quelques- unes', 'quelques-unes']];
export const fix = (s) => FIXES.reduce((t, [from, to]) => t.split(from).join(to), s);

const LANG = {
  en: {
    base: '/know', locale: 'en_GB', eyebrow: 'Know', get: 'Get the app', home: 'Home', allTopics: 'All topics',
    readMore: 'Read more:', other: 'Français', otherName: 'Lire en français', ideas: 'ideas', crumb: 'Know',
  },
  fr: {
    base: '/fr/savoir', locale: 'fr_FR', eyebrow: 'Savoir', get: "Obtenir l'app", home: 'Accueil', allTopics: 'Tous les sujets',
    readMore: 'Pour aller plus loin :', other: 'English', otherName: 'Read in English', ideas: 'idées', crumb: 'Savoir',
  },
};

// NEW, UNAPPROVED copy (Mike has not seen it before the preview): the two index pages.
export const INDEX = {
  en: {
    title: 'Ten ideas worth knowing, on 15 topics | REPS',
    h1: 'Ten ideas worth knowing, on 15 topics',
    description: 'Fifteen topics, ten ideas each: business, health, science, history and more, explained in plain English with a link to read more.',
    intro: 'Pick a topic and get ten ideas everyone should know. Each one is explained in plain English, with a link to read more. Most take about a minute.',
  },
  fr: {
    title: 'Dix idées à connaître, dans 15 domaines | REPS',
    h1: 'Dix idées à connaître, dans 15 domaines',
    description: 'Quinze sujets, dix idées chacun : entreprise, santé, sciences, histoire et plus encore, expliquées simplement avec un lien pour aller plus loin.',
    intro: 'Choisissez un sujet et découvrez dix idées à connaître. Chacune est expliquée simplement, avec un lien pour aller plus loin. La plupart se lisent en une minute environ.',
  },
};

// ------------------------------------------------------------------------------------------------ data

export function loadPacks() {
  const raw = Buffer.from(readFileSync(join(ROOT, PACKS_FILE), 'utf8').replace(/\r\n/g, '\n'), 'utf8'); // git on Windows may check out CRLF
  const sha = createHash('sha256').update(raw).digest('hex');
  if (sha !== PACKS_SHA256) {
    throw new Error(`${PACKS_FILE} sha256 is ${sha}, expected ${PACKS_SHA256}. The vendored copy must equal the approved file; re-vendor it and update the pin deliberately.`);
  }
  const { packs } = JSON.parse(raw.toString('utf8'));
  const topics = [];
  for (const en of packs.filter((p) => p.language === 'en')) {
    const fr = packs.find((p) => p.language === 'fr' && p.topic === en.topic);
    if (!fr) throw new Error(`no French pack for topic ${en.topic}`);
    for (const p of [en, fr]) {
      if (p.page.paragraphs.length !== 10 || p.ideas.length !== 10) throw new Error(`${p.slug}: expected 10 paragraphs and 10 ideas`);
      p.page.paragraphs.forEach((q, i) => {
        if (q.number !== p.ideas[i].number || !/^https:\/\//.test(p.ideas[i].read_more_url)) throw new Error(`${p.slug}: paragraph ${i + 1} and idea disagree`);
      });
      if (p.page_url !== `getreps.io${LANG[p.language].base}/${p.slug}`) throw new Error(`${p.slug}: unexpected page_url ${p.page_url}`);
    }
    topics.push({ en, fr });
  }
  if (topics.length !== 15) throw new Error(`expected 15 topics, got ${topics.length}`);
  return topics;
}

export const urlOf = (lang, slug) => `${ORIGIN}${LANG[lang].base}${slug ? `/${slug}` : ''}`;
export const frTopicName = (fr) => fr.page.title.replace(/ : 10 (?:idées|choses) à connaître \| REPS$/, '');
export const enTopicName = (en) => en.topic;
const bare = (title) => title.replace(/ \| REPS$/, '');

// ------------------------------------------------------------------------------------------------ rendering

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const json = (o) => JSON.stringify(o, null, 2).replace(/</g, '\\u003c');

/** "Lead. **Bold:** rest. [Button label]" -> parts, so the closing renders as bold + a button link. */
export function closingParts(text) {
  const m = /^(.*?)\*\*(.+?)\*\*(.*?)\s*\[([^\]]+)\]$/.exec(text);
  if (!m) throw new Error(`unexpected closing line shape: ${text}`);
  return { lead: m[1], bold: m[2], rest: m[3], button: m[4] };
}

let posthogCache;
function posthogBlock() {
  if (!posthogCache) {
    const src = readFileSync(join(ROOT, 'compare/index.html'), 'utf8').replace(/\r\n/g, '\n');
    const m = /<!-- PostHog[\s\S]*?<\/script>/.exec(src);
    if (!m) throw new Error('could not find the PostHog block in compare/index.html');
    posthogCache = m[0];
  }
  return posthogCache;
}

const CSS = `
      :root { --cream:#fffaf7; --coral:#ff6b6b; --peach:#ff8e53; --ink:#211a14; --body:rgba(33,26,20,.78); --muted:rgba(33,26,20,.55); --hairline:rgba(33,26,20,.09);
        --display:"Space Grotesk",system-ui,-apple-system,sans-serif; --sans:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; --serif:Lora,Georgia,serif; }
      *,*::before,*::after { box-sizing:border-box; margin:0; padding:0; }
      html,body { background:var(--cream); }
      body { color:var(--body); font-family:var(--sans); -webkit-font-smoothing:antialiased; line-height:1.55; overflow-x:hidden; }
      a { color:inherit; }
      nav { position:sticky; top:0; z-index:200; background:var(--cream); border-bottom:1px solid var(--hairline); padding:14px 24px; }
      .nav-inner { max-width:1120px; margin:0 auto; display:flex; align-items:center; justify-content:space-between; }
      .wordmark { display:flex; align-items:center; gap:8px; text-decoration:none; font-family:var(--display); font-weight:700; font-size:18px; letter-spacing:.04em; color:var(--ink); }
      .wordmark img { width:26px; height:26px; border-radius:6px; }
      .nav-cta, .store-cta { font-weight:600; color:#fff; text-decoration:none; display:inline-block; background:linear-gradient(135deg,var(--coral),var(--peach)); border-radius:999px; }
      .nav-cta { font-size:14px; padding:9px 20px; }
      .store-cta { font-size:16px; padding:13px 26px; margin-top:14px; }
      .wrap { max-width:720px; margin:0 auto; padding:48px 24px 40px; }
      .eyebrow { display:inline-block; font-family:var(--display); font-weight:600; font-size:12px; letter-spacing:.14em; text-transform:uppercase; color:var(--coral); background:rgba(255,107,107,.08); border:1px solid rgba(255,107,107,.18); border-radius:999px; padding:4px 12px; margin-bottom:18px; text-decoration:none; }
      h1 { font-family:var(--display); font-size:clamp(30px,5vw,44px); line-height:1.12; color:var(--ink); margin-bottom:18px; }
      h2 { font-family:var(--display); font-size:22px; line-height:1.25; color:var(--ink); margin-bottom:8px; }
      .intro { font-family:var(--serif); font-size:19px; line-height:1.65; color:var(--ink); margin-bottom:32px; }
      ol.ideas { list-style:none; counter-reset:idea; }
      ol.ideas > li { counter-increment:idea; padding:26px 0; border-top:1px solid var(--hairline); }
      ol.ideas > li h2::before { content:counter(idea) ". "; color:var(--coral); }
      ol.ideas p { font-family:var(--serif); font-size:17px; line-height:1.7; }
      .more { font-family:var(--sans); font-size:14px; color:var(--muted); margin-top:10px; }
      .more a { color:var(--coral); }
      .cta { margin-top:28px; padding:28px; border-radius:20px; background:#fff; border:1px solid var(--hairline); }
      .cta p { font-family:var(--serif); font-size:18px; color:var(--ink); }
      .meta-links { display:flex; gap:18px; flex-wrap:wrap; margin-top:28px; font-size:14px; }
      .meta-links a { color:var(--muted); }
      ul.topics { list-style:none; display:grid; gap:12px; }
      ul.topics a { display:block; padding:16px 18px; border:1px solid var(--hairline); border-radius:14px; text-decoration:none; background:#fff; }
      ul.topics strong { display:block; font-family:var(--display); font-size:18px; color:var(--ink); }
      ul.topics span { font-size:14px; color:var(--muted); }
      footer { text-align:center; padding:32px 24px 48px; font-size:13px; color:var(--muted); }
      footer .motto { display:block; font-family:var(--display); font-weight:600; color:var(--ink); margin-bottom:6px; }
`;

function shell({ lang, title, description, path, pair, ogType, jsonld, body, lpVariant }) {
  const L = LANG[lang];
  const other = lang === 'en' ? 'fr' : 'en';
  const url = `${ORIGIN}${path}`;
  const fonts = 'https://fonts.googleapis.com/css2?family=Lora:wght@400;500&family=Space+Grotesk:wght@500;600;700&display=swap';
  const alt = [[lang, url], [other, `${ORIGIN}${pair}`]].sort(([a], [b]) => (a === 'en' ? -1 : b === 'en' ? 1 : 0));
  const enUrl = alt.find(([l]) => l === 'en')[1];
  return `<!doctype html>
<!-- Generated by scripts/build-know.mjs from ${PACKS_FILE}. Do not edit by hand: edit the generator or the pack file, then re-run it. -->
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${url}" />
${alt.map(([l, u]) => `    <link rel="alternate" hreflang="${l}" href="${u}" />`).join('\n')}
    <link rel="alternate" hreflang="x-default" href="${enUrl}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:locale" content="${L.locale}" />
    <meta property="og:image" content="${ORIGIN}/og-card-v3.png?v=2" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content="${ORIGIN}/og-card-v3.png?v=2" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="${fonts}" rel="stylesheet" media="print" onload="this.media='all'" />
    <noscript><link href="${fonts}" rel="stylesheet" /></noscript>
    <script type="application/ld+json">
${json({ '@context': 'https://schema.org', '@type': 'Organization', '@id': `${ORIGIN}/#organization`, name: 'REPS', url: `${ORIGIN}/`, logo: `${ORIGIN}/logo.png`, sameAs: [APP_STORE] })}
    </script>
    <script type="application/ld+json">
${json(jsonld)}
    </script>
    <style>${CSS}    </style>
  </head>
  <body>
    <nav>
      <div class="nav-inner">
        <a class="wordmark" href="/">
          <img src="/product/assets/app-icon.png" alt="REPS" width="26" height="26" />
          REPS
        </a>
        <a class="nav-cta" href="${APP_STORE}">${L.get}</a>
      </div>
    </nav>

    <main class="wrap">
${body}
      <div class="meta-links">
        <a href="${pair}" hreflang="${other}" lang="${other}">${L.otherName}</a>
      </div>
    </main>

    <footer>
      <span class="motto">Save. Play. Remember.</span>
      REPS · <a href="/facts">Facts</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a>
    </footer>

${posthogBlock().replace(/lp_variant: "[^"]*"/, `lp_variant: "${lpVariant}"`)}
  </body>
</html>
`;
}

function crumbs(lang, name, path) {
  const L = LANG[lang];
  const items = [[L.home, `${ORIGIN}/`], [L.crumb, urlOf(lang)]];
  if (name) items.push([name, `${ORIGIN}${path}`]);
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: u })) };
}

function topicPage(lang, pack, pairPack) {
  const L = LANG[lang];
  const p = pack.page;
  const path = `${L.base}/${pack.slug}`;
  const pairPath = `${LANG[lang === 'en' ? 'fr' : 'en'].base}/${pairPack.slug}`;
  const c = closingParts(fix(p.closing));
  const h1 = bare(fix(p.title));
  const items = p.paragraphs.map((q, i) => `        <li>
          <h2>${esc(fix(q.title))}</h2>
          <p>${esc(fix(q.text))}</p>
          <p class="more">${L.readMore} <a href="${esc(pack.ideas[i].read_more_url)}" rel="noopener">${esc(fix(q.read_more_label))}</a></p>
        </li>`).join('\n');
  const body = `      <a class="eyebrow" href="${L.base}">${L.eyebrow}</a>
      <h1>${esc(h1)}</h1>
      <p class="intro">${esc(fix(p.intro))}</p>
      <ol class="ideas">
${items}
      </ol>
      <section class="cta">
        <p>${esc(c.lead)}<strong>${esc(c.bold)}</strong>${esc(c.rest)}</p>
        <a class="store-cta" href="${APP_STORE}">${esc(c.button)}</a>
      </section>
      <div class="meta-links"><a href="${L.base}">${L.allTopics}</a></div>`;
  const jsonld = [{
    '@context': 'https://schema.org', '@type': 'Article', '@id': `${ORIGIN}${path}#article`, headline: h1, description: fix(p.meta_description),
    inLanguage: lang, datePublished: LASTMOD, dateModified: lastmodOf(pack.slug), author: { '@id': `${ORIGIN}/#organization` }, publisher: { '@id': `${ORIGIN}/#organization` },
    mainEntityOfPage: `${ORIGIN}${path}`, image: `${ORIGIN}/og-card-v3.png`,
  }, crumbs(lang, h1, path)];
  return shell({ lang, title: fix(p.title), description: fix(p.meta_description), path, pair: pairPath, ogType: 'article', jsonld: { '@graph': jsonld.map(({ '@context': _c, ...r }) => r), '@context': 'https://schema.org' }, body, lpVariant: `know_${lang}_${pack.slug}` });
}

function indexPage(lang, topics) {
  const L = LANG[lang];
  const I = INDEX[lang];
  const cards = topics.map((t) => {
    const pack = t[lang];
    const name = lang === 'en' ? enTopicName(pack) : frTopicName(pack);
    return `        <li><a href="${L.base}/${pack.slug}"><strong>${esc(name)}</strong><span>${esc(fix(pack.page.meta_description))}</span></a></li>`;
  }).join('\n');
  const body = `      <span class="eyebrow">${L.eyebrow}</span>
      <h1>${esc(I.h1)}</h1>
      <p class="intro">${esc(I.intro)}</p>
      <ul class="topics">
${cards}
      </ul>`;
  const other = lang === 'en' ? 'fr' : 'en';
  return shell({ lang, title: I.title, description: I.description, path: L.base, pair: LANG[other].base, ogType: 'website', jsonld: crumbs(lang), body, lpVariant: `know_${lang}_index` });
}

function sitemap(files) {
  const rows = files.map((f) => `  <url>
    <loc>${f.url}</loc>
    <lastmod>${f.lastmod ?? LASTMOD}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>${f.index ? '0.8' : '0.7'}</priority>
  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- REPS sitemap: the /know (English) and /fr/savoir (French) topic pages. Generated by scripts/build-know.mjs. Listed from sitemap.xml (the index). -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows}
</urlset>
`;
}

/** { 'know/business.html': '<html…', …, 'sitemap-know.xml': '…' } for all 32 pages + the sitemap. */
export function build() {
  const topics = loadPacks();
  const out = {};
  const urls = [];
  for (const lang of ['en', 'fr']) {
    const base = LANG[lang].base.slice(1);
    out[`${base}/index.html`] = indexPage(lang, topics);
    urls.push({ url: urlOf(lang), index: true });
    for (const t of topics) {
      const pack = t[lang];
      out[`${base}/${pack.slug}.html`] = topicPage(lang, pack, t[lang === 'en' ? 'fr' : 'en']);
      urls.push({ url: urlOf(lang, pack.slug), lastmod: lastmodOf(pack.slug) });
    }
  }
  out['sitemap-know.xml'] = sitemap(urls);
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = build();
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [rel, content] of Object.entries(files)) {
    const file = join(ROOT, rel);
    const current = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
    if (current === content) continue;
    stale++;
    if (check) { console.error(`stale: ${rel}`); continue; }
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  if (check && stale) { console.error('run: node scripts/build-know.mjs'); process.exit(1); }
  console.log(check ? `${Object.keys(files).length} files up to date` : `wrote ${stale} of ${Object.keys(files).length} files`);
}

// pages.css paints links with `.doc a, .ask a`. That outranks a page's own single-class rule
// (`.home-link { color }`), which then does nothing and the link turns red. PMF_PAGE_ROOT lets
// the check run against another copy of the site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = process.env.PMF_PAGE_ROOT || new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

test('no page sets a link colour that pages.css silently overrides', () => {
  const dead = [];
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.html') || /(^|[\\/])(node_modules|\.)/.test(file)) continue;
    const html = readFileSync(`${root}/${file}`, 'utf8');
    if (!/href="\/pages\.css"/.test(html) || !/class="(?:[^"]* )?(?:ask|doc)[ "]/.test(html)) continue;
    const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? '';
    for (const [, classes] of main.matchAll(/<a\b[^>]*?\bclass="([^"]+)"/g)) {
      for (const name of classes.split(/\s+/)) {
        const rule = new RegExp(`(?:^|[}{,])\\s*\\.${name}(?::hover)?\\s*(?:,[^{}]*)?\\{[^}]*(?<![-\\w])color\\s*:`);
        if (rule.test(css)) dead.push(`${file}: .${name}`);
      }
    }
  }
  assert.deepEqual(dead, []);
});

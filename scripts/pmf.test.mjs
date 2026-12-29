import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../pmf.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const settle = () => new Promise(resolve => setTimeout(resolve, 5));
const OK = { ok: true, status: 200, json: async () => ({ ok: true }) };

function open({ search = '?t=tok&q1=very_disappointed', state = null, visibility = 'visible', respond = () => OK } = {}) {
  const calls = [];
  const node = (hidden = false) => ({ hidden, value: '', textContent: '', on: {}, addEventListener(event, fn) { this.on[event] = fn; } });
  const elements = Object.fromEntries(
    ['form-view', 'done-view', 'invalid-view', 'pmf-form', 'submit-btn', 'error-msg', 'who', 'benefit', 'improve']
      .map(id => [id, node(['done-view', 'invalid-view', 'error-msg'].includes(id))]),
  );
  const radios = ['very_disappointed', 'somewhat_disappointed', 'not_disappointed'].map(value => ({ value, checked: false }));
  const form = elements['pmf-form'];
  form.querySelector = selector => selector.includes(':checked')
    ? radios.find(radio => radio.checked) ?? null
    : radios.find(radio => selector.includes(`"${radio.value}"`)) ?? null;
  const history = { state, replaceState(next) { this.state = next; } };
  const document = { ...node(), visibilityState: visibility, getElementById: id => elements[id] };
  vm.runInNewContext(script, {
    window: { location: { search }, history }, document, URLSearchParams,
    fetch: async (_url, options) => { calls.push(JSON.parse(options.body)); return respond(calls.length); },
  });
  return {
    calls, elements, history, document,
    checked: () => radios.find(radio => radio.checked)?.value,
    choose(value) {
      for (const radio of radios) radio.checked = radio.value === value;
      form.on.change({ target: { name: 'q1', value } });
    },
    save() { form.on.submit({ preventDefault() {} }); },
  };
}

test('opening from the e-mail stores the choice once and does not claim a saved answer', async () => {
  const page = open();
  await settle();
  assert.deepEqual(page.calls, [{ t: 'tok', q1: 'very_disappointed' }]);
  assert.equal(page.elements['done-view'].hidden, true);
  assert.equal(page.elements['error-msg'].hidden, true);
});

test('no token or no valid choice stores nothing', async () => {
  for (const search of ['?q1=very_disappointed', '?t=tok', '?t=tok&q1=nonsense']) {
    const page = open({ search });
    await settle();
    assert.equal(page.calls.length, 0, search);
  }
});

test('a page loaded in the background stores only once someone sees it', async () => {
  const page = open({ visibility: 'hidden' });
  await settle();
  assert.equal(page.calls.length, 0);
  page.document.on.visibilitychange();
  await settle();
  assert.equal(page.calls.length, 1);
});

test('a reload keeps the later choice and does not send the e-mail one again', async () => {
  const first = open();
  await settle();
  first.choose('not_disappointed');
  await settle();
  assert.equal(first.calls.at(-1).q1, 'not_disappointed');
  const reloaded = open({ state: first.history.state });
  await settle();
  assert.equal(reloaded.calls.length, 0);
  assert.equal(reloaded.checked(), 'not_disappointed');
});

test('a blank Save carries answers, a tap does not, and Save does not wait for the tap', async () => {
  const page = open({ respond: n => n === 1 ? new Promise(() => {}) : OK }); // the tap never gets a reply
  await settle();
  page.save();
  await settle();
  assert.deepEqual(page.calls, [
    { t: 'tok', q1: 'very_disappointed' },
    { t: 'tok', q1: 'very_disappointed', answers: { who: '', benefit: '', improve: '' } },
  ]);
  assert.equal(page.elements['done-view'].hidden, false);
});

test('the three optional boxes, in order, reach the server under its keys', async () => {
  const labels = [...html.matchAll(/for="(\w+)">([^<]+)<span class="opt">\(optional\)/g)].map(([, id, text]) => [id, text]);
  assert.deepEqual(labels, [
    ['who', 'What type of people do you think would most benefit from REPS?'],
    ['benefit', 'What is the main benefit you get from REPS?'],
    ['improve', 'What would make REPS better for you?'],
  ]);
  const page = open();
  await settle();
  for (const [id] of labels) page.elements[id].value = ` ${id} words `;
  page.save();
  await settle();
  assert.deepEqual(page.calls.at(-1).answers, { who: 'who words', benefit: 'benefit words', improve: 'improve words' });
});

test('a choice that cannot be stored stays silent and Save still works', async () => {
  const page = open({ respond: n => { if (n === 1) throw new Error('offline'); return OK; } });
  await settle();
  assert.equal(page.elements['error-msg'].hidden, true);
  page.save();
  await settle();
  assert.equal(page.calls.length, 2);
  assert.equal(page.elements['done-view'].hidden, false);
});

test('switching back and forth leaves room for Save under the server limit', async () => {
  const page = open();
  for (let i = 0; i < 12; i++) {
    page.choose(i % 2 ? 'very_disappointed' : 'not_disappointed');
    await settle();
  }
  assert.equal(page.calls.length, 5);
});

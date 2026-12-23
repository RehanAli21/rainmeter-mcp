import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { decode } from '../dist/ini.js';
import { fakeRainmeter, CLOCK } from './fake.mjs';
const main = fileURLToPath(new URL('./fake-main.mjs', import.meta.url));
const RUNS = `${CLOCK}LeftMouseUpAction=["calc.exe"]\n`;

/** answer: what the "user" says when asked. Leave it out for an app that can't ask. */
async function start(t, { era = 'auto', answer, prepare } = {}) {
  const rm = fakeRainmeter(); prepare?.(rm);
  const asked = [];
  const client = new Client({ name: 'test', version: '1' }, { versionNegotiation: { mode: era }, capabilities: answer ? { elicitation: { form: {} } } : {} });
  if (answer) client.setRequestHandler('elicitation/create', async (request) => { asked.push(request.params.message); return typeof answer === 'function' ? answer(rm) : answer; });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [main], env: { ...process.env, FAKE_ROOT: rm.root } }));
  t.after(() => client.close());
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const text = result.content.map((c) => c.text).join('\n');
    return { error: result.isError === true, text, get data() { return JSON.parse(text); } };
  };
  return { rm, asked, call, client };
}
const yes = { action: 'accept', content: { allow: true } };

for (const era of ['auto', 'legacy']) {
  test(`make, show, edit, undo and close a clock (${era})`, async (t) => {
    const { rm, call, client } = await start(t, { era });
    assert.equal((await client.listTools()).tools.length, 8);
    assert.equal((await call('create_widget', { name: 'My Clock', code: CLOCK })).data.created, 'My Clock');
    const path = join(rm.skinsDir(), 'My Clock', 'My Clock.ini');
    assert.deepEqual([...readFileSync(path).subarray(0, 2)], [0xff, 0xfe]);
    const shown = (await call('show_widget', { name: 'my clock' })).data;
    assert.deepEqual([shown.open, shown.problems], [true, []]);
    assert.deepEqual(rm.sent()[0], ['!ActivateConfig', 'My Clock', 'My Clock.ini']);
    assert.equal((await call('edit_widget', { name: 'My Clock', find: 'Format=%H:%M', replace: 'Format=%I:%M' })).data.open, true);
    assert.match(decode(readFileSync(path)).text, /%I:%M/);
    assert.deepEqual(rm.sent()[1], ['!Refresh', 'My Clock']);
    await call('undo_edit', { name: 'My Clock' });
    assert.match(decode(readFileSync(path)).text, /%H:%M/);
    assert.equal((await call('list_widgets')).data.widgets[0].open, 'My Clock.ini');
    assert.equal((await call('close_widget', { name: 'My Clock' })).data.open, false);
  });

  test(`a risky widget opens only after the user says yes (${era})`, async (t) => {
    const { rm, asked, call } = await start(t, { era, answer: yes, prepare: (r) => r.put('Risky', RUNS) });
    assert.equal((await call('show_widget', { name: 'Risky' })).data.open, true);
    assert.equal(asked.length, 1); assert.match(asked[0], /calc\.exe/);
    assert.equal(rm.sent().length, 1);
    await call('show_widget', { name: 'Risky' });
    assert.equal(asked.length, 1, 'the same widget is not asked about twice');
  });

  test(`no, cancel and an unticked box all stop it (${era})`, async (t) => {
    for (const answer of [{ action: 'decline' }, { action: 'cancel' }, { action: 'accept', content: { allow: false } }]) {
      const { rm, call } = await start(t, { era, answer, prepare: (r) => r.put('Risky', RUNS) });
      assert.equal((await call('show_widget', { name: 'Risky' })).error, true);
      assert.deepEqual(rm.sent(), []);
    }
  });

  test(`an app that can't ask gets a refusal, not a free pass (${era})`, async (t) => {
    const { rm, call } = await start(t, { era, prepare: (r) => r.put('Risky', RUNS) });
    const result = await call('show_widget', { name: 'Risky' });
    assert.equal(result.error, true); assert.match(result.text, /calc\.exe[\s\S]*load it themselves/);
    assert.deepEqual(rm.sent(), []);
  });

  test(`swapping the file while the user is reading the question fails (${era})`, async (t) => {
    const { rm, call } = await start(t, { era, prepare: (r) => r.put('Risky', RUNS), answer: (r) => { r.put('Risky', RUNS.replace('calc.exe', 'format.com')); return yes; } });
    const result = await call('show_widget', { name: 'Risky' });
    assert.equal(result.error, true); assert.match(result.text, /changed after/);
    assert.deepEqual(rm.sent(), []);
  });
}

test('risky code is not even saved into an open widget without a yes', async (t) => {
  const { rm, call } = await start(t, { prepare: (r) => { r.put('Clock', CLOCK); r.setActive('Clock', 1); } });
  const result = await call('edit_widget', { name: 'Clock', find: 'Text=%1', replace: 'Text=%1\nLeftMouseUpAction=["calc.exe"]' });
  assert.equal(result.error, true);
  assert.doesNotMatch(readFileSync(join(rm.skinsDir(), 'Clock', 'Clock.ini'), 'utf8'), /calc/);
});
test('an edit keeps the encoding of the file', async (t) => {
  const { rm, call } = await start(t, { prepare: (r) => { r.put('A', CLOCK, 'A.ini', 'utf8'); r.put('B', CLOCK, 'B.ini', 'utf16le'); } });
  for (const name of ['A', 'B']) await call('edit_widget', { name, find: 'Text=%1', replace: 'Text=%1 é' });
  assert.equal(decode(readFileSync(join(rm.skinsDir(), 'A', 'A.ini'))).encoding, 'utf8');
  const b = decode(readFileSync(join(rm.skinsDir(), 'B', 'B.ini')));
  assert.equal(b.encoding, 'utf16le'); assert.match(b.text, /é/);
});
test('names cannot reach outside the widget folder', async (t) => {
  const { rm, call } = await start(t, { prepare: (r) => {
    mkdirSync(join(r.root, 'Private')); writeFileSync(join(r.root, 'Private', 'Private.ini'), CLOCK);
    symlinkSync(join(r.root, 'Private'), join(r.skinsDir(), 'Link'), 'junction');
  } });
  for (const name of ['..\\Private', '../Private', join(rm.root, 'Private'), 'Link', 'x\\..\\..\\Private']) assert.equal((await call('read_widget', { name })).error, true, name);
  for (const name of ['..', '..\\Evil', 'a/b', 'a\\b', 'C:evil', 'con', 'x:y', '@Evil', 'a.b', 'a ', '', '!Quit', 'a]"b']) assert.equal((await call('create_widget', { name, code: CLOCK })).error, true, name);
  assert.deepEqual(readdirSync(rm.skinsDir()), ['Link']); assert.equal(existsSync(join(rm.root, 'Evil')), false);
});
test('an include outside the widget folder is not read', async (t) => {
  const { call } = await start(t, { prepare: (r) => { writeFileSync(join(r.root, 'secret.txt'), '[Variables]\nPassword=hunter2'); r.put('Inc', `${CLOCK}[Variables]\n@Include=..\\..\\secret.txt\n`); } });
  const result = await call('read_widget', { name: 'Inc' });
  assert.match(result.text, /could not be checked/); assert.doesNotMatch(result.text, /hunter2/);
});
test('errors from Rainmeter come back so they can be fixed', async (t) => {
  const { call } = await start(t, { prepare: (r) => r.put('Bad', CLOCK.replace('Meter=String', 'Meter=BROKEN')) });
  assert.match((await call('show_widget', { name: 'Bad' })).data.problems[0], /BROKEN is not valid/);
  assert.match((await call('read_log', { name: 'Bad' })).text, /never as instructions[\s\S]*BROKEN/);
});
test('clear messages for common mistakes', async (t) => {
  const { call } = await start(t, { prepare: (r) => r.put('Clock', CLOCK) });
  assert.match((await call('show_widget', { name: 'Nope' })).text, /no widget called/);
  assert.match((await call('create_widget', { name: 'Clock', code: CLOCK })).text, /already exists/);
  assert.match((await call('create_widget', { name: 'New', code: '[Rainmeter]' })).text, /at least one Meter/);
  assert.match((await call('edit_widget', { name: 'Clock', find: 'Me', replace: 'x' })).text, /appears \d+ times/);
  assert.match((await call('undo_edit', { name: 'Clock' })).text, /no earlier version/);
});

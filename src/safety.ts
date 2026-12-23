// The safety check: what could this widget do besides draw on the desktop?
//
// A Rainmeter widget can start programs, run scripts, contact websites and empty the recycle bin.
// So we never ask "does this look bad?". We list what is known to be harmless, and everything
// else needs the user's own OK. An unknown plugin or command is treated as a risk.

import { createHash } from 'node:crypto';
import { parseIni, type Entry } from './ini.js';

export type RiskKind = 'program' | 'script' | 'website' | 'personal-data' | 'system' | 'unchecked';
export interface Risk { kind: RiskKind; where: string; what: string }
export interface Assessment { risks: Risk[]; /** Fingerprint of everything that was read. */ digest: string }

/** Gives back an included file, or null when it can't be read or is outside the Skins folder. */
export type ReadInclude = (path: string) => string | null;

// Measures that only read numbers or short facts for display.
const SAFE_MEASURES = new Set(['calc', 'cpu', 'advancedcpu', 'freediskspace', 'loop', 'memory', 'physicalmemory',
  'swapmemory', 'net', 'netin', 'netout', 'nettotal', 'process', 'string', 'sysinfo', 'time', 'uptime', 'wifistatus',
  'power', 'powerplugin', 'audiolevel', 'usagemonitor', 'perfmon', 'coretemp', 'speedfan', 'speedfanplugin', 'resmon',
  'nowplaying', 'mediakey', 'mouse', 'actiontimer', 'inputtext', 'folderinfo']);

// Measures whose value is always a number or a date, so their text can't smuggle in a command.
const PLAIN_VALUES = new Set(['calc', 'cpu', 'advancedcpu', 'freediskspace', 'loop', 'memory', 'physicalmemory',
  'swapmemory', 'net', 'netin', 'netout', 'nettotal', 'time', 'uptime', 'power', 'powerplugin', 'audiolevel', 'mouse']);

const RISKY_MEASURES: Record<string, [RiskKind, string]> = {
  runcommand: ['program', 'runs a program or command on your PC'],
  script: ['script', 'runs a Lua script, which this check does not read'],
  fileview: ['personal-data', 'lists your files and can open them'],
  quote: ['personal-data', 'reads files from your PC'],
  quoteplugin: ['personal-data', 'reads files from your PC'],
  registry: ['personal-data', 'reads the Windows registry'],
  recyclemanager: ['system', 'can open or empty the recycle bin'],
  windowmessage: ['system', 'sends commands to other programs'],
  windowmessageplugin: ['system', 'sends commands to other programs'],
  dragdrop: ['personal-data', 'receives files you drop on it'],
  ping: ['website', 'contacts another computer'],
  pingplugin: ['website', 'contacts another computer'],
};

// Commands ("bangs") that only change how widgets look or behave on screen.
const withGroup = (names: string[]) => names.flatMap((name) => [name, `${name}group`]);
const SAFE_BANGS = new Set([
  ...withGroup(['showmeter', 'hidemeter', 'togglemeter', 'updatemeter', 'enablemeasure', 'disablemeasure', 'togglemeasure',
    'pausemeasure', 'unpausemeasure', 'togglepausemeasure', 'updatemeasure', 'setvariable', 'setoption', 'update', 'redraw',
    'refresh', 'show', 'hide', 'toggle', 'showfade', 'hidefade', 'togglefade', 'fadeduration', 'settransparency', 'zpos',
    'draggable', 'keeponscreen', 'clickthrough', 'snapedges', 'enablemouseaction', 'disablemouseaction', 'togglemouseaction',
    'clearmouseaction']),
  'movemeter', 'move', 'setwindowposition', 'setanchor', 'delay', 'log', 'commandmeasure', 'skinmenu', 'skincustommenu',
  'traymenu', 'manage', 'about',
]);

const BUILT_IN_VARIABLES = /^(@|current(config|path|file|section|configx|configy|configwidth|configheight)|root(config|configpath)|skinspath|settingspath|programpath|programdrive|pluginspath|addonspath|configeditor|crlf|(p?workarea|p?screenarea|vscreenarea)(x|y|width|height)(@\d+)?)$/i;
const ACTION_KEY = /(action|command)\d*$/i;
// Options that would turn a harmless measure into a risky one if changed while the widget runs.
const RISKY_OPTION = /^(measure|plugin|program|parameter|scriptfile|url|download|downloadfile|playerpath|destaddress|path|regkey|.*(action|command)\d*|actionlist\d*)$/i;
const PROGRAM_FILE = /\.(exe|com|bat|cmd|ps1|vbs|vbe|js|jse|wsf|hta|msi|scr|lnk|pif|reg)\b/i;

export function assess(text: string, readInclude: ReadInclude = () => null): Assessment {
  const risks: Risk[] = [];
  const hash = createHash('sha256').update(text);
  const add = (kind: RiskKind, where: string, what: string) => {
    if (!risks.some((r) => r.kind === kind && r.where === where && r.what === what)) risks.push({ kind, where, what });
  };

  // 1. Read the widget and every file it includes.
  const entries: Entry[] = [];
  const variables = new Map<string, Set<string>>();
  const seen = new Set<string>();
  const first = (name: string): string | undefined => variables.get(name.toLowerCase())?.values().next().value;
  // Variables the widget changes while it runs. We can't know their later value.
  const changing = new Set<string>();
  const LATER = '\u0001';
  const resolve = (value: string, look: (name: string) => string | undefined = first): string => {
    for (let round = 0; round < 10; round++) {
      const next = value
        .replace(/#([^#\s*\[\]]+)#/g, (all, name: string) => look(name) ?? all)
        .replace(/\[#([^\[\]*#]+)\]/g, (all, name: string) => look(name) ?? all);
      if (next === value || next.length > 20_000) break;
      value = next;
    }
    return value;
  };

  const load = (source: string, depth: number) => {
    const found = parseIni(source);
    for (const entry of found) {
      if (entry.section.toLowerCase() !== 'variables') continue;
      const name = entry.key.toLowerCase();
      if (!variables.has(name)) variables.set(name, new Set());
      variables.get(name)!.add(entry.value);
    }
    entries.push(...found);
    for (const entry of found) {
      if (!/^@include/i.test(entry.key)) continue;
      const path = resolve(entry.value);
      if (seen.has(path.toLowerCase())) continue;
      seen.add(path.toLowerCase());
      const included = depth < 5 && seen.size <= 50 ? readInclude(path) : null;
      if (included === null) { add('unchecked', entry.section, `uses another file that could not be checked: ${path}`); continue; }
      hash.update('\0').update(path).update('\0').update(included);
      load(included, depth + 1);
    }
  };
  load(text, 0);

  // 2. What kind of measure is each section?
  const measureOf = new Map<string, string>();
  for (const { section, key, value } of entries) {
    const name = section.toLowerCase();
    if (/^measure$/i.test(key)) {
      const type = resolve(value).trim().toLowerCase();
      if (type !== 'plugin') measureOf.set(name, type);
      else if (!measureOf.has(name)) measureOf.set(name, 'plugin');
    }
  }
  for (const { section, key, value } of entries) {
    if (!/^plugin$/i.test(key)) continue;
    const type = resolve(value).trim().toLowerCase().split(/[\\/]/).pop()!.replace(/\.dll$/, '');
    const now = measureOf.get(section.toLowerCase());
    if (now === undefined || now === 'plugin') measureOf.set(section.toLowerCase(), type);
  }

  // 3. Check the measures, line by line so a repeated option can't hide.
  for (const { section, key, value } of entries) {
    const isType = /^(measure|plugin)$/i.test(key);
    if (!isType) continue;
    const type = resolve(value).trim().toLowerCase().split(/[\\/]/).pop()!.replace(/\.dll$/, '');
    if (type === 'plugin' || type === 'webparser' || SAFE_MEASURES.has(type)) continue;
    const known = RISKY_MEASURES[type];
    if (known) add(known[0], section, known[1]);
    else add('program', section, `uses an add-on this check does not know: ${type || '(empty)'}`);
  }

  // 4. Check every option.
  for (const { value } of entries)
    for (const [, name] of resolve(value).matchAll(/!(?:rainmeter)?setvariable(?:group)?\s+"*([^\s"\]]+)/gi)) changing.add(name!.toLowerCase());
  const checkAction = (where: string, raw: string) => {
    for (const [, name] of raw.matchAll(/#([^#\s*\[\]]+)#|\[#([^\[\]*#]+)\]/g)) {
      const values = name && variables.get(name.toLowerCase());
      if (values && values.size > 1) add('unchecked', where, `uses "${name}", which is set more than once`);
    }
    for (const command of splitAction(resolve(raw))) checkCommand(where, command);
    if (!changing.size) return;
    // Look again, with a marker in place of everything that can change later. A marker may be
    // a colour or a size, but never the command itself or the option that is being changed.
    for (const command of splitAction(resolve(raw, (name) => (changing.has(name.toLowerCase()) ? LATER : first(name))))) {
      const words = command.startsWith('!') ? splitWords(command) : [command];
      const checked = /^!setoption/i.test(words[0] ?? '') ? 3 : /^!setvariable/i.test(words[0] ?? '') ? 2 : 1;
      if (words.slice(0, checked).some((word) => word.includes(LATER))) add('unchecked', where, 'an action depends on a variable that changes while the widget is running');
    }
  };

  const checkCommand = (where: string, command: string) => {
    if (!command) return;
    const unresolved = [...command.matchAll(/#([^#\s*\[\]]+)#|\[#([^\[\]*#]+)\]/g)].map((m) => m[1] ?? m[2]!)
      .filter((name) => !BUILT_IN_VARIABLES.test(name));
    if (unresolved.length) add('unchecked', where, `an action uses "${unresolved[0]}", which is not defined in the widget`);
    for (const match of command.matchAll(/\[&?([^\[\]#\\*!"&][^\[\]:]*)(:[^\[\]]*)?\]/g)) {
      const type = measureOf.get(match[1]!.trim().toLowerCase());
      if (type && !PLAIN_VALUES.has(type)) add('unchecked', where, `an action uses live text from [${match[1]}], which could contain a command`);
      if (!type) add('unchecked', where, `an action contains [${match[1]}], which could not be checked`);
    }
    // Whatever brackets are left are not simple references. Rainmeter may read them as a second command
    // ('[!Log "["]["calc.exe"]' does exactly that), so they are never ignored.
    if (/[\[\]]/.test(command.replace(/\[[&#]?[^\[\]"!]+\]/g, ''))) add('unchecked', where, `an action has brackets that could hide another command: ${command}`);
    if (!command.startsWith('!')) {
      if (/^play(loop|stop)?(\s|$)/i.test(command)) return; // plays a sound file
      const target = command.replace(/^"+|"+$/g, '');
      if (/^https?:\/\//i.test(target)) add('website', where, `opens a website: ${target}`);
      else add('program', where, `starts a program or opens a file: ${target}`);
      return;
    }
    const words = splitWords(command.slice(1));
    const bang = (words[0] ?? '').toLowerCase().replace(/^rainmeter/, '');
    const own = /^(#currentconfig#)?$/i.test(words[1] ?? '');
    if (bang === 'deactivateconfig' && own) return;
    if (!SAFE_BANGS.has(bang)) { add(...describeBang(bang, where)); return; }
    if ((bang === 'setoption' || bang === 'setoptiongroup') && (/^variables$/i.test(words[1] ?? '') || words.slice(1, 4).some((word) => RISKY_OPTION.test(word))))
      add('unchecked', where, 'changes what one of its parts does while it is running');
    if ((bang === 'setvariable' || bang === 'setvariablegroup') && /["\[\]!]|:\/\//.test(words.slice(2).join(' ')))
      add('unchecked', where, 'stores a command in a variable while it is running');
  };

  for (const { section, key, value } of entries) {
    const name = section.toLowerCase();
    if (name === 'metadata') continue;
    const type = measureOf.get(name);
    const where = section;
    const resolved = resolve(value);

    if (type === 'webparser' && /^url$/i.test(key)) checkUrl(where, resolved);
    if (/^download$/i.test(key) && resolved.trim() !== '0') add('website', where, 'downloads a file to your PC');
    if (/^playerpath$/i.test(key)) add('program', where, `can start a music player: ${resolved}`);
    // "\\server\share" makes Windows contact that server, even for a picture.
    const share = /(?:^|["\s=(])\\\\([^\\\s"]+)\\/.exec(resolved);
    if (share && share[1] !== '?' && share[1] !== '.') add('website', where, `contacts another computer: ${share[1]}`);

    const inTimer = type === 'actiontimer' && !/^(measure|plugin|group|updatedivider|dynamicvariables|disabled|paused|ignorewarnings|actionlist\d*)$/i.test(key);
    if (ACTION_KEY.test(key) || inTimer) checkAction(where, value);
    else if (name !== 'variables' && !/^(measure|plugin|text\d*|tooltip.*|contexttitle\d*|@include.*)$/i.test(key) && PROGRAM_FILE.test(resolved) && resolved.includes('['))
      add('program', where, `mentions a program: ${resolved}`);
  }

  function checkUrl(where: string, url: string) {
    const parent = /^\[([^\[\]]+)\]$/.exec(url.trim());
    if (parent && measureOf.get(parent[1]!.toLowerCase()) === 'webparser') return; // reuses a page already loaded
    if (/^file:/i.test(url.trim())) { add('personal-data', where, `reads a file from your PC: ${url}`); return; }
    let host = '';
    try { host = new URL(url.replace(/\[[^\]]*\]/g, 'x')).host; } catch { /* reported below */ }
    if (!host || /^[^/]*\/\/[^/]*[\[#]/.test(url)) add('unchecked', where, `contacts a website whose address could not be checked: ${url}`);
    else add('website', where, `contacts ${host}`);
    if (/\[[^\]]+\]/.test(url)) add('personal-data', where, `sends live information from your PC to ${host || 'that website'}`);
  }

  return { risks, digest: hash.digest('hex') };
}

function describeBang(bang: string, where: string): [RiskKind, string, string] {
  if (/^(activateconfig|toggleconfig|deactivateconfig|loadlayout|skin:.*)/.test(bang)) return ['unchecked', where, 'loads or closes other widgets, which were not checked'];
  if (/^writekeyvalue/.test(bang)) return ['system', where, 'changes settings files on your PC'];
  if (/^execute/.test(bang)) return ['program', where, 'starts a program'];
  if (/^sendkey/.test(bang)) return ['system', where, 'presses keys for you'];
  if (/^setclip/.test(bang)) return ['system', where, 'changes your clipboard'];
  if (/^setwallpaper/.test(bang)) return ['system', where, 'changes your wallpaper'];
  return ['unchecked', where, `uses a command this check does not know: !${bang}`];
}

/** "[!Hide][calc.exe]" becomes ["!Hide", "calc.exe"]. Text outside brackets is returned too, never dropped. */
export function splitAction(value: string): string[] {
  const text = value.trim();
  if (!text.startsWith('[')) return text ? [text] : [];
  const commands: string[] = [];
  let depth = 0, current = '', outside = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    // Quotes are deliberately NOT honoured here: a "]" in a quote then splits too early, and the
    // leftover text is reported. That can only make the check stricter, never blinder.
    if (char === '[') { if (depth++ > 0) current += char; continue; }
    if (char === ']' && depth > 0) {
      if (--depth === 0) { commands.push(current.trim()); current = ''; } else current += char;
      continue;
    }
    if (depth > 0) current += char; else outside += char;
  }
  if (current.trim()) commands.push(current.trim());
  if (outside.trim()) commands.push(outside.trim());
  return commands.filter(Boolean);
}

function splitWords(command: string): string[] {
  return [...command.matchAll(/"""([\s\S]*?)"""|"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? '');
}

/** File text shown to a person: one line, no control or direction-changing characters, not too long. */
export function plain(text: string, max = 140): string {
  const clean = text.replace(/[\p{C}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

export const describeRisks = (risks: Risk[]): string[] => risks.map((r) => `[${plain(r.where, 40)}] ${plain(r.what)}`);

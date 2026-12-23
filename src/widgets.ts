// The widget files. Every path here comes from walking the Skins folder ourselves, never from
// text the AI sent, so "..\..\somewhere" can't reach another folder.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { decode, encode, parseIni } from './ini.js';
import { assess, type Assessment } from './safety.js';
import type { Rainmeter } from './rainmeter.js';

/** A mistake we can explain to the AI in one sentence. */
export class WidgetError extends Error {}

export interface Widget { /** Rainmeter's name: the folder, like "illustro\Clock". */ name: string; dir: string; files: string[] }
const MAX_BYTES = 256 * 1024;
const NEW_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9 _-]{0,46}[A-Za-z0-9])?$/;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

export function listWidgets(rm: Rainmeter): Widget[] {
  const root = rm.skinsDir();
  const found: Widget[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 6 || found.length >= 2000) return;
    let items;
    try { items = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    // Rainmeter numbers a folder's files by name, without caring about capitals.
    const files = items.filter((i) => i.isFile() && /\.ini$/i.test(i.name)).map((i) => i.name)
      .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
    if (files.length && dir !== root) found.push({ name: relative(root, dir).split(sep).join('\\'), dir, files });
    // Links are skipped (isDirectory is false for them), so a link can't lead out of the folder.
    for (const item of items) if (item.isDirectory() && !item.name.startsWith('@')) walk(join(dir, item.name), depth + 1);
  };
  walk(root, 0);
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

export function findWidget(rm: Rainmeter, name: string, file?: string): { widget: Widget; file: string; path: string } {
  const wanted = name.replaceAll('/', '\\').toLowerCase();
  const widget = listWidgets(rm).find((w) => w.name.toLowerCase() === wanted);
  if (!widget) throw new WidgetError(`There is no widget called "${name}". Use list_widgets to see the names.`);
  const chosen = file ? widget.files.find((f) => f.toLowerCase() === file.toLowerCase()) : widget.files[0];
  if (!chosen) throw new WidgetError(`"${widget.name}" has no file "${file}". It has: ${widget.files.join(', ')}`);
  return { widget, file: chosen, path: join(widget.dir, chosen) };
}

export const readWidget = (path: string) => decode(readFileSync(path));

export function checkWidget(rm: Rainmeter, dir: string, text: string): Assessment {
  const root = rm.skinsDir();
  const rootFolder = join(root, relative(root, dir).split(sep)[0] ?? '');
  return assess(text, (raw) => {
    const path = raw.replace(/#@#/g, join(rootFolder, '@Resources') + sep).replace(/#currentpath#/gi, dir + sep)
      .replace(/#rootconfigpath#/gi, rootFolder + sep).replace(/#skinspath#/gi, root + sep).replace(/[\\/]+/g, sep);
    if (/[#\[\]%]/.test(path.slice(root.length))) return null;
    const full = isAbsolute(path) ? resolve(path) : resolve(dir, path);
    try {
      const inside = relative(realpathSync(root), realpathSync(full));
      if (inside.startsWith('..') || isAbsolute(inside) || lstatSync(full).size > MAX_BYTES) return null;
      return decode(readFileSync(full)).text;
    } catch { return null; }
  });
}

export function checkText(text: string) {
  if (text.includes('\0')) throw new WidgetError('The widget contains characters Rainmeter cannot read.');
  if (Buffer.byteLength(text) > MAX_BYTES) throw new WidgetError('The widget is too big (256 KB at most).');
  const entries = parseIni(text);
  if (!/^\s*\[Rainmeter\]/im.test(text)) throw new WidgetError('A widget needs a [Rainmeter] section.');
  if (!entries.some((e) => /^meter$/i.test(e.key))) throw new WidgetError('A widget needs at least one Meter (for example Meter=String), or nothing is drawn.');
}

/** Always makes a NEW folder. Adding a file to an existing one could change which file Rainmeter opens. */
export function createWidget(rm: Rainmeter, name: string, text: string): { name: string; file: string; dir: string } {
  if (!NEW_NAME.test(name) || WINDOWS_RESERVED.test(name))
    throw new WidgetError('Use 1 to 48 letters, numbers, spaces, - or _ for the name, starting and ending with a letter or number.');
  checkText(text);
  const root = rm.skinsDir();
  if (!existsSync(root)) throw new WidgetError(`The Rainmeter widget folder was not found: ${root}. Is Rainmeter installed and started once?`);
  const dir = join(root, name);
  try { mkdirSync(dir); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new WidgetError(`"${name}" already exists. Pick another name, or use edit_widget.`);
    throw error;
  }
  writeFileSync(join(dir, `${name}.ini`), encode(text, 'utf16le'), { flag: 'wx' });
  return { name, file: `${name}.ini`, dir };
}

const backupFolder = (rm: Rainmeter, widget: string, file: string) =>
  join(rm.backupDir, encodeURIComponent(widget.toLowerCase()), encodeURIComponent(file.toLowerCase()));
const backups = (folder: string) => (existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.ini')).sort() : []);

export function saveWidget(rm: Rainmeter, widget: string, file: string, path: string, text: string) {
  const folder = backupFolder(rm, widget, file);
  mkdirSync(folder, { recursive: true });
  const old = backups(folder);
  const next = Number(old.at(-1)?.slice(0, 8) ?? 0) + 1;
  writeFileSync(join(folder, `${String(next).padStart(8, '0')}.ini`), readFileSync(path));
  for (const extra of old.slice(0, Math.max(0, old.length - 19))) rmSync(join(folder, extra)); // keep the last 20
  replaceFile(path, encode(text, readWidget(path).encoding));
}

export function lastBackup(rm: Rainmeter, widget: string, file: string): { path: string; text: string } {
  const folder = backupFolder(rm, widget, file);
  const name = backups(folder).at(-1);
  if (!name) throw new WidgetError('There is no earlier version of this widget to go back to.');
  return { path: join(folder, name), text: readWidget(join(folder, name)).text };
}

export function restoreBackup(backup: string, path: string) {
  replaceFile(path, readFileSync(backup));
  rmSync(backup);
}

/** Writes next to the file and swaps, so Rainmeter never reads a half-written widget. */
function replaceFile(path: string, data: Buffer) {
  const temporary = `${path}.rainmeter-mcp.tmp`;
  writeFileSync(temporary, data);
  renameSync(temporary, path);
}

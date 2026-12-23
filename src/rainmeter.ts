// Finding Rainmeter on the PC and talking to it.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { decode, parseIni } from './ini.js';

const run = promisify(execFile);

export interface Rainmeter {
  readonly settingsDir: string;
  /** Where our own backups go. */
  readonly backupDir: string;
  skinsDir(): string;
  installed(): boolean;
  running(): Promise<boolean>;
  /** Sends one command, for example ["!Refresh", "Clock"]. */
  send(command: string[]): Promise<void>;
}

export function realRainmeter(env = process.env): Rainmeter {
  const settingsDir = env.RAINMETER_SETTINGS ?? join(env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Rainmeter');
  const exe = env.RAINMETER_EXE ?? join(env.ProgramFiles ?? 'C:\\Program Files', 'Rainmeter', 'Rainmeter.exe');
  return {
    settingsDir,
    backupDir: join(homedir(), '.rainmeter-mcp', 'backups'),
    skinsDir: () => env.RAINMETER_SKINS ?? readSkinPath(settingsDir) ?? join(homedir(), 'Documents', 'Rainmeter', 'Skins'),
    installed: () => existsSync(exe),
    async running() {
      const { stdout } = await run('tasklist', ['/FI', 'IMAGENAME eq Rainmeter.exe', '/FO', 'CSV', '/NH'], { windowsHide: true });
      return /rainmeter\.exe/i.test(stdout);
    },
    async send(command) {
      // No shell is involved, so nothing in a widget's name can become a Windows command.
      await run(exe, command, { windowsHide: true, timeout: 10_000 });
    },
  };
}

export function readSettings(settingsDir: string) {
  try { return parseIni(decode(readFileSync(join(settingsDir, 'Rainmeter.ini'))).text); } catch { return []; }
}

function readSkinPath(settingsDir: string): string | undefined {
  return readSettings(settingsDir).find((e) => /^rainmeter$/i.test(e.section) && /^skinpath$/i.test(e.key))?.value || undefined;
}

/** The widgets Rainmeter has open now: name in lower case -> position of the open .ini file (1 = first). */
export function activeWidgets(settingsDir: string): Map<string, number> {
  const active = new Map<string, number>();
  for (const { section, key, value } of readSettings(settingsDir))
    if (/^active$/i.test(key) && Number(value) > 0) active.set(section.toLowerCase(), Number(value));
  return active;
}

export const loggingOn = (settingsDir: string) =>
  readSettings(settingsDir).some((e) => /^rainmeter$/i.test(e.section) && /^logging$/i.test(e.key) && e.value === '1');

export interface LogLine { level: 'error' | 'warning' | 'note' | 'debug'; time: string; source: string; message: string }
const LEVELS = { ERRO: 'error', WARN: 'warning', NOTE: 'note', DBUG: 'debug' } as const;

export function readLog(settingsDir: string): LogLine[] {
  const file = join(settingsDir, 'Rainmeter.log');
  if (!existsSync(file)) return [];
  const lines: LogLine[] = [];
  for (const line of decode(readFileSync(file)).text.split(/\r?\n/)) {
    const match = /^(ERRO|WARN|NOTE|DBUG) \(([^)]*)\)(?: (.*?\.ini(?: - \[[^\]]*\])?))?\s*:? (.*)$/.exec(line);
    if (match) lines.push({ level: LEVELS[match[1] as keyof typeof LEVELS], time: match[2]!, source: match[3] ?? '', message: match[4]! });
  }
  return lines;
}

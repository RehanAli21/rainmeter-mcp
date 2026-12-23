// A stand-in for Rainmeter: same folders and files, and it answers the same commands.
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encode, decode } from '../dist/ini.js';

export function fakeRainmeter(root = mkdtempSync(join(tmpdir(), 'rainmeter-mcp-'))) {
  const settingsDir = join(root, 'settings'), skins = join(root, 'Skins');
  mkdirSync(settingsDir, { recursive: true }); mkdirSync(skins, { recursive: true });
  const ini = join(settingsDir, 'Rainmeter.ini'), log = join(settingsDir, 'Rainmeter.log'), sentFile = join(root, 'sent.jsonl');
  if (!existsSync(ini)) writeFileSync(ini, encode(`[Rainmeter]\nLogging=1\nSkinPath=${skins}\n`, 'utf16le'));
  const setActive = (name, index) => {
    const text = decode(readFileSync(ini)).text.replace(/\r\n/g, '\n');
    const parts = text.split(/\n(?=\[)/).filter((p) => !p.toLowerCase().startsWith(`[${name.toLowerCase()}]`));
    writeFileSync(ini, encode([...parts, `[${name}]\nActive=${index}\n`].join('\n'), 'utf16le'));
  };
  const rm = {
    root, settingsDir, backupDir: join(root, 'backups'), isInstalled: true, isRunning: true,
    skinsDir: () => skins, installed: () => rm.isInstalled, running: async () => rm.isRunning,
    sent: () => (existsSync(sentFile) ? readFileSync(sentFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []),
    put(name, text, file = `${name.split('\\').pop()}.ini`, encoding = 'utf8') {
      const dir = join(skins, ...name.split('\\')); mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, file), encode(text, encoding)); return join(dir, file);
    },
    setActive,
    async send(command) {
      appendFileSync(sentFile, JSON.stringify(command) + '\n');
      const [bang, name, file] = command;
      if (bang === '!DeactivateConfig') return setActive(name, 0);
      if (bang === '!ActivateConfig') setActive(name, 1);
      const path = join(skins, ...name.split('\\'), file ?? `${name.split('\\').pop()}.ini`);
      const lines = [`NOTE (10:00:00.000) ${name}\\x.ini: Refreshing skin`];
      if (existsSync(path) && /BROKEN/.test(decode(readFileSync(path)).text)) lines.push(`ERRO (10:00:00.001) ${name}\\x.ini - [MeterA]: Meter=BROKEN is not valid`);
      appendFileSync(log, lines.join('\r\n') + '\r\n');
    },
  };
  return rm;
}
export const CLOCK = '[Rainmeter]\nUpdate=1000\n\n[MeasureTime]\nMeasure=Time\nFormat=%H:%M\n\n[MeterTime]\nMeter=String\nMeasureName=MeasureTime\nText=%1\n';

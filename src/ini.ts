// Reading and writing Rainmeter's text files.
// Rainmeter uses UTF-16 LE for its own files and accepts UTF-8 since version 5.0, so we keep
// whatever encoding a file already has, and use UTF-16 LE (works in every version) for new ones.

export type Encoding = 'utf16le' | 'utf8bom' | 'utf8';

export function decode(data: Buffer): { text: string; encoding: Encoding } {
  if (data[0] === 0xff && data[1] === 0xfe) return { text: data.subarray(2).toString('utf16le'), encoding: 'utf16le' };
  if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) return { text: data.subarray(3).toString('utf8'), encoding: 'utf8bom' };
  return { text: data.toString('utf8'), encoding: 'utf8' };
}

export function encode(text: string, encoding: Encoding): Buffer {
  const windowsLines = text.replace(/\r?\n/g, '\r\n');
  if (encoding === 'utf16le') return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(windowsLines, 'utf16le')]);
  if (encoding === 'utf8bom') return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(windowsLines, 'utf8')]);
  return Buffer.from(windowsLines, 'utf8');
}

/** One "Key=Value" line. Every line is kept, even repeated ones, so nothing can hide behind a duplicate. */
export interface Entry { section: string; key: string; value: string; line: number }

export function parseIni(text: string): Entry[] {
  const entries: Entry[] = [];
  let section = '';
  text.split(/\r\n|\n|\r/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith(';')) return;
    const header = /^\[([^\]]*)\]/.exec(line);
    // "[X]" starts a section. "[X]=..." can't be a section, so it is read as an option.
    if (header && !line.slice(header[0].length).trimStart().startsWith('=')) { section = header[1]!.trim(); return; }
    const equals = line.indexOf('=');
    if (equals < 1) return;
    let value = line.slice(equals + 1).trim();
    // Windows removes one pair of quotes around a whole value.
    if (value.length > 1 && /^(["']).*\1$/s.test(value)) value = value.slice(1, -1);
    entries.push({ section, key: line.slice(0, equals).trim(), value, line: index + 1 });
  });
  return entries;
}

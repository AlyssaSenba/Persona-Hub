import zlib from 'node:zlib';

/**
 * 最小 .xlsx 读取器：只做“第一个工作表 → 制表符文本”，够导入词表用。
 *
 * .xlsx 本质是 zip + XML；这里不引第三方库，避免为了导入一个文件增加依赖。
 * 只支持 stored/deflate 两种压缩方式（Excel/WPS/Numbers 导出都满足），
 * 不处理公式计算、日期格式、合并单元格和多工作表选择。
 */

const MAX_ENTRY_BYTES = 12 * 1024 * 1024;
const MAX_TOTAL_BYTES = 48 * 1024 * 1024;

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

function findEndOfCentralDirectory(buffer: Buffer): number {
  const min = Math.max(0, buffer.length - 66_000);
  for (let offset = buffer.length - 22; offset >= min; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  throw new Error('不是有效的 .xlsx 文件（找不到 zip 目录）。');
}

function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  const eocd = findEndOfCentralDirectory(buffer);
  const total = buffer.readUInt16LE(eocd + 10);
  const directoryOffset = buffer.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  let cursor = directoryOffset;
  for (let index = 0; index < total; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    entries.push({ name, method, compressedSize, localOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  if (!entries.length) throw new Error('这个 .xlsx 里没有可读取的文件。');

  const files = new Map<string, Buffer>();
  let totalBytes = 0;
  for (const entry of entries) {
    if (!entry.name || entry.name.endsWith('/')) continue;
    const local = entry.localOffset;
    if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== 0x04034b50) continue;
    const nameLength = buffer.readUInt16LE(local + 26);
    const extraLength = buffer.readUInt16LE(local + 28);
    const dataStart = local + 30 + nameLength + extraLength;
    const compressed = buffer.subarray(dataStart, dataStart + entry.compressedSize);
    let data: Buffer;
    if (entry.method === 0) data = compressed;
    else if (entry.method === 8) data = zlib.inflateRawSync(compressed, { maxOutputLength: MAX_ENTRY_BYTES });
    else continue;
    if (data.length > MAX_ENTRY_BYTES) continue;
    totalBytes += data.length;
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error('.xlsx 解压后太大，无法预览。');
    files.set(entry.name, data);
  }
  return files;
}

function decodeXml(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function textOf(xml: string): string {
  return decodeXml(
    [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((match) => match[1]).join(''),
  );
}

/** sharedStrings：每个 <si> 是一个字符串，富文本会拆成多个 <t>，要拼起来。 */
function readSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const items: string[] = [];
  for (const match of xml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)) {
    items.push(textOf(match[1]));
  }
  return items;
}

function attr(attrs: string, name: string): string {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`, 'i'));
  return match ? match[1] : '';
}

function columnIndex(reference: string): number {
  const letters = reference.replace(/[^A-Z]/gi, '').toUpperCase();
  let value = 0;
  for (const letter of letters) value = value * 26 + (letter.charCodeAt(0) - 64);
  return Math.max(0, value - 1);
}

function readCells(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  let rowIndex = 0;
  for (const rowMatch of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const attrs = rowMatch[0].slice(0, rowMatch[0].indexOf('>') + 1);
    const explicitRow = Number(attr(attrs, 'r')) || rowIndex + 1;
    rowIndex = explicitRow - 1;
    const cells: string[] = [];
    for (const cellMatch of rowMatch[1].matchAll(/<c(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const cellTag = cellMatch[0].slice(0, cellMatch[0].indexOf('>') + 1);
      const body = cellMatch[1] ?? '';
      const type = attr(cellTag, 't');
      const ref = attr(cellTag, 'r');
      const valueMatch = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
      const raw = valueMatch ? valueMatch[1] : '';
      let value = '';
      if (type === 's') value = sharedStrings[Number(raw)] ?? '';
      else if (type === 'inlineStr') value = textOf(body);
      else if (type === 'str') value = decodeXml(raw);
      else if (type === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
      else value = decodeXml(raw);
      const column = ref ? columnIndex(ref) : cells.length;
      while (cells.length < column) cells.push('');
      cells[column] = String(value ?? '').replace(/\r?\n/g, ' ').trim();
    }
    rows[rowIndex] = cells;
  }
  return rows;
}

/** 从 workbook.xml + rels 找第一个工作表；找不到就退回 sheet1.xml。 */
function firstSheetPath(files: Map<string, Buffer>): string {
  const fallback = 'xl/worksheets/sheet1.xml';
  const workbook = files.get('xl/workbook.xml')?.toString('utf8') ?? '';
  const sheet = workbook.match(/<sheet\b[^>]*\br:id="([^"]+)"/) ?? workbook.match(/<sheet\b[^>]*\bid="([^"]+)"/);
  if (!sheet) return fallback;
  const rels = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8') ?? '';
  const relationship = rels.match(
    new RegExp(`<Relationship\\b[^>]*\\bId="${sheet[1]}"[^>]*>`, 'i'),
  );
  if (!relationship) return fallback;
  const target = attr(relationship[0], 'Target');
  if (!target) return fallback;
  const normalized = target.startsWith('/')
    ? target.slice(1)
    : target.startsWith('xl/')
      ? target
      : `xl/${target}`;
  return files.has(normalized) ? normalized : fallback;
}

/** .xlsx → 行数组（单元格已 trim，换行变空格）。 */
export function xlsxRows(buffer: Buffer): string[][] {
  if (!buffer.length) throw new Error('文件是空的。');
  const files = readZipEntries(buffer);
  const sharedStrings = readSharedStrings(files.get('xl/sharedStrings.xml')?.toString('utf8'));
  const sheetPath = firstSheetPath(files);
  const sheet = files.get(sheetPath);
  if (!sheet) throw new Error('这个 .xlsx 里没有找到工作表。');
  const rows = readCells(sheet.toString('utf8'), sharedStrings);
  return rows.filter((row) => row.some((cell) => cell.trim()));
}

/** 转成项目现有导入预览吃的制表符文本；最多 2000 行，超出的截断由上层提示。 */
export function xlsxToTsv(buffer: Buffer, maxRows = 2000): { text: string; truncated: boolean } {
  const rows = xlsxRows(buffer);
  const truncated = rows.length > maxRows;
  const text = rows
    .slice(0, maxRows)
    .map((row) => row.map((cell) => cell.replace(/\t/g, ' ').trim()).join('\t'))
    .join('\n');
  return { text, truncated };
}

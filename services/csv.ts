/**
 * CSV for French spreadsheets: semicolons, UTF-8 with a byte-order mark (Excel reads accents correctly),
 * every cell quoted only when needed. A cell starting with = + - @ is prefixed so a spreadsheet never runs it as a formula.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+([.,]\d+)?$/.test(text)) text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** `heading`: optional lines placed first (what the file covers, when it was made, test data in or out), then a blank line. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][], heading: string[] = []): string {
  return '﻿' + [...heading.map(line => [line]), ...(heading.length ? [[]] : []), header, ...rows].map(row => row.map(csvCell).join(';')).join('\r\n');
}

// One place that turns rows into a file somebody opens in a spreadsheet.
// A cell that begins with = + - @ is read as a formula there, so text like
// that gets a leading apostrophe; numbers are left as numbers.
const cell = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  const text = String(v);
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

export const toCsv = (rows) => rows.map((row) => row.map(cell).join(',')).join('\r\n');

/** Save `rows` (arrays of cells, the header first) as `<name>-YYYY-MM-DD.csv`. */
export function downloadCsv(name, rows) {
  const url = URL.createObjectURL(new Blob([`\ufeff${toCsv(rows)}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Sanitizes a single CSV cell against spreadsheet formula injection and
 * RFC 4180 quoting edge cases (leading whitespace, tabs, CR/LF, NUL bytes).
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str =
    value instanceof Date
      ? value.toISOString()
      : Array.isArray(value)
        ? value.join("; ")
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);

  // Strip NUL bytes that can confuse spreadsheet parsers
  str = str.replace(/\0/g, "");

  // Prevent CSV formula injection in Excel / Google Sheets / LibreOffice,
  // including formulas preceded by leading whitespace or control characters.
  const trimmedStart = str.trimStart();
  if (
    /^[=+\-@]/.test(trimmedStart) ||
    /^[\t\r\n]/.test(str)
  ) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv(
  columns: string[],
  rows: Array<Record<string, unknown>>
): string {
  const header = columns.map(sanitizeCsvCell).join(",");
  const lines = rows.map((row) =>
    columns.map((col) => sanitizeCsvCell(row[col])).join(",")
  );
  return [header, ...lines].join("\r\n");
}

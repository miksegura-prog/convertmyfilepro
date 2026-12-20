/**
 * Render pipe-style Markdown tables without requiring a new npm dependency.
 * Article authors use simple GFM-style tables (header + separator + rows).
 * Everything else stays in ReactMarkdown.
 */
export type BlogPart =
  | { kind: 'markdown'; text: string }
  | { kind: 'table'; headers: string[]; rows: string[][] };

const parseRow = (line: string): string[] | null => {
  const clean = line.trim();
  if (!clean.startsWith('|') || !clean.endsWith('|')) return null;
  return clean.slice(1, -1).split('|').map(cell => cell.trim());
};

const isDivider = (cells: string[]): boolean =>
  cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell));

export const splitBlogMarkdown = (markdown: string): BlogPart[] => {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const result: BlogPart[] = [];
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join('\n').trim();
    if (text) result.push({ kind: 'markdown', text });
    buffer = [];
  };

  for (let i = 0; i < lines.length;) {
    const headers = parseRow(lines[i]);
    const divider = i + 1 < lines.length ? parseRow(lines[i + 1]) : null;

    if (!headers || !divider || divider.length !== headers.length || !isDivider(divider)) {
      buffer.push(lines[i]);
      i++;
      continue;
    }

    flush();
    const rows: string[][] = [];
    i += 2;
    while (i < lines.length) {
      const row = parseRow(lines[i]);
      if (!row || row.length !== headers.length) break;
      rows.push(row);
      i++;
    }
    result.push({ kind: 'table', headers, rows });
  }

  flush();
  return result;
};

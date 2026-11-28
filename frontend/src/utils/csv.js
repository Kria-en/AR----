// 轻量 CSV 解析/导出：支持双引号、逗号、CRLF，不引入第三方依赖

function parseRows(text) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char === '\r') {
      // 忽略 CR，等待 LF
    } else {
      cell += char;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function parseCsv(text) {
  const rows = parseRows(text);
  if (rows.length === 0) return { headers: [], rows: [] };

  const headers = rows[0].map((item) => String(item || '').trim());
  const data = rows
    .slice(1)
    .filter((cells) => cells.some((cell) => String(cell || '').trim() !== ''))
    .map((cells, index) => {
      const record = { line: index + 2 };
      headers.forEach((header, column) => {
        if (header) record[header] = String(cells[column] ?? '').trim();
      });
      return record;
    });

  return { headers, rows: data };
}

function escapeCell(value) {
  const text = String(value === undefined || value === null ? '' : value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(rows, columns) {
  const header = columns.map(escapeCell).join(',');
  const body = rows.map((row) => columns.map((column) => escapeCell(row[column])).join(','));
  // BOM 让 Excel 正确识别中文
  return `\uFEFF${[header, ...body].join('\r\n')}`;
}

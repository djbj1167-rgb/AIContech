// UTF-8 BOM을 붙여 엑셀에서 한글이 깨지지 않게 한다.
function cell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  // 스프레드시트 수식으로 해석되는 값은 앞에 작은따옴표를 붙인다. 순수 숫자는 그대로 둔다.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(headers, rows) {
  const lines = [headers.map(cell).join(',')];
  for (const r of rows) lines.push(r.map(cell).join(','));
  return `\ufeff${lines.join('\r\n')}\r\n`;
}

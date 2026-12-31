export interface LineColumn {
  line: number;
  column: number;
}

/** The 1-based line and column of a 0-based offset. */
export function offsetToLineColumn(text: string, offset: number): LineColumn {
  let line = 1;
  let column = 1;
  const end = Math.min(offset, text.length);
  for (let i = 0; i < end; i += 1) {
    if (text[i] === '\n') {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
  }
  return { line, column };
}

/**
 * `offsetToLineColumn(text, offset).line` for many offsets of one text, without rescanning the text from
 * the start each time.
 */
export function lineFinder(text: string): (offset: number) => number {
  const breaks: number[] = [];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) breaks.push(i);
  return (offset) => {
    // the number of line breaks before the offset
    let low = 0;
    let high = breaks.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (breaks[mid] < offset) low = mid + 1;
      else high = mid;
    }
    return low + 1;
  };
}

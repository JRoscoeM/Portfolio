// The formatting buttons and list continuation. Each returns one edit: replace from..to with `insert`,
// then select selectStart..selectEnd. No DOM, so Node can test it.

const LINE_PREFIX = /^(\s*)(#{1,3}\s+|[-*]\s+|\d+\.\s+)/;
const STYLES = {
  heading: { has: /^#{1,3}\s+/, make: () => "# " },
  bullet: { has: /^[-*]\s+/, make: () => "- " },
  number: { has: /^\d+\.\s+/, make: (index) => `${index + 1}. ` },
};
const WRAPS = { bold: ["**", "bold text"], italic: ["*", "italic text"] };

export function formatEdit(value, start, end, kind) {
  if (WRAPS[kind]) {
    const [mark, placeholder] = WRAPS[kind];
    const text = value.slice(start, end) || placeholder;
    return { from: start, to: end, insert: `${mark}${text}${mark}`, selectStart: start + mark.length, selectEnd: start + mark.length + text.length };
  }
  // Line styles work on whole lines, and pressing the same button again takes the style off.
  const style = STYLES[kind];
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const next = value.indexOf("\n", last);
  const to = next < 0 ? value.length : next;
  const lines = value.slice(from, to).split("\n");
  const filled = lines.filter((line) => line.trim());
  const remove = filled.length > 0 && filled.every((line) => style.has.test(line.trimStart()));
  let count = 0;
  const insert = lines.map((line) => {
    if (!line.trim() && lines.length > 1) return line;
    const bare = line.replace(LINE_PREFIX, "$1");
    return remove ? bare : `${style.make(count++)}${bare}`;
  }).join("\n");
  const single = start === end;
  return { from, to, insert, selectStart: single ? from + insert.length : from, selectEnd: from + insert.length };
}

// Enter inside a list starts the next item; Enter on an empty item ends the list. Null means "do the usual".
export function continueList(value, start, end) {
  if (start !== end) return null;
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const match = value.slice(from, start).match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
  if (!match) return null;
  const [, indent, marker, text] = match;
  if (!text.trim()) return { from, to: start, insert: "", selectStart: from, selectEnd: from };
  const insert = `\n${indent}${/\d/.test(marker) ? `${parseInt(marker, 10) + 1}.` : marker} `;
  return { from: start, to: start, insert, selectStart: start + insert.length, selectEnd: start + insert.length };
}

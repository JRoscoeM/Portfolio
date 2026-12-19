// A small Markdown renderer. Everything is escaped first, so the only tags that come out are ours.
import { escapeHtml } from "../lib/format.js";

// Works on already-escaped text. Code spans are lifted out so nothing inside them gets formatted.
function inline(text) {
  const code = [];
  const out = text
    .replace(/\u0000/g, "")
    .replace(/`([^`]+)`/g, (_match, body) => `\u0000${code.push(body) - 1}\u0000`)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  return out.replace(/\u0000(\d+)\u0000/g, (_match, index) => `<code>${code[Number(index)]}</code>`);
}

export function renderMarkdown(source) {
  const lines = String(source || "").replace(/\r\n?/g, "\n").split("\n").map(escapeHtml);
  const html = [];
  let paragraph = [];
  let list = null;

  const flush = () => {
    if (paragraph.length) html.push(`<p>${inline(paragraph.join("\n")).replace(/\n/g, "<br />")}</p>`);
    if (list) html.push(`<${list.tag}>${list.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${list.tag}>`);
    paragraph = [];
    list = null;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    let match;
    if (line.startsWith("```")) {
      flush();
      const block = [];
      for (index += 1; index < lines.length && !lines[index].startsWith("```"); index += 1) block.push(lines[index]);
      html.push(`<pre><code>${block.join("\n")}</code></pre>`);
    } else if ((match = line.match(/^(#{1,3})\s+(.*)$/))) {
      flush();
      // Notes sit under the page's own headings, so "#" starts at h3.
      html.push(`<h${match[1].length + 2}>${inline(match[2])}</h${match[1].length + 2}>`);
    } else if ((match = line.match(/^\s*([-*]|\d+\.)\s+(.*)$/))) {
      const tag = /\d/.test(match[1]) ? "ol" : "ul";
      if (paragraph.length || (list && list.tag !== tag)) flush();
      list = list || { tag, items: [] };
      list.items.push(match[2]);
    } else if (/^---+$/.test(line)) {
      flush();
      html.push("<hr />");
    } else if ((match = line.match(/^&gt;\s?(.*)$/))) {
      flush();
      html.push(`<blockquote>${inline(match[1])}</blockquote>`);
    } else if (!line.trim()) {
      flush();
    } else {
      if (list) flush();
      paragraph.push(line);
    }
  }
  flush();
  return html.join("");
}

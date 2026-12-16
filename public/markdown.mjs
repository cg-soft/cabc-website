// A small, safe Markdown renderer for the About page text.
// Supports paragraphs, # headings, - lists, **bold**, *italic*, [links](https://…) and line breaks.
// All text is escaped first, so nothing typed here can add HTML or scripts. Links must be https:, http: or mailto:.
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
function inline(text) {
  const links = [];
  // Links are lifted out first so their addresses are never formatted as bold or italic.
  let out = escapeHtml(text).replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s()]+)\)/gi, (_, label, href) => {
    links.push(`<a href="${href}"${/^mailto:/i.test(href) ? "" : ' target="_blank" rel="noopener noreferrer"'}>${label}</a>`);
    return `\u0000${links.length - 1}\u0000`;
  });
  out = out.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|[^\w])_([^_\n]+?)_(?!\w)/g, "$1<em>$2</em>");
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => links[Number(i)]);
}
export function renderMarkdown(source) {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const html = [];
  let paragraph = [], list = [];
  const flush = () => {
    if (paragraph.length) html.push(`<p>${paragraph.map(inline).join("<br>")}</p>`);
    if (list.length) html.push(`<ul>${list.map(item => `<li>${inline(item)}</li>`).join("")}</ul>`);
    paragraph = []; list = [];
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    const heading = /^(#{1,3})\s+(.+)$/.exec(line), item = /^\s*[-*]\s+(.+)$/.exec(line);
    if (!line.trim()) flush();
    else if (heading) { flush(); const level = heading[1].length === 3 ? 3 : 2; html.push(`<h${level}>${inline(heading[2])}</h${level}>`); }
    else if (item) { if (paragraph.length) flush(); list.push(item[1]); }
    else { if (list.length) flush(); paragraph.push(line.trim()); }
  }
  flush();
  return html.join("\n");
}

import { Marked, type Tokens } from "marked";
import { escapeHtml } from "../shared/dom";

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n?/;
const CALLOUT = /^\[!(\w+)\]([+-]?)\s*(.*)$/;

const marked = new Marked({ gfm: true, breaks: true });

marked.use({
  extensions: [
    {
      name: "embed",
      level: "inline",
      start: (source) => source.indexOf("![["),
      tokenizer(source) {
        const match = /^!\[\[([^\]]+)\]\]/.exec(source);
        if (match) return { type: "embed", raw: match[0], target: match[1].split("|")[0].trim() };
      },
      renderer: (token) => `<span class="md-embed">${escapeHtml(token.target)}</span>`,
    },
    {
      name: "wikilink",
      level: "inline",
      start: (source) => source.indexOf("[["),
      tokenizer(source) {
        const match = /^\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]+))?\]\]/.exec(source);
        if (match) return { type: "wikilink", raw: match[0], target: match[1].trim(), label: (match[3] ?? match[1]).trim() };
      },
      renderer: (token) => `<a class="wikilink" href="#" data-note="${escapeHtml(token.target)}">${escapeHtml(token.label)}</a>`,
    },
    {
      name: "highlight",
      level: "inline",
      start: (source) => source.indexOf("=="),
      tokenizer(source) {
        const match = /^==([^=\n]+)==/.exec(source);
        if (match) return { type: "highlight", raw: match[0], tokens: this.lexer.inlineTokens(match[1]) };
      },
      renderer(token) {
        return `<mark>${this.parser.parseInline(token.tokens ?? [])}</mark>`;
      },
    },
    {
      name: "tag",
      level: "inline",
      start(source) {
        const index = source.search(/(^|\s)#[\p{L}_]/u);
        return index < 0 || source[index] === "#" ? index : index + 1;
      },
      tokenizer(source) {
        const match = /^#([\p{L}_][\p{L}\d_/-]*)/u.exec(source);
        if (match) return { type: "tag", raw: match[0], name: match[1] };
      },
      renderer: (token) => `<span class="md-tag">#${escapeHtml(token.name)}</span>`,
    },
  ],
  renderer: {
    html: (token: Tokens.HTML | Tokens.Tag) => escapeHtml(token.text),
    link(token: Tokens.Link) {
      const text = this.parser.parseInline(token.tokens);
      return `<a class="external" href="${escapeHtml(token.href)}" title="${escapeHtml(token.href)}">${text}</a>`;
    },
    image: (token: Tokens.Image) => `<span class="md-embed">${escapeHtml(token.text || token.href)}</span>`,
    table(token: Tokens.Table) {
      const head = `<tr>${token.header.map((cell) => `<th>${this.parser.parseInline(cell.tokens)}</th>`).join("")}</tr>`;
      const rows = token.rows.map((row) => `<tr>${row.map((cell) => `<td>${this.parser.parseInline(cell.tokens)}</td>`).join("")}</tr>`).join("");
      return `<div class="md-table"><table><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
    },
    blockquote(token: Tokens.Blockquote) {
      const first = token.tokens[0];
      const firstLine = first?.type === "paragraph" ? (first as Tokens.Paragraph).text.split("\n")[0] : "";
      const callout = CALLOUT.exec(firstLine);
      if (!callout) return `<blockquote>${this.parser.parse(token.tokens)}</blockquote>`;
      const [line, kind, , title] = callout;
      const rest = token.raw.replace(/^>\s?/gm, "").replace(line, "").trim();
      return `<div class="callout callout-${escapeHtml(kind.toLowerCase())}"><div class="callout-title">${escapeHtml(title || kind)}</div>${rest ? marked.parse(rest) : ""}</div>`;
    },
  },
});

function frontmatterHtml(raw: string) {
  const rows = raw.split("\n").map((line) => /^([\w-]+):\s*(.*)$/.exec(line)).filter(Boolean) as RegExpExecArray[];
  if (!rows.length) return "";
  return `<dl class="md-props">${rows.map(([, key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value.replace(/^\[|\]$/g, ""))}</dd>`).join("")}</dl>`;
}

export function renderMarkdown(text: string): string {
  const frontmatter = FRONTMATTER.exec(text);
  const body = frontmatter ? text.slice(frontmatter[0].length) : text;
  return (frontmatter ? frontmatterHtml(frontmatter[1]) : "") + (marked.parse(body) as string);
}

export function renderPlainText(text: string): string {
  return `<div class="plain-text">${escapeHtml(text.trim())}</div>`;
}

// The Markdown the site's pages use, and nothing more: headings, paragraphs, lists, tables, code blocks,
// callouts ("> [!safe] Title"), pictures ("![what it shows](/media/x.webp 1280x800)"), inline code, bold and links.

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const ICONS = {
  note: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v5M12 7.6v.1",
  warn: "M12 4 2.8 20h18.4zM12 10v4.5M12 17.2v.1",
  safe: "M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  err: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M15 9l-6 6M9 9l6 6",
};

export const stroke = (d, extra = "") => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"${extra}><path d="${d}"></path></svg>`;

export const callout = (kind, title, html) => `<div class="call ${kind}">${stroke(ICONS[kind])}<div><b>${esc(title)}</b>${html}</div></div>`;

export const codeBlock = (code, label = "terminal") =>
  `<div class="block"><div class="block-h"><span>${esc(label)}</span><button type="button" class="copy js-only" data-copy="${esc(code)}" aria-label="Copy: ${esc(code)}" aria-live="polite">Copy</button></div><pre><code>${esc(code)}</code></pre></div>`;

export const inline = (text) =>
  text
    .split(/(`[^`]+`)/)
    .map((part) =>
      part.startsWith("`")
        ? `<code>${esc(part.slice(1, -1))}</code>`
        : esc(part)
            .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
            .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a class="u" href="$2">$1</a>'),
    )
    .join("");

export const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// "1. [Title](href) | note" makes a list of whole-row links
const START = /^(\d+)\. \[([^\]]+)\]\(([^)\s]+)\) \| (.+)$/;

const PICTURE = /^!\[([^\]]+)\]\((\S+) (\d+)x(\d+)\)$/;

// A pipe inside a cell is written \|
const cells = (line) => line.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));

/** @returns {{ html: string, headings: { id: string, text: string }[] }} */
export function markdown(source) {
  const lines = source.replace(/\r/g, "").split("\n");
  const html = [];
  const headings = [];
  let i = 0;
  const take = (test) => {
    const got = [];
    while (i < lines.length && test(lines[i])) got.push(lines[i++]);
    return got;
  };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) i++;
    else if (line.startsWith("```")) {
      i++;
      const code = take((l) => !l.startsWith("```")).join("\n");
      i++;
      html.push(codeBlock(code, line.slice(3).trim() || "terminal"));
    } else if (line.startsWith("## ")) {
      const text = lines[i++].slice(3);
      headings.push({ id: slug(text), text });
      html.push(`<h2 id="${slug(text)}">${inline(text)}</h2>`);
    } else if (line.startsWith("### ")) html.push(`<h3>${inline(lines[i++].slice(4))}</h3>`);
    else if (line.startsWith("> [!")) {
      const [, kind, title] = /^> \[!(\w+)\] (.+)$/.exec(lines[i++]);
      html.push(callout(kind, title, inline(take((l) => l.startsWith(">")).map((l) => l.replace(/^> ?/, "")).join(" "))));
    } else if (line.startsWith("|")) {
      const [head, , ...rows] = take((l) => l.startsWith("|"));
      const names = cells(head);
      html.push(
        `<div class="tbl" tabindex="0" role="region" aria-label="${esc(names.join(", "))}"><table class="t"><thead><tr>${names.map((c) => `<th scope="col">${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${cells(r).map((c, n) => (n ? `<td>${inline(c)}</td>` : c.startsWith("`") ? `<th scope="row">${inline(c.slice(1, -1))}</th>` : `<th scope="row" class="txt">${inline(c)}</th>`)).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
    } else if (PICTURE.test(line)) {
      const [, alt, src, width, height] = PICTURE.exec(lines[i++]);
      html.push(`<figure><img src="${esc(src)}" alt="${esc(alt)}" width="${width}" height="${height}" loading="lazy" decoding="async"></figure>`);
    } else if (START.test(line)) {
      const rows = take((l) => START.test(l)).map((l) => START.exec(l).slice(1));
      html.push(
        `<ol class="start" start="${rows[0][0]}">${rows
          .map(([n, title, href, note]) => `<li><a href="${href}"><span class="start-n" aria-hidden="true">${n}</span><span><b>${inline(title)}</b><small>${inline(note)}</small></span>${stroke("M9 5l7 7-7 7")}</a></li>`)
          .join("")}</ol>`,
      );
    } else if (/^(- |\d+\. )/.test(line)) {
      const tag = line.startsWith("- ") ? "ul" : "ol";
      const items = take((l) => /^(- |\d+\. )/.test(l)).map((l) => `<li>${inline(l.replace(/^(- |\d+\. )/, ""))}</li>`);
      html.push(`<${tag}${tag === "ul" ? ' class="bul"' : ""}>${items.join("")}</${tag}>`);
    } else html.push(`<p>${inline([lines[i++], ...take((l) => l.trim() && !/^(```|##|> |\||- |\d+\. )/.test(l))].join(" "))}</p>`); // always takes the first line, or an unknown mark would loop forever
  }
  return { html: html.join("\n"), headings };
}

/** "key: value" lines between two --- lines, then the body. */
export function frontMatter(source) {
  const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source);
  return { ...Object.fromEntries(head.split("\n").map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()])), body };
}

/** A page's Markdown for AI agents: this site's own marks become plain ones, and links work from anywhere.
 *  link: gives the full address of a link on this site. */
export const plainMarkdown = ({ title, lede, body }, link) => {
  let code = false;
  const lines = body.trim().split("\n").map((line) => {
    if (line.startsWith("```")) code = !code;
    if (code) return line;
    const start = START.exec(line);
    return (start ? `${start[1]}. [${start[2]}](${start[3]}): ${start[4]}` : line)
      .replace(PICTURE, "![$1]($2)")
      .replace(/^> \[!\w+\] (.+)$/, "> **$1**\n>")
      .replace(/\]\((\/[^)\s]*)\)/g, (_, to) => `](${link(to)})`);
  });
  return `# ${title}\n\n${lede ? `${lede}\n\n` : ""}${lines.join("\n")}\n`;
};

/** The guides are written in HTML (GUIDE_PAGES in build.mjs). This turns the tags they use into Markdown; a test finds any that are left. */
export const fromHtml = (html) => {
  let n = 0;
  const text = html
    .replace(/<svg[\s\S]*?<\/svg>|<wbr>|<img[^>]*>/g, "")
    .replace(/<p style[^>]*><a class="url"[\s\S]*?<\/a><\/p>/g, "") // repeats the link before it
    .replace(/<div class="block">[\s\S]*?<span>([\s\S]*?)<\/span>[\s\S]*?<pre><code>([\s\S]*?)<\/code><\/pre><\/div>/g, "\n   - $1: `$2`")
    .replace(/<div class="call \w+"><div><b>([\s\S]*?)<\/b>([\s\S]*?)<\/div><\/div>/g, "\n\n> **$1**\n>\n> $2")
    .replace(/<dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g, "\n   - $1: $2")
    .replace(/<li class="wait">([\s\S]*?)<\/li>/g, "\n   $1")
    .replace(/<li>/g, () => `\n${++n}. `)
    .replace(/<a [^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, "[$2]($1)")
    .replace(/<\/?b>/g, "**")
    .replace(/<\/?code[^>]*>/g, "`")
    .replace(/<\/?(?:ol|li|div|dl|span|p)\b[^>]*>/g, "");
  return text.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/[ \t]+$/gm, "").replace(/(\d+\. .*)\n\n+(?=\d+\. )/g, "$1\n").replace(/\n{3,}/g, "\n\n").trim();
};

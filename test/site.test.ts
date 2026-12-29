import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
// @ts-expect-error: plain JavaScript, no types
import { markdown } from "../www/markdown.mjs";

test("osoji.sh builds with no unfilled slots, no broken links and one third party", () => {
  execFileSync(process.execPath, ["www/build.mjs"]);
  const pages = readdirSync("_site", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html"));
  assert.ok(pages.includes("index.html") && pages.includes("404.html"));
  for (const kept of ["marketplace.json", "llms.txt", "robots.txt", "tour/tour-dark.mp4", "demo.gif", "logo.svg"]) assert.ok(existsSync(`_site/${kept}`), kept);
  for (const [from, to] of [["remove", "bulk-remove-old-x-posts"], ["search-and-tick", "ask-ai-and-select"]]) assert.match(readFileSync(`_site/docs/${from}.html`, "utf8"), new RegExp(`url=/docs/${to}"`), `/docs/${from} still works`);
  const map = readFileSync("_site/sitemap-pages.xml", "utf8");
  assert.equal(map.match(/<loc>/g)!.length, map.match(/<\/loc>\n {4}<lastmod>20\d\d-\d\d-\d\d<\/lastmod>/g)?.length, "a page in the sitemap has no date");
  const guides = pages.filter((f) => /^guides\/(?!index)/.test(f)).map((f) => f.replace(".html", ""));
  const videos = readFileSync("_site/sitemap-videos.xml", "utf8");
  assert.ok(!map.includes("video:"), "videos have their own sitemap");
  assert.equal(videos.match(/<video:video>/g)?.length, guides.length, "one video for each guide");
  assert.match(readFileSync("_site/robots.txt", "utf8"), /^Sitemap: https:\/\/osoji\.sh\/sitemap\.xml$/m);
  const listed = [...readFileSync("_site/sitemap.xml", "utf8").matchAll(/<loc>https:\/\/osoji\.sh\/([^<]+)</g)].map(([, file]) => file);
  assert.deepEqual(listed, ["sitemap-pages.xml", "sitemap-videos.xml"], "sitemap.xml lists the other two");
  for (const guide of guides) {
    const entry = videos.split("<url>").find((e) => e.includes(`<loc>https://osoji.sh/${guide}</loc>`))!;
    for (const tag of ["thumbnail_loc", "content_loc"]) {
      const file = new RegExp(`<video:${tag}>https://osoji\\.sh(/[^<]+)<`).exec(entry)?.[1];
      assert.ok(file && existsSync(`_site${file}`), `${guide} has no ${tag} in the sitemap`);
    }
  }
  for (const name of pages) {
    const html = readFileSync(path.join("_site", name), "utf8");
    for (const [link] of html.matchAll(/<a\b[^>]*href="https?:\/\/(?!osoji\.sh[/"])[^>]*>/g))
      assert.equal(/\srel="nofollow\b/.test(link), !link.includes('href="https://mateu.sh'), `nofollow is wrong on ${name}: ${link}`);
    assert.doesNotMatch(html, /<video[^>]*\sloop\b/, `a looping video on ${name}`);
    assert.doesNotMatch(html, /\[[A-Z]{3,}[^\]<]*\]/, `unfilled slot in ${name}`);
    assert.match(html, /property="og:image" content="https:\/\/osoji\.sh\/og\/[^"]+\.jpg"/, `no share image on ${name}`);
    assert.match(html, /property="og:image:alt" content="[^"]+"/, `no share image text on ${name}`);
    const data = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].flatMap(([, json]) => JSON.parse(json)["@graph"]);
    const moved = html.includes('http-equiv="refresh"'); // an old address that sends people on
    const types = moved ? [] : name === "index.html" ? ["WebSite", "SoftwareApplication"] : /^docs\/(?!index)/.test(name) ? ["BreadcrumbList"] : /^guides\/(?!index)/.test(name) ? ["BreadcrumbList", "VideoObject"] : /^posts\/(?!index)/.test(name) ? ["BreadcrumbList", "BlogPosting"] : [];
    assert.deepEqual(data.map((d) => d["@type"]), types, `JSON-LD on ${name}`);
    for (const d of data) for (const item of [d, ...(d.itemListElement ?? [])]) assert.ok(item.name, `JSON-LD without a name on ${name}: ${item["@type"]}`);
    for (const [, date] of JSON.stringify(data).matchAll(/"(?:date\w+|uploadDate)":"([^"]*)"/g)) assert.match(date, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)$/, `a date with no time or time zone on ${name}`);
    for (const [, url] of JSON.stringify(data).matchAll(/"https:\/\/osoji\.sh(\/[^"#]*)/g))
      assert.ok(existsSync(`_site${url.endsWith("/") ? `${url}index.html` : url}`) || existsSync(`_site${url}.html`), `JSON-LD on ${name} names ${url}`);
    const image = html.match(/property="og:image" content="https:\/\/osoji\.sh([^"]+)"/)![1];
    assert.ok(existsSync(`_site${image}`), `${name} has no ${image}: run node www/build.mjs --og`);
    for (const [, url] of html.matchAll(/(?:href|src|poster)="(\/[^"#]*)/g)) {
      const file = `_site${url}`;
      assert.ok(existsSync(url.endsWith("/") ? `${file}index.html` : file) || existsSync(`${file}.html`), `${name} links to ${url}`);
    }
    for (const [, url] of html.matchAll(/<(?:script|img|source|link rel="(?:stylesheet|preload|icon)")[^>]*?(?:src|href)="(https?:[^"]+)"/g))
      assert.match(url, /^https:\/\/static\.cloudflareinsights\.com\//, `${name} loads ${url}`);
  }
});

test("docs, guides, posts, changelog and privacy also come as Markdown, and llms.txt links to it", () => {
  const files = readdirSync("_site", { recursive: true, encoding: "utf8" });
  const want = files.filter((f) => /^(docs|guides|posts)\/(?!index).+\.html$|^(changelog|privacy)\.html$/.test(f) && !readFileSync(`_site/${f}`, "utf8").includes('http-equiv="refresh"'));
  assert.deepEqual(files.filter((f) => f.endsWith(".md")).sort(), want.map((f) => f.replace(/html$/, "md")).sort());
  for (const name of [...want.map((f) => f.replace(/html$/, "md")), "llms.txt"]) {
    const text = readFileSync(`_site/${name}`, "utf8");
    if (name !== "llms.txt") assert.ok(readFileSync(`_site/${name.replace(/md$/, "html")}`, "utf8").includes(`type="text/markdown" href="/${name}"`), `the page names ${name}`);
    const words = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
    assert.match(text, /^# \S/, `${name} starts with its title`);
    assert.doesNotMatch(words, /<\/?[a-z][^>]*>|&[a-z]+;|\[!\w+\]|\]\(\/|undefined/, `${name} has marks only this site knows`);
    for (const [, url] of words.matchAll(/\]\(https:\/\/osoji\.sh(\/[^)#]*)/g)) assert.ok(existsSync(`_site${url.endsWith("/") ? `${url}index.html` : url}`), `${name} links to ${url}`);
  }
});

test("a picture in Markdown has its words and size", () => {
  assert.equal(markdown("![A list](/media/a.webp 1280x800)").html, '<figure><img src="/media/a.webp" alt="A list" width="1280" height="800" loading="lazy" decoding="async"></figure>');
});

test("Markdown the site has no style for shows as plain text", () => {
  for (const [source, html] of [["> a quote", "<p>&gt; a quote</p>"], ["#### deep", "<p>#### deep</p>"], ["##nospace", "<p>##nospace</p>"], ["one\ntwo\n> three", "<p>one two</p>\n<p>&gt; three</p>"]])
    assert.equal(markdown(source).html, html);
});

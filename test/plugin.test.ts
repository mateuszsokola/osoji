import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const read = (file: string) => readFileSync(file, "utf8");
const json = (file: string) => JSON.parse(read(file));

test("plugin files are valid and point at real folders", () => {
  const claude = json(".claude-plugin/marketplace.json");
  const codex = json(".agents/plugins/marketplace.json");
  const entry = claude.plugins.find((p: { name: string }) => p.name === "osoji");
  const codexEntry = codex.plugins.find((p: { name: string }) => p.name === "osoji");
  assert.ok(entry && codexEntry, "both marketplaces list the plugin");
  assert.equal(path.normalize(entry.source), path.normalize(codexEntry.source.path));
  const dir = entry.source;
  const codexPlugin = json(`${dir}/.codex-plugin/plugin.json`);
  for (const manifest of [json(`${dir}/.claude-plugin/plugin.json`), codexPlugin]) {
    assert.equal(manifest.name, "osoji");
    assert.equal(manifest.version, json("package.json").version, "plugin and package versions match");
  }
  // Codex finds the skill and the MCP server through these paths (same layout as its bundled plugins).
  assert.ok(existsSync(path.join(dir, codexPlugin.skills, "osoji", "SKILL.md")));
  const server = json(path.join(dir, codexPlugin.mcpServers)).mcpServers["osoji"];
  assert.deepEqual([server.command, ...server.args], ["npx", "-y", `osoji@${json("package.json").version}`, "mcp"]);
});

test("the skill is a real copy inside the plugin, and the guide ships with the package", () => {
  const copy = "plugins/osoji/skills/osoji/SKILL.md";
  assert.equal(read(copy), read("skills/osoji/SKILL.md"), "plugin copy matches skills/ (plugins are copied, symlinks do not survive)");
  assert.ok(!read(copy).includes("\r"), "no stray line endings");
  assert.ok(json("package.json").files.includes("docs/guide.md"));
  assert.ok(existsSync("docs/guide.md"));
});

test("`guide` prints the playbook", () => {
  const out = execFileSync(process.execPath, ["src/cli.ts", "guide"], { env: { PATH: process.env.PATH, OSOJI_HOME: "/nonexistent" } }).toString();
  assert.match(out, /## Cleaning up/);
  assert.match(out, /Never open or print/);
});

test("the npm package is a plugin itself, for the marketplace on osoji.sh", () => {
  const { mcpServers, ...root } = json(".claude-plugin/plugin.json");
  assert.deepEqual(root, json("plugins/osoji/.claude-plugin/plugin.json"), "same manifest as plugins/osoji");
  assert.deepEqual(mcpServers, json("plugins/osoji/.mcp.json").mcpServers);
  assert.deepEqual(json("site/marketplace.json").plugins[0].source, { source: "git-subdir", url: "mateuszsokola/osoji", path: "plugins/osoji", ref: `v${json("package.json").version}` }, "osoji.sh installs this release by its tag (the npm source fails on npm 12 with EALLOWREMOTE)");
  for (const part of ["plugins", ".claude-plugin", ".agents/plugins", "skills"]) assert.ok(json("package.json").files.includes(part), `${part} ships`);
});

test("`install` adds the plugin to the agents it finds, and says when one fails", { skip: process.platform === "win32" }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "tc-"));
  const agent = (name: string, body: string) => (writeFileSync(path.join(dir, name), `#!/bin/sh\necho "${name} $*" >> "${dir}/log"\n${body}\n`), chmodSync(path.join(dir, name), 0o755));
  const install = () => spawnSync(process.execPath, ["src/cli.ts", "install"], { env: { PATH: `${dir}:/bin`, OSOJI_HOME: path.join(dir, "home") } });
  try {
    const none = install();
    assert.equal(none.status, 1);
    assert.match(none.stdout.toString(), /No Claude Code or Codex found/);
    agent("claude", "exit 0");
    assert.equal(install().status, 0);
    const plugin = path.join(dir, "home", "plugin");
    assert.equal(read(path.join(plugin, "plugins/osoji/skills/osoji/SKILL.md")), read("skills/osoji/SKILL.md"));
    const calls = read(path.join(dir, "log"));
    assert.ok(calls.includes(`claude plugin marketplace add ${plugin}\nclaude plugin install osoji@osoji`));
    agent("codex", 'case "$*" in *"marketplace add"*) echo "no space" >&2; exit 1;; esac');
    const mixed = install();
    assert.equal(mixed.status, 1);
    assert.match(mixed.stdout.toString(), /installed\[1\]: Claude Code/);
    assert.match(mixed.stdout.toString(), /Codex,no space/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

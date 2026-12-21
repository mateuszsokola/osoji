import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { HOME } from "./config.ts";

const PACKAGE = path.join(import.meta.dirname, "..");
// A small marketplace folder that both agents can read: the plugin and the list each agent looks for.
const PARTS = ["plugins/osoji", ".claude-plugin/marketplace.json", ".agents/plugins/marketplace.json"];
const AGENTS = [
  { name: "Claude Code", bin: "claude", add: "install" },
  { name: "Codex", bin: "codex", add: "add" },
];

const WIN = process.platform === "win32";
/** Runs an agent's own command line. On Windows these are .cmd files, which need a shell. */
function run(bin: string, args: string[]) {
  const r = spawnSync(bin, WIN ? args.map((a) => `"${a}"`) : args, { encoding: "utf8", shell: WIN, timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
  return { ok: r.status === 0, text: `${r.stderr ?? ""}\n${r.stdout ?? ""}`.trim() };
}

/** Copies the plugin out of the npm cache, which npx may empty, and adds it to every agent found on this computer. */
export function installPlugin() {
  const dir = path.join(HOME, "plugin");
  const found = AGENTS.filter((a) => run(a.bin, ["--version"]).ok);
  if (!found.length) return { installed: [], failed: [] };
  rmSync(dir, { recursive: true, force: true });
  for (const part of PARTS) {
    mkdirSync(path.dirname(path.join(dir, part)), { recursive: true });
    cpSync(path.join(PACKAGE, part), path.join(dir, part), { recursive: true });
  }
  const installed: string[] = [];
  const failed: { agent: string; error: string }[] = [];
  for (const { name, bin, add } of found) {
    // An osoji marketplace added earlier from GitHub or osoji.sh has the same name, so it goes first.
    run(bin, ["plugin", "marketplace", "remove", "osoji"]);
    const market = run(bin, ["plugin", "marketplace", "add", dir]);
    const plugin = market.ok ? run(bin, ["plugin", add, "osoji@osoji"]) : market;
    plugin.ok ? installed.push(name) : failed.push({ agent: name, error: plugin.text.slice(0, 300) });
  }
  return { installed, failed };
}

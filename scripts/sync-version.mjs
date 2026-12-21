// Copies the version from package.json to the plugin manifests. `npm version` runs it.
import { readFileSync, writeFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
for (const file of [".claude-plugin/plugin.json", "plugins/osoji/.claude-plugin/plugin.json", "plugins/osoji/.codex-plugin/plugin.json"])
  writeFileSync(file, readFileSync(file, "utf8").replace(/"version": "[^"]+"/, `"version": "${version}"`));

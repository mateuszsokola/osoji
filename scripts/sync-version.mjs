// Copies the version from package.json to the plugin manifests, the marketplace tag (site/marketplace.json) and pins `npx osoji` to it. `npm version` runs it.
// Pinned, a stolen npm login cannot push new code to people who already installed the plugin.
import { readFileSync, writeFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const edit = (files, change) => {
  for (const file of files) writeFileSync(file, change(readFileSync(file, "utf8")));
};

edit([".claude-plugin/plugin.json", "plugins/osoji/.claude-plugin/plugin.json", "plugins/osoji/.codex-plugin/plugin.json"], (s) =>
  s.replace(/"version": "[^"]+"/, `"version": "${version}"`).replace(/"osoji(@[^"]+)?"(,\s*)"mcp"/, `"osoji@${version}"$2"mcp"`),
);
edit(["site/marketplace.json"], (s) => s.replace(/"ref": "[^"]+"/, `"ref": "v${version}"`));
edit(["plugins/osoji/.mcp.json"], (s) => s.replace(/"osoji(@[^"]+)?", "mcp"/, `"osoji@${version}", "mcp"`));
edit(["skills/osoji/SKILL.md", "plugins/osoji/skills/osoji/SKILL.md"], (s) => s.replace(/npx -y osoji(@[\w.-]+)?/g, `npx -y osoji@${version}`));

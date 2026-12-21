// Fails when a release tag and the version in package.json differ. Used by .github/workflows/publish.yml.
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const tag = process.argv[2];
if (tag !== `v${version}`) {
  console.error(`Tag ${tag || "(none)"} does not match package.json version ${version}. Expected v${version}. Nothing was published.`);
  process.exit(1);
}
console.log(`Tag ${tag} matches package.json.`);

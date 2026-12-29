// Opens an osoji address in the user's browser, in front. A web page cannot raise its own tab, so this does it from outside.
import { execFile, spawn } from "node:child_process";
import { APP_URL } from "./config.ts";

// macOS only: these browsers let another app pick a tab. It compares addresses here and returns only "yes" or "no".
// The first time, macOS asks the user whether the terminal may control the browser. No (or no answer): a new tab opens instead.
const SWITCH = `function run([base]) {
  for (const name of ["Google Chrome", "Brave Browser", "Microsoft Edge", "Vivaldi", "Chromium", "Safari"]) {
    try {
      const app = Application(name);
      if (!app.running()) continue;
      for (const w of app.windows()) {
        const at = w.tabs().findIndex((t) => { const u = t.url() || ""; return u === base || u.startsWith(base + "/"); });
        if (at < 0) continue;
        if (name === "Safari") w.currentTab = w.tabs[at];
        else w.activeTabIndex = at + 1;
        w.index = 1;
        app.activate();
        return "yes";
      }
    } catch (e) {}
  }
  return "no";
}`;

const switchTab = () =>
  new Promise<boolean>((resolve) => {
    if (process.platform !== "darwin") return resolve(false);
    execFile("osascript", ["-l", "JavaScript", "-e", SWITCH, APP_URL], { timeout: 15_000 }, (e, out) => resolve(!e && out.trim() === "yes"));
  });

export function openTab(url: string) {
  const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
  spawn(opener, [url], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
}

/** Brings the osoji tab to the front, or opens a new one at this address. */
export async function toFront(url: string): Promise<"switched" | "new tab"> {
  if (await switchTab()) return "switched";
  openTab(url);
  return "new tab";
}

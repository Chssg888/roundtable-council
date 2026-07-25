import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch (packageError) {
    const fallbackPaths = [
      process.env.PLAYWRIGHT_PATH,
      path.join(
        os.homedir(),
        ".cache",
        "codex-runtimes",
        "codex-primary-runtime",
        "dependencies",
        "node",
        "node_modules",
        "playwright",
        "index.mjs"
      )
    ].filter(Boolean);
    for (const candidate of fallbackPaths) {
      if (existsSync(candidate)) return import(pathToFileURL(candidate).href);
    }
    throw new Error(`未找到 Playwright。请先运行 npm install，或设置 PLAYWRIGHT_PATH。\n${packageError.message}`);
  }
}

function installedEdgePath() {
  const candidates = [
    process.env.EDGE_EXECUTABLE,
    process.env["ProgramFiles(x86)"] && path.join(process.env["ProgramFiles(x86)"], "Microsoft", "Edge", "Application", "msedge.exe"),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Microsoft", "Edge", "Application", "msedge.exe")
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || "";
}

export async function launchBrowser() {
  const { chromium } = await loadPlaywright();
  const executablePath = installedEdgePath();
  return chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {})
  });
}

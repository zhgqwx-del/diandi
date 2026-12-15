import assert from "node:assert/strict";
import { globSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [agentRoot, origin, evidenceDirectory, ...extra] = process.argv.slice(2);
assert.ok(agentRoot && origin && evidenceDirectory && extra.length === 0,
  "Usage: node check-browser.mjs <extracted-agent-dir> <H5-origin> <evidence-dir>");
const upstream = new URL(origin);
assert.equal(upstream.origin, origin);
assert.equal(upstream.protocol, "http:");
assert.equal(upstream.hostname, "127.0.0.1");
assert.ok(upstream.port);

const viteFile = globSync(`${resolve(agentRoot)}/node_modules/.pnpm/vite@*/node_modules/vite/dist/node/index.js`)[0];
assert.ok(viteFile, "Expected Vite in the extracted Agent lockfile dependencies");
const { createServer: createVite, version: viteVersion } = await import(pathToFileURL(viteFile).href);
const playwrightRoot = process.env.DIANDI022_PLAYWRIGHT ??
  join(homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core");
const require = createRequire(join(resolve(playwrightRoot), "package.json"));
const { chromium } = require("./");
const { version: playwrightVersion } = require("./package.json");
const executablePath = process.env.DIANDI022_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let browserOrigin;
const vite = await createVite({ root: resolve(agentRoot), appType: "custom", configFile: false, logLevel: "silent", server: {
  host: "127.0.0.1", port: 0, hmr: false, cors: false, proxy: { "^/": {
    target: upstream.origin, changeOrigin: true,
    configure(proxy) {
      proxy.on("proxyReq", (outgoing, incoming) => {
        if (browserOrigin && incoming.headers.origin === browserOrigin) outgoing.setHeader("Origin", upstream.origin);
      });
    },
  } },
} });

let browser;
try {
  await vite.listen();
  browserOrigin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath, headless: true, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
    args: ["--disable-background-networking", "--disable-component-update", "--no-first-run"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.route("**/*", route => new URL(route.request().url()).origin === browserOrigin ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors = [];
  let posts = 0;
  page.on("pageerror", error => errors.push(error.name));
  const recordPost = request => request.method() === "POST" && /\/api\/diandi\/drinks\/[^/]+$/.test(new URL(request.url()).pathname);
  page.on("request", request => { if (recordPost(request)) posts++; });
  assert.equal((await page.goto(browserOrigin))?.status(), 200);
  await page.getByRole("button", { name: "点滴记录" }).click();
  await page.locator("#diandi-amount").fill("227");
  await page.locator("#diandi-request-feedback").uncheck();
  const [save] = await Promise.all([page.waitForResponse(response => recordPost(response.request())),
    page.getByRole("button", { name: "保存", exact: true }).click()]);
  assert.equal(save.status(), 200);
  const recorded = await save.json();
  assert.equal(recorded.receipt?.status, "committed");
  assert.equal(recorded.record?.amount, "227");
  assert.equal(recorded.feedback?.status, "skipped");
  await page.locator("#diandi-save-state").filter({ hasText: "已保存" }).waitFor();
  assert.equal(posts, 1);
  assert.deepEqual(errors, []);
  await mkdir(evidenceDirectory, { recursive: true });
  await page.screenshot({ path: join(evidenceDirectory, "fresh-install-h5.png") });
  console.log("DIANDI-022 Chrome " + JSON.stringify({ browser: browser.version(), vite: viteVersion, playwright: playwrightVersion,
    viewport: "1280x800", committed: true, http: save.status(), feedback: "skipped", posts, pageErrors: errors.length }));
} finally {
  try { await browser?.close(); }
  finally { await vite.close(); }
}

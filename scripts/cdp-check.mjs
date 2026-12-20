// 用 Chrome DevTools Protocol 真浏览器校验页面：加载、等真实时间、收集异常、抓 innerText、截图
// 用法： node cdp-check.mjs <url> <shot.png|-> <waitMs> [evalExpr]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const url = process.argv[2];
const shot = process.argv[3];
const waitMs = Number(process.argv[4] || 9000);
const evalExpr = process.argv[5] || "";
const port = 9400 + Math.floor(Math.random() * 400);
const prof = path.join(here, "prof-cdp-" + port);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const proc = spawn(
  CHROME,
  [
    "--headless",
    "--disable-gpu",
    "--no-sandbox",
    "--no-first-run",
    "--disable-extensions",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${prof}`,
    "--window-size=1440,1000",
    "about:blank",
  ],
  { stdio: "ignore", detached: false }
);

async function getTargets() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === "page");
      if (page && page.webSocketDebuggerUrl) return page;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error("Chrome DevTools 没起来");
}

const target = await getTargets();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});

let seq = 0;
const pending = new Map();
const events = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) rej(new Error(msg.error.message));
    else res(msg.result);
  } else if (msg.method) {
    events.push(msg);
  }
};
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Network.enable");

await send("Page.navigate", { url });
await sleep(waitMs);

const errors = [];
for (const e of events) {
  if (e.method === "Runtime.exceptionThrown") {
    const d = e.params.exceptionDetails;
    errors.push("EXCEPTION: " + (d.exception?.description || d.text || "").split("\n").slice(0, 3).join(" | "));
  } else if (e.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(e.params.type)) {
    errors.push(`CONSOLE.${e.params.type}: ` + e.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
  } else if (e.method === "Log.entryAdded" && ["error"].includes(e.params.entry.level)) {
    errors.push(`LOG.${e.params.entry.level}: ${e.params.entry.text} ${e.params.entry.url || ""}`);
  }
}

async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error("eval failed: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}

const info = await evaluate(`(() => {
  const q = (s) => Array.from(document.querySelectorAll(s));
  return JSON.stringify({
    title: document.title,
    text: document.body.innerText.replace(/\\n{2,}/g, "\\n").slice(0, 2600),
    counts: {
      boardRows: q(".board tbody tr").length,
      tanks: q(".tank").length,
      mechs: q(".mech").length,
      mints: q(".mint").length,
      copybtns: q(".copybtn").length,
      errBanner: q(".banner.err").length,
      warnBanner: q(".banner.warn").length,
      toasts: q(".toast").length,
    },
    hstat: q(".hstat b").map((n) => n.innerText),
    heroMcap: (document.querySelector(".hc-mcap b") || {}).innerText || "",
    leaderSym: (document.querySelector(".hc-sym") || {}).innerText || "",
    firstRow: (document.querySelector(".board tbody tr") || {}).innerText || "",
    scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
  });
})()`);
console.log(info);
if (evalExpr) {
  const out = await evaluate(evalExpr);
  console.log("EVAL:", typeof out === "string" ? out : JSON.stringify(out));
}
console.log("ERRORS:", errors.length ? "\n" + errors.slice(0, 20).join("\n") : "none");

if (shot && shot !== "-") {
  const metrics = await send("Page.getLayoutMetrics");
  const W = Number(process.env.CDP_W || 1440);
  const h = Math.min(Math.max(1000, Math.ceil(metrics.cssContentSize.height)), 5200);
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: h, deviceScaleFactor: 1, mobile: W < 600 });
  await sleep(600);
  const overflow = await evaluate(`JSON.stringify({scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth})`);
  console.log("overflow-check:", overflow);
  const pic = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  fs.writeFileSync(shot, Buffer.from(pic.data, "base64"));
  console.log("shot:", shot, fs.statSync(shot).size, "bytes", "contentH=", h, "W=", W);
}

ws.close();
proc.kill();
await sleep(300);
try {
  fs.rmSync(prof, { recursive: true, force: true });
} catch (_) {}
process.exit(0);
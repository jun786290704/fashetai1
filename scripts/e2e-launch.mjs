// 端到端：真 Chrome 打开 dist/launch.html，注入桥接测试网私钥的 EIP-1193 钱包，走完整发射流程
// 用法： $env:DEPLOYER_KEY="0x..."; node e2e-launch.mjs
import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JsonRpcProvider, Wallet, Contract } from "ethers";

const here = path.dirname(fileURLToPath(import.meta.url));
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const RPC = "https://bsc-testnet-rpc.publicnode.com";
const FACTORY = "0x9961eDEdBccc77c642a1f253d19FD19094177018";
const PAGE = "file:///C:/Users/Administrator/Doubao/chats/2026-12-15/new-chat-1/frontend/dist/launch.html";
const KEY = process.env.DEPLOYER_KEY;
if (!KEY) throw new Error("缺少 DEPLOYER_KEY");
const provider = new JsonRpcProvider(RPC, 97, { staticNetwork: true });
const wallet = new Wallet(KEY, provider);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------------- 本地 JSON-RPC 代理（EIP-1193 后端）
const PROXY_PORT = 18999;
const server = http.createServer((req, res) => {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    return res.end();
  }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    let j;
    try {
      j = JSON.parse(body);
    } catch (_) {
      res.writeHead(400, cors);
      return res.end("bad json");
    }
    const out = await handleRpc(j);
    res.writeHead(200, { ...cors, "content-type": "application/json" });
    res.end(JSON.stringify(out));
  });
});
async function handleRpc(j) {
  const { id, method, params = [] } = j;
  try {
    if (method === "eth_chainId") return { jsonrpc: "2.0", id, result: "0x61" };
    if (method === "net_version") return { jsonrpc: "2.0", id, result: "97" };
    if (method === "eth_accounts" || method === "eth_requestAccounts") return { jsonrpc: "2.0", id, result: [wallet.address] };
    if (method === "eth_sendTransaction") {
      const t = params[0];
      const req = { to: t.to, value: t.value ? BigInt(t.value) : 0n, data: t.data ?? t.input ?? "0x" };
      if (t.gas) req.gasLimit = BigInt(t.gas);
      log("wallet.sign → eth_sendTransaction to", t.to, "value", req.value.toString(), "dataLen", req.data.length, "gas", t.gas);
      const tx = await wallet.sendTransaction(req);
      log("broadcast tx", tx.hash);
      return { jsonrpc: "2.0", id, result: tx.hash };
    }
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const rj = await r.json();
    return { ...rj, id };
  } catch (e) {
    log("rpc error", method, e.shortMessage || e.message);
    return { jsonrpc: "2.0", id, error: { code: e.code || -32000, message: e.shortMessage || e.message || String(e), data: e.data } };
  }
}
await new Promise((r) => server.listen(PROXY_PORT, "127.0.0.1", r));

// ---------------- Chrome + CDP
const PORT = 9650;
const prof = path.join(here, "prof-e2e");
const proc = spawn(CHROME, ["--headless", "--disable-gpu", "--no-sandbox", "--no-first-run", "--disable-extensions", `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, "--window-size=1440,1000", "about:blank"], { stdio: "ignore" });
async function getTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) return page;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error("chrome devtools 未启动");
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pending = new Map();
const events = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(m.error.message)) : res(m.result);
  } else if (m.method) events.push(m);
};
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error("eval: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
const shot = async (file) => {
  const m = await send("Page.getLayoutMetrics");
  const h = Math.min(Math.max(1000, Math.ceil(m.cssContentSize.height)), 3600);
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: h, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const pic = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  fs.writeFileSync(file, Buffer.from(pic.data, "base64"));
  await send("Emulation.clearDeviceMetricsOverride");
};

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");

const inject = `(() => {
  const ADDR = ${JSON.stringify(wallet.address.toLowerCase()).replace(/"/g, '"')};
  const proxy = (method, params) => fetch("http://127.0.0.1:${PROXY_PORT}/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: Date.now() + Math.floor(Math.random()*1000), method, params: params || [] }) }).then(r => r.json()).then(j => { if (j.error) { const e = new Error(j.error.message); e.code = j.error.code; e.data = j.error.data; throw e; } return j.result; });
  const listeners = {};
  const eth = {
    isMetaMask: true,
    request: async ({ method, params }) => {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [ADDR];
      if (method === "eth_chainId") return "0x61";
      return proxy(method, params);
    },
    on: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeListener: () => {},
  };
  Object.defineProperty(window, "ethereum", { value: eth, configurable: true, writable: true });
  try { delete window.okxwallet; } catch (_) {}
})();`;
await send("Page.addScriptToEvaluateOnNewDocument", { source: inject });
await send("Page.navigate", { url: PAGE });
await sleep(8000);

const counts0 = await evaluate(`JSON.stringify({mints: document.querySelectorAll(".mint").length, walletBtn: document.querySelector(".topbar-right .btn")?.innerText})`);
log("page loaded:", counts0);

// 1) 连接钱包
await evaluate(`(() => { const b = Array.from(document.querySelectorAll(".topbar-right .btn")).find(x => x.innerText.includes("连接钱包")); if (!b) return "no-btn"; b.click(); return "clicked"; })()`);
await sleep(2500);
log("after connect:", await evaluate(`document.querySelector(".wallet-pill")?.innerText || document.querySelector(".topbar-right")?.innerText`));

// 2) 填表
const fill = await evaluate(`(() => {
  const setVal = (el, v) => { const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
  const f = document.querySelector(".launch-form");
  setVal(f.querySelector('[name=name]'), "羊王全税测试");
  setVal(f.querySelector('[name=symbol]'), "GTAX");
  setVal(f.querySelector('[name=desc]'), "全税进金库参数端到端测试");
  setVal(f.querySelector('[name=buy]'), "0.005");
  setVal(f.querySelector('[name=twitter]'), "https://x.com/goatking");
  // range: 用原生 setter 改值后派发 input
  const range = f.querySelector('[name=tax]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(range, "3"); range.dispatchEvent(new Event("input", { bubbles: true }));
  f.querySelector('[name=agree]').click();
  return JSON.stringify({ name: f.querySelector('[name=name]').value, symbol: f.querySelector('[name=symbol]').value, buy: f.querySelector('[name=buy]').value, tax: f.querySelector("[name=tax]").value, agree: f.querySelector("[name=agree]").checked, btnDisabled: f.querySelector("button[type=submit]").disabled, preview: document.querySelector(".pv-sym")?.innerText, previewTax: Array.from(document.querySelectorAll(".preview .kv dd")).map(x=>x.innerText).join(" | ") });
})()`);
log("form filled:", fill);

// 3) 提交
await evaluate(`document.querySelector(".launch-form button[type=submit]").click()`);

// 4) 轮询进度
let result = null;
let lastText = "";
const t0 = Date.now();
while (Date.now() - t0 < 150000) {
  await sleep(1500);
  const s = await evaluate(`JSON.stringify({ modal: document.querySelector(".modal")?.innerText || "", done: !!document.querySelector(".result"), err: !!document.querySelector(".modal-err"), toasts: Array.from(document.querySelectorAll(".toast")).map(t=>t.innerText) })`);
  const o = JSON.parse(s);
  if (o.modal && o.modal !== lastText) {
    lastText = o.modal;
    log("modal ▸", o.modal.replace(/\\n/g, " ⏎ ").slice(0, 400));
  }
  if (o.toasts.length) log("toast ▸", o.toasts.join(" / "));
  if (o.done || o.err) { result = o; break; }
}
log("RESULT:", result ? JSON.stringify(result).slice(0, 1200) : "TIMEOUT");
await shot(path.join(here, "e2e-result.png"));

const errs = events.filter((e) => e.method === "Runtime.exceptionThrown").map((e) => e.params.exceptionDetails.exception?.description?.split("\n")[0] || e.params.exceptionDetails.text);
log("page exceptions:", errs.length ? errs.join(" ;; ") : "none");

// 5) 读链验证
try {
  const fac = new Contract(FACTORY, ["function deploymentsLength() view returns (uint256)", "function deploymentAt(uint256) view returns (address vault,address coin,address creator,uint256 createdAt)"], provider);
  const n = Number(await fac.deploymentsLength());
  log("factory.deploymentsLength =", n);
  for (let i = Math.max(0, n - 2); i < n; i++) {
    const d = await fac.deploymentAt(i);
    log(`  #${i} vault=${d.vault} coin=${d.coin} creator=${d.creator}`);
  }
  const bal = await provider.getBalance(wallet.address);
  log("wallet balance =", (Number(bal) / 1e18).toFixed(6));
} catch (e) {
  log("chain verify error", e.message);
}

ws.close();
proc.kill();
server.close();
await sleep(400);
try { fs.rmSync(prof, { recursive: true, force: true }); } catch (_) {}
process.exit(0);
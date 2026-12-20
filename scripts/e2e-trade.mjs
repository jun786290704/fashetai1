// 端到端：真 Chrome 打开 dist/home.html，注入桥接测试网私钥的 EIP-1193 钱包，在买卖弹窗里买入第一行代币（小金额）
// 用法： $env:DEPLOYER_KEY="0x..."; node scripts/e2e-trade.mjs [SYMBOL] [BNB_AMOUNT]
import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JsonRpcProvider, Wallet, Contract } from "ethers";

const here = path.dirname(fileURLToPath(import.meta.url));
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const RPC = "https://bsc-testnet-rpc.publicnode.com";
const PAGE = "file:///C:/Users/Administrator/Doubao/chats/2026-12-15/new-chat-1/frontend/dist/home.html";
const SYMBOL = process.argv[2] || "GROCK";
const AMT = process.argv[3] || "0.002";
const SIDE = process.argv[4] || "buy";
const KEY = process.env.DEPLOYER_KEY;
if (!KEY) throw new Error("缺少 DEPLOYER_KEY");
const provider = new JsonRpcProvider(RPC, 97, { staticNetwork: true });
const wallet = new Wallet(KEY, provider);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------------- 本地 JSON-RPC 代理（EIP-1193 后端）
const PROXY_PORT = 18998;
const server = http.createServer((req, res) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, OPTIONS" };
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
    if (method === "eth_maxPriorityFeePerGas") return { jsonrpc: "2.0", id, result: "0x0" };
    if (method === "eth_sendTransaction") {
      const t = params[0];
      const req = { to: t.to, value: t.value ? BigInt(t.value) : 0n, data: t.data ?? t.input ?? "0x" };
      if (t.gas) req.gasLimit = BigInt(t.gas);
      log("wallet.sign → eth_sendTransaction to", t.to, "value", req.value.toString(), "dataLen", req.data.length, "gas", t.gas ? BigInt(t.gas).toString() : "(auto)");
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
const PORT = 9651;
const prof = path.join(here, "..", "preview", "prof-e2e-trade");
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

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");

const inject = `(() => {
  const ADDR = ${JSON.stringify(wallet.address.toLowerCase())};
  const proxy = (method, params) => fetch("http://127.0.0.1:${PROXY_PORT}/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: Date.now() + Math.floor(Math.random()*1000), method, params: params || [] }) }).then(r => r.json()).then(j => { if (j.error) { const e = new Error(j.error.message); e.code = j.error.code; e.data = j.error.data; throw e; } return j.result; });
  const eth = {
    isMetaMask: true,
    request: async ({ method, params }) => {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [ADDR];
      if (method === "eth_chainId") return "0x61";
      return proxy(method, params);
    },
    on: () => {},
    removeListener: () => {},
  };
  Object.defineProperty(window, "ethereum", { value: eth, configurable: true, writable: true });
  try { delete window.okxwallet; } catch (_) {}
})();`;
await send("Page.addScriptToEvaluateOnNewDocument", { source: inject });
await send("Page.navigate", { url: PAGE });

// 等榜单渲染出来（最多 25s）
let rows = 0;
for (let i = 0; i < 25 && !rows; i++) {
  await sleep(1000);
  rows = await evaluate(`document.querySelectorAll(".board tbody tr").length`);
}
log("board rows:", rows);
if (!rows) throw new Error("榜单没加载出来");

// 连接钱包
await evaluate(`(() => { const b = Array.from(document.querySelectorAll(".topbar-right .btn")).find(x => x.innerText.includes("连接钱包")); if (b) b.click(); return !!b; })()`);
await sleep(2000);
log("wallet:", (await evaluate(`document.querySelector(".wallet-pill")?.innerText || "none"`)).replace(/\n/g, " "));

// 找到 SYMBOL 那一行的 买卖 按钮
const opened = await evaluate(`(() => {
  const tr = Array.from(document.querySelectorAll(".board tbody tr")).find(r => r.innerText.includes(${JSON.stringify(SYMBOL)}));
  if (!tr) return "row-not-found";
  const b = tr.querySelector(".btn-xs");
  if (!b) return "btn-not-found";
  b.click();
  return "ok";
})()`);
log("open trade modal:", opened);
await sleep(1500);
if (SIDE === "sell") {
  await evaluate(`(() => { const b = Array.from(document.querySelectorAll(".trade-modal .tm-tabs button")).find(x => x.innerText.includes("卖出")); if (b) b.click(); return !!b; })()`);
  await sleep(1500);
}

// 填金额
const filled = await evaluate(`(() => {
  const m = document.querySelector(".trade-modal");
  if (!m) return "no-modal";
  const inp = m.querySelector("[name=tradeAmount]");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(inp, ${JSON.stringify(AMT)});
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  return "set " + inp.value;
})()`);
log("amount:", filled);
await sleep(3500);
log("modal ▸", (await evaluate(`document.querySelector(".trade-modal")?.innerText || "none"`)).replace(/\n+/g, " | ").slice(0, 520));

// 点提交
await evaluate(`(() => { const b = document.querySelector(".trade-modal .btn-block"); if (!b) return "no-btn"; if (b.disabled) return "disabled"; b.click(); return "clicked"; })()`);
let finalText = "";
const t0 = Date.now();
while (Date.now() - t0 < 120000) {
  await sleep(1500);
  const s = JSON.parse(await evaluate(`JSON.stringify({ txt: document.querySelector(".trade-modal")?.innerText || "", ok: !!document.querySelector(".trade-modal .result"), err: !!document.querySelector(".trade-modal .modal-err") })`));
  if (s.txt && s.txt !== finalText) {
    finalText = s.txt;
    log("modal ▸", s.txt.replace(/\n+/g, " | ").slice(0, 420));
  }
  if (s.ok || s.err) break;
}
await sleep(500);
try {
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const pic = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(here, "..", "preview", "trade-success.png"), Buffer.from(pic.data, "base64"));
} catch (_) {}
const errs = events.filter((e) => e.method === "Runtime.exceptionThrown").map((e) => e.params.exceptionDetails.exception?.description?.split("\n")[0] || e.params.exceptionDetails.text);
log("page exceptions:", errs.length ? errs.join(" ;; ") : "none");

// 链上对账（GROCK 是本次测试的目标代币）
try {
  const GROCK = "0xE2b3F549f0879de9240f9f7F82026463f1547777";
  const t = new Contract(GROCK, ["function balanceOf(address) view returns (uint256)", "function symbol() view returns (string)"], provider);
  const [bal, sym] = await Promise.all([t.balanceOf(wallet.address), t.symbol()]);
  log(`wallet ${sym} balance =`, (Number(bal) / 1e18).toFixed(2), "枚");
  log("wallet BNB balance =", (Number(await provider.getBalance(wallet.address)) / 1e18).toFixed(6));
} catch (e) {
  log("chain verify error", e.message);
}

ws.close();
proc.kill();
server.close();
await sleep(500);
try { fs.rmSync(prof, { recursive: true, force: true }); } catch (_) {}
process.exit(0);
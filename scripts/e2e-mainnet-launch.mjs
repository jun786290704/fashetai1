// 主网端到端：真 Chrome 打开 dist/launch.html（切换到 BSC 主网预设），注入测试网私钥钱包（同一个部署钱包），
// 上传真实图片 → IPFS 元数据 → 通过 flap.sh 官方主网 VaultPortal 发射（首买 0）→ 链上校验
// 用法： $env:DEPLOYER_KEY="0x..."; node scripts/e2e-mainnet-launch.mjs
import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JsonRpcProvider, Wallet, Contract, Interface, formatEther } from "ethers";

const here = path.dirname(fileURLToPath(import.meta.url));
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const RPC = "https://bsc-dataseed.bnbchain.org";
const RPC_ALT = "https://bsc-rpc.publicnode.com";
const FACTORY = "0xE589384E73c4dd7C8B5292d11fA7063f8BF23cE4";
const PORTAL = "0x90497450f2a706f1951b5bdda52B4E5d16f34C06";
const PAGE = "file:///C:/Users/Administrator/Doubao/chats/2026-12-15/new-chat-1/frontend/dist/launch.html";
const KEY = process.env.DEPLOYER_KEY;
if (!KEY) throw new Error("缺少 DEPLOYER_KEY");
const provider = new JsonRpcProvider(RPC_ALT, 56, { staticNetwork: true });
const wallet = new Wallet(KEY, provider);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const IMG_PATH = path.join(here, "..", "preview", "goat-king-logo.png");
if (!fs.existsSync(IMG_PATH)) throw new Error("找不到测试图片 " + IMG_PATH);

const PROXY_PORT = 19002;
const server = http.createServer((req, res) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, OPTIONS" };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    let j;
    try { j = JSON.parse(body); } catch (_) { res.writeHead(400, cors); return res.end("bad json"); }
    const out = await handleRpc(j);
    res.writeHead(200, { ...cors, "content-type": "application/json" });
    res.end(JSON.stringify(out));
  });
});
async function handleRpc(j) {
  const { id, method, params = [] } = j;
  try {
    if (method === "eth_chainId") return { jsonrpc: "2.0", id, result: "0x38" };
    if (method === "net_version") return { jsonrpc: "2.0", id, result: "56" };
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
    const r = await fetch(RPC_ALT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const rj = await r.json();
    return { ...rj, id };
  } catch (e) {
    log("rpc error", method, e.shortMessage || e.message);
    return { jsonrpc: "2.0", id, error: { code: e.code || -32000, message: e.shortMessage || e.message || String(e), data: e.data } };
  }
}
await new Promise((r) => server.listen(PROXY_PORT, "127.0.0.1", r));

const PORT = 9662;
const prof = path.join(here, "prof-e2e-mainnet");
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
await send("DOM.enable");
await send("Log.enable");

const pre = `(() => {
  try { localStorage.setItem("goatking.cfg.v3", JSON.stringify({ chainId: 56 })); localStorage.removeItem("goatking.mine.v3"); } catch (_) {}
})();`;
const inject = `(() => {
  const ADDR = ${JSON.stringify(wallet.address.toLowerCase())};
  const proxy = (method, params) => fetch("http://127.0.0.1:${PROXY_PORT}/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: Date.now() + Math.floor(Math.random()*1000), method, params: params || [] }) }).then(r => r.json()).then(j => { if (j.error) { const e = new Error(j.error.message); e.code = j.error.code; e.data = j.error.data; throw e; } return j.result; });
  const listeners = {};
  const eth = {
    isMetaMask: true,
    request: async ({ method, params }) => {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [ADDR];
      if (method === "eth_chainId") return "0x38";
      if (method === "wallet_switchEthereumChain") return null;
      return proxy(method, params);
    },
    on: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeListener: () => {},
  };
  Object.defineProperty(window, "ethereum", { value: eth, configurable: true, writable: true });
  try { delete window.okxwallet; } catch (_) {}
})();`;
await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
await send("Page.addScriptToEvaluateOnNewDocument", { source: inject });
await send("Page.navigate", { url: PAGE });
await sleep(9000);

log("network label:", await evaluate(`document.querySelector(".topbar .chip, .topbar-right .chip, .chip")?.innerText || ""`));

// 1) 连接钱包
await evaluate(`(() => { const b = Array.from(document.querySelectorAll(".topbar-right .btn")).find(x => x.innerText.includes("连接钱包")); if (b) b.click(); return !!b; })()`);
await sleep(3500);
log("wallet:", await evaluate(`document.querySelector(".wallet-pill")?.innerText || document.querySelector(".topbar-right")?.innerText`));

// 2) 塞真实 Logo 图片
const doc = await send("DOM.getDocument", { depth: -1 });
const node = await send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: 'input[name="image"]' });
if (!node.nodeId) throw new Error("找不到 input[name=image]");
await send("DOM.setFileInputFiles", { nodeId: node.nodeId, files: [IMG_PATH] });
await sleep(3000);
log("image picked:", await evaluate(`JSON.stringify({ dropImg: !!document.querySelector(".img-drop img"), w: document.querySelector(".img-drop img")?.naturalWidth, h: document.querySelector(".img-drop img")?.naturalHeight, pvLogo: !!document.querySelector(".pv-logo"), pvW: document.querySelector(".pv-logo")?.naturalWidth })`));

// 3) 填表（首买 0）
const fill = await evaluate(`(() => {
  const setVal = (el, v) => { const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
  const f = document.querySelector(".launch-form");
  setVal(f.querySelector('[name=name]'), "羊王");
  setVal(f.querySelector('[name=symbol]'), "GOATKING");
  setVal(f.querySelector('[name=desc]'), "羊王 · web3链游发射平台官方代币；税 5%：平台维护 10% / 回购羊王 20% / 本币销毁 40% + 托底 30%");
  setVal(f.querySelector('[name=buy]'), "0");
  f.querySelector('[name=agree]').click();
  return JSON.stringify({ name: f.querySelector('[name=name]').value, symbol: f.querySelector('[name=symbol]').value, buy: f.querySelector('[name=buy]').value, agree: f.querySelector('[name=agree]').checked, btnDisabled: f.querySelector("button[type=submit]").disabled, pvBuy: Array.from(document.querySelectorAll(".preview .kv dt")).findIndex(x=>x.innerText.includes("首买")) });
})()`);
log("form filled:", fill);
log("preview first-buy:", await evaluate(`(() => { const dts = Array.from(document.querySelectorAll(".preview .kv dt")); const i = dts.findIndex(x => x.innerText.includes("首买")); return i >= 0 ? dts[i].nextElementSibling.innerText : ""; })()`));
await shot(path.join(here, "e2e-mainnet-picked.png"));

// 4) 提交
await evaluate(`document.querySelector(".launch-form button[type=submit]").click()`);
let result = null, lastText = "";
const t0 = Date.now();
while (Date.now() - t0 < 180000) {
  await sleep(1500);
  const s = await evaluate(`JSON.stringify({ modal: document.querySelector(".modal")?.innerText || "", done: !!document.querySelector(".result"), err: !!document.querySelector(".modal-err"), toasts: Array.from(document.querySelectorAll(".toast")).map(t=>t.innerText) })`);
  const o = JSON.parse(s);
  if (o.modal && o.modal !== lastText) { lastText = o.modal; log("modal ▸", o.modal.replace(/\n/g, " ⏎ ").slice(0, 420)); }
  if (o.toasts.length) log("toast ▸", o.toasts.join(" / "));
  if (o.done || o.err) { result = o; break; }
}
log("RESULT:", result ? JSON.stringify(result).slice(0, 1400) : "TIMEOUT");
await shot(path.join(here, "e2e-mainnet-result.png"));
const errs = events.filter((e) => e.method === "Runtime.exceptionThrown").map((e) => e.params.exceptionDetails.exception?.description?.split("\n")[0] || e.params.exceptionDetails.text);
log("page exceptions:", errs.length ? errs.join(" ;; ") : "none");

// 5) 链上校验
try {
  const mine = await evaluate(`localStorage.getItem("goatking.mine.v3") || "[]"`);
  const rec = (JSON.parse(mine) || [])[0] || {};
  log("mine record:", JSON.stringify({ token: rec.token, vault: rec.vault, tx: rec.tx, meta: rec.meta, imageThumb: rec.image ? rec.image.slice(0, 30) + "…" : "" }));
  if (rec.meta) {
    const g = await fetch("https://gateway.pinata.cloud/ipfs/" + rec.meta);
    const gj = await g.json();
    log("metadata via gateway:", g.status, JSON.stringify(gj).slice(0, 420));
    const imgUrl = String(gj.image || "").replace(/^ipfs:\/\//, "");
    if (imgUrl) {
      const gr = await fetch("https://gateway.pinata.cloud/ipfs/" + imgUrl);
      const buf = Buffer.from(await gr.arrayBuffer());
      log("image via gateway:", gr.status, "bytes", buf.length, "isPng", buf.slice(0, 8).toString("hex") === "89504e470d0a1a0a");
    }
  }
  if (rec.tx) {
    const r = await provider.getTransactionReceipt(rec.tx);
    const t = await provider.getTransaction(rec.tx);
    const cidHex = rec.meta ? Buffer.from(rec.meta, "utf8").toString("hex") : "";
    log("tx:", rec.tx, "status", r.status, "block", r.blockNumber, "gasUsed", r.gasUsed.toString(), "value", t.value.toString(), "metaInCalldata", cidHex ? t.data.toLowerCase().includes(cidHex) : false);
  }
  if (rec.token) {
    const erc = new Contract(rec.token, ["function name() view returns(string)", "function symbol() view returns(string)", "function totalSupply() view returns(uint256)", "function balanceOf(address) view returns(uint256)"], provider);
    log("token:", await erc.name(), await erc.symbol(), "supply", (await erc.totalSupply()).toString(), "creatorBalance", (await erc.balanceOf(wallet.address)).toString());
  }
  const fac = new Contract(FACTORY, ["function deploymentsLength() view returns (uint256)", "function deploymentAt(uint256) view returns (address vault,address coin,address creator,uint256 createdAt)"], provider);
  const n = Number(await fac.deploymentsLength());
  log("factory.deploymentsLength =", n);
  if (n > 0) { const d = await fac.deploymentAt(n - 1); log(`  #${n - 1} vault=${d.vault} coin=${d.coin} creator=${d.creator}`); }
  log("wallet balance =", formatEther(await provider.getBalance(wallet.address)));
} catch (e) { log("chain verify error", e.message); }

ws.close();
proc.kill();
server.close();
await sleep(400);
try { fs.rmSync(prof, { recursive: true, force: true }); } catch (_) {}
process.exit(0);
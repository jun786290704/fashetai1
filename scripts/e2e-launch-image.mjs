// 端到端：真 Chrome 打开 dist/launch.html，注入测试网私钥钱包，上传真实图片 → IPFS 元数据 → 发射代币 → 链上校验
// 用法： $env:DEPLOYER_KEY="0x..."; node scripts/e2e-launch-image.mjs
import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JsonRpcProvider, Wallet, Contract, Interface } from "ethers";

const here = path.dirname(fileURLToPath(import.meta.url));
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const RPC = "https://bsc-testnet-rpc.publicnode.com";
const FACTORY = "0x7E5A343378146079B20D940938E58077A3A9E715";
const PORTAL = "0x027e3704fC5C16522e9393d04C60A3ac5c0d775f";
const PAGE = "file:///C:/Users/Administrator/Doubao/chats/2026-12-15/new-chat-1/frontend/dist/launch.html";
const KEY = process.env.DEPLOYER_KEY;
if (!KEY) throw new Error("缺少 DEPLOYER_KEY");
const provider = new JsonRpcProvider(RPC, 97, { staticNetwork: true });
const wallet = new Wallet(KEY, provider);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// 测试图片：取仓库 preview 里的一张真实截图（非正方形，用来验证 512×512 居中裁切）
const IMG_PATH = path.join(here, "..", "preview", "docs-900.png");
if (!fs.existsSync(IMG_PATH)) throw new Error("找不到测试图片 " + IMG_PATH);

// ---------------- 本地 JSON-RPC 代理（EIP-1193 后端）
const PROXY_PORT = 19001;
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
const PORT = 9661;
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
await send("DOM.enable");
await send("Log.enable");

const inject = `(() => {
  const ADDR = ${JSON.stringify(wallet.address.toLowerCase())};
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

// 1) 连接钱包
await evaluate(`(() => { const b = Array.from(document.querySelectorAll(".topbar-right .btn")).find(x => x.innerText.includes("连接钱包")); if (b) b.click(); return !!b; })()`);
await sleep(2500);
log("wallet:", await evaluate(`document.querySelector(".wallet-pill")?.innerText || document.querySelector(".topbar-right")?.innerText`));

// 2) 通过 CDP 给 file input 塞真实文件，触发页面 change → 裁切 → 预览
const doc = await send("DOM.getDocument", { depth: -1 });
const node = await send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: 'input[name="image"]' });
if (!node.nodeId) throw new Error("找不到 input[name=image]");
await send("DOM.setFileInputFiles", { nodeId: node.nodeId, files: [IMG_PATH] });
await sleep(2500);
const imgState = await evaluate(`JSON.stringify({ dropImg: !!document.querySelector(".img-drop img"), w: document.querySelector(".img-drop img")?.naturalWidth, h: document.querySelector(".img-drop img")?.naturalHeight, pvLogo: !!document.querySelector(".pv-logo"), pvW: document.querySelector(".pv-logo")?.naturalWidth, hint: document.querySelector(".img-up-side p")?.innerText })`);
log("image picked:", imgState);

// 3) 填表
const fill = await evaluate(`(() => {
  const setVal = (el, v) => { const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
  const f = document.querySelector(".launch-form");
  setVal(f.querySelector('[name=name]'), "羊王头像测试");
  setVal(f.querySelector('[name=symbol]'), "GOATIMG");
  setVal(f.querySelector('[name=desc]'), "图片上传 + IPFS 元数据端到端测试");
  setVal(f.querySelector('[name=buy]'), "0.005");
  setVal(f.querySelector('[name=twitter]'), "https://x.com/goatking");
  setVal(f.querySelector('[name=telegram]'), "https://t.me/goatking");
  f.querySelector('[name=agree]').click();
  return JSON.stringify({ name: f.querySelector('[name=name]').value, symbol: f.querySelector('[name=symbol]').value, buy: f.querySelector('[name=buy]').value, agree: f.querySelector('[name=agree]').checked, btnDisabled: f.querySelector("button[type=submit]").disabled });
})()`);
log("form filled:", fill);
await shot(path.join(here, "e2e-image-picked.png"));

// 4) 提交
await evaluate(`document.querySelector(".launch-form button[type=submit]").click()`);

let result = null;
let lastText = "";
const t0 = Date.now();
while (Date.now() - t0 < 180000) {
  await sleep(1500);
  const s = await evaluate(`JSON.stringify({ modal: document.querySelector(".modal")?.innerText || "", done: !!document.querySelector(".result"), err: !!document.querySelector(".modal-err"), toasts: Array.from(document.querySelectorAll(".toast")).map(t=>t.innerText), btn: document.querySelector(".launch-form button[type=submit]")?.innerText })`);
  const o = JSON.parse(s);
  if (o.modal && o.modal !== lastText) { lastText = o.modal; log("modal ▸", o.modal.replace(/\n/g, " ⏎ ").slice(0, 420)); }
  if (o.toasts.length) log("toast ▸", o.toasts.join(" / "));
  if (o.done || o.err) { result = o; break; }
}
log("RESULT:", result ? JSON.stringify(result).slice(0, 1500) : "TIMEOUT");
await shot(path.join(here, "e2e-image-result.png"));

const errs = events.filter((e) => e.method === "Runtime.exceptionThrown").map((e) => e.params.exceptionDetails.exception?.description?.split("\n")[0] || e.params.exceptionDetails.text);
log("page exceptions:", errs.length ? errs.join(" ;; ") : "none");

// 5) 读链验证：我发的记录里的 meta(CID)、交易原文里的 meta 字段、IPFS 回读
try {
  const mine = await evaluate(`localStorage.getItem("goatking.mine.v3") || "[]"`);
  const rec = (JSON.parse(mine) || [])[0] || {};
  log("mine record:", JSON.stringify({ token: rec.token, vault: rec.vault, tx: rec.tx, meta: rec.meta, image: rec.image ? rec.image.slice(0, 32) + "…" : "" }));
  if (rec.meta) {
    const g = await fetch("https://gateway.pinata.cloud/ipfs/" + rec.meta);
    const gj = await g.json();
    log("metadata via gateway:", g.status, JSON.stringify(gj).slice(0, 400));
    const imgUrl = String(gj.image || "").replace(/^ipfs:\/\//, "");
    if (imgUrl) {
      const gr = await fetch("https://gateway.pinata.cloud/ipfs/" + imgUrl, { method: "GET" });
      const buf = Buffer.from(await gr.arrayBuffer());
      const isPng = buf.slice(0, 8).toString("hex") === "89504e470d0a1a0a";
      log("image via gateway:", gr.status, "bytes", buf.length, "isPng", isPng);
    }
  }
  if (rec.tx) {
    const t = await provider.getTransaction(rec.tx);
    const iface = new Interface(["function newTokenV6WithVault((string,string,string,uint8,bytes32,uint8,address,uint256,bytes,bytes32,bytes,uint8,uint8,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256,address,address,uint8,address,bytes) t)"]);
    try {
      const dec = iface.parseTransaction({ data: t.data });
      const tuple = dec.args[0];
      log("tx tuple:", JSON.stringify({ name: tuple[0], symbol: tuple[1], meta: tuple[2], factory: tuple[25], vaultData: tuple[26] }));
    } catch (e) { log("tx decode err", e.shortMessage || e.message, "selector", t.data.slice(0, 10)); }
  }
  const fac = new Contract(FACTORY, ["function deploymentsLength() view returns (uint256)", "function deploymentAt(uint256) view returns (address vault,address coin,address creator,uint256 createdAt)"], provider);
  const n = Number(await fac.deploymentsLength());
  log("factory.deploymentsLength =", n);
  if (n > 0) { const d = await fac.deploymentAt(n - 1); log(`  #${n - 1} vault=${d.vault} coin=${d.coin} creator=${d.creator}`); }
  log("wallet balance =", (Number(await provider.getBalance(wallet.address)) / 1e18).toFixed(6));
} catch (e) {
  log("chain verify error", e.message);
}

ws.close();
proc.kill();
server.close();
await sleep(400);
try { fs.rmSync(prof, { recursive: true, force: true }); } catch (_) {}
process.exit(0);
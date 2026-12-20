// 全局状态：网络配置（固定预设，不支持本地覆盖）+ 链上数据轮询 + 钱包 + toast
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BrowserProvider, formatEther } from "ethers";
import { PRESETS, STORE_KEY } from "./config.js";
import { loadOverview, makeProvider } from "./chain.js";
import { errText, isAddr } from "./format.js";
import { Toasts } from "./ui.jsx";

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

function loadSaved() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    return { chainId: raw.chainId === 56 ? 56 : 97 };
  } catch (_) {
    return { chainId: 97 };
  }
}

function getEth() {
  if (typeof window === "undefined") return null;
  if (window.okxwallet && window.okxwallet.request) return window.okxwallet;
  if (window.ethereum && window.ethereum.request) return window.ethereum;
  return null;
}

export function AppProvider({ children }) {
  const [saved, setSaved] = useState(loadSaved);
  const persist = useCallback((next) => {
    setSaved(next);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(next));
    } catch (_) {}
  }, []);

  const chainId = saved.chainId;
  const preset = PRESETS[chainId] || PRESETS[97];
  // 合约地址与 RPC 一律来自内置预设，页面不提供任何自定义配置入口
  const cfg = useMemo(() => {
    const factories = Array.isArray(preset.factories) ? preset.factories.slice() : [];
    return {
      ...preset,
      factories,
      factory: (factories.find((x) => isAddr(x.address) && !x.legacy) || factories.find((x) => isAddr(x.address)) || {}).address || "",
    };
  }, [preset]);

  const provider = useMemo(() => makeProvider(cfg), [cfg.chainId, cfg.rpc]);

  // ---------- 链上数据 ----------
  const [data, setData] = useState({ loading: true, error: "", board: null, rows: [], rosterCount: 0, factoryMissing: false, updatedAt: 0 });
  const busyRef = useRef(false);
  const refresh = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      // 公共 RPC 偶尔抽风：失败自动重试一次，且不清空已有数据
      let out = null;
      let lastErr = null;
      for (let attempt = 0; attempt < 2 && !out; attempt++) {
        try {
          out = await loadOverview(provider, cfg);
        } catch (e) {
          lastErr = e;
          if (attempt === 0) await new Promise((r) => setTimeout(r, 1200));
        }
      }
      if (out) setData({ loading: false, error: "", ...out, updatedAt: Date.now() });
      else setData((d) => ({ ...d, loading: false, error: errText(lastErr), updatedAt: Date.now() }));
    } finally {
      busyRef.current = false;
    }
  }, [provider, cfg]);

  useEffect(() => {
    setData((d) => ({ ...d, loading: true, error: "" }));
    refresh();
    const t = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) refresh();
    }, 12000);
    return () => clearInterval(t);
  }, [refresh]);

  // ---------- 钱包 ----------
  const [wallet, setWallet] = useState({ address: "", chainId: 0, balance: 0n });
  const [connecting, setConnecting] = useState(false);

  const readWallet = useCallback(async (addr) => {
    const eth = getEth();
    if (!eth) return;
    const cid = Number(await eth.request({ method: "eth_chainId" }));
    setWallet((w) => ({ ...w, address: addr || w.address, chainId: cid }));
  }, []);

  useEffect(() => {
    const eth = getEth();
    if (!eth) return;
    let alive = true;
    eth
      .request({ method: "eth_accounts" })
      .then((accs) => {
        if (alive && accs && accs.length) return readWallet(accs[0]);
      })
      .catch(() => {});
    const onAcc = (accs) => setWallet((w) => ({ ...w, address: accs && accs.length ? accs[0] : "" }));
    const onChain = (hex) => setWallet((w) => ({ ...w, chainId: Number(hex) }));
    try {
      eth.on && eth.on("accountsChanged", onAcc);
      eth.on && eth.on("chainChanged", onChain);
    } catch (_) {}
    return () => {
      alive = false;
      try {
        eth.removeListener && eth.removeListener("accountsChanged", onAcc);
        eth.removeListener && eth.removeListener("chainChanged", onChain);
      } catch (_) {}
    };
  }, [readWallet]);

  const refreshBalance = useCallback(async () => {
    if (!wallet.address) return;
    const eth = getEth();
    const cid = eth ? Number(await eth.request({ method: "eth_chainId" }).catch(() => 0)) : 0;
    if (cid !== cfg.chainId) {
      setWallet((w) => ({ ...w, balance: 0n }));
      return;
    }
    try {
      const b = await provider.getBalance(wallet.address);
      setWallet((w) => ({ ...w, balance: b }));
    } catch (_) {}
  }, [wallet.address, provider, cfg.chainId]);

  useEffect(() => {
    refreshBalance();
  }, [refreshBalance, data.updatedAt]);

  const connect = useCallback(async () => {
    const eth = getEth();
    if (!eth) {
      return { ok: false, error: "未检测到浏览器钱包：请先安装 MetaMask 或 OKX 钱包，然后刷新本页" };
    }
    setConnecting(true);
    try {
      const accs = await eth.request({ method: "eth_requestAccounts" });
      await readWallet(accs[0]);
      return { ok: true, address: accs[0] };
    } catch (e) {
      return { ok: false, error: errText(e) };
    } finally {
      setConnecting(false);
    }
  }, [readWallet]);

  const switchTo = useCallback(async () => {
    const eth = getEth();
    if (!eth) return { ok: false, error: "未检测到浏览器钱包" };
    const hex = "0x" + cfg.chainId.toString(16);
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (e) {
      const code = e?.code || e?.data?.originalError?.code;
      if (code === 4902) {
        try {
          await eth.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: hex,
                chainName: cfg.chainId === 56 ? "BNB Smart Chain Mainnet" : "BNB Smart Chain Testnet",
                nativeCurrency: { name: "BNB", symbol: cfg.chainId === 56 ? "BNB" : "tBNB", decimals: 18 },
                rpcUrls: [preset.rpc],
                blockExplorerUrls: [preset.explorer],
              },
            ],
          });
        } catch (e2) {
          return { ok: false, error: errText(e2) };
        }
      } else if (code !== 4001 && code !== "ACTION_REJECTED") {
        return { ok: false, error: errText(e) };
      } else {
        return { ok: false, error: "你取消了切换网络" };
      }
    }
    await readWallet();
    return { ok: true };
  }, [cfg, preset, readWallet]);

  /** 发一笔钱包交易；要求钱包已连在 cfg.chainId 上 */
  const sendTx = useCallback(
    async (tx) => {
      const eth = getEth();
      if (!eth) throw new Error("未检测到浏览器钱包");
      if (!wallet.address) throw new Error("请先连接钱包");
      if (wallet.chainId !== cfg.chainId) throw new Error(`钱包当前不在「${cfg.name}」，请先切换网络`);
      const bp = new BrowserProvider(eth);
      const signer = await bp.getSigner();
      return signer.sendTransaction(tx);
    },
    [wallet.address, wallet.chainId, cfg]
  );

  // ---------- toast ----------
  const [toasts, setToasts] = useState([]);
  const seq = useRef(0);
  const toast = useCallback((type, msg) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, type, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);

  // ---------- 网络切换（配置固定，只允许在测试网/主网之间切换） ----------
  const setChainId = useCallback(
    (id) => {
      persist({ ...saved, chainId: id === 56 ? 56 : 97 });
    },
    [saved, persist]
  );

  const cfgValid = {
    factory: Array.isArray(cfg.factories) && cfg.factories.some((f) => isAddr(f.address)),
    board: isAddr(cfg.board),
  };

  const value = {
    cfg,
    preset,
    cfgValid,
    chainId,
    setChainId,
    provider,
    data,
    refresh,
    wallet,
    connecting,
    connect,
    switchTo,
    refreshBalance,
    sendTx,
    toasts,
    toast,
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <Toasts items={toasts} />
    </Ctx.Provider>
  );
}

export { getEth };
export const fmtBal = (b) => (b === null || b === undefined ? "—" : Number(formatEther(b)).toFixed(4));
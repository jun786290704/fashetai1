// 买卖弹窗：经 Flap Portal（cfg.trade）的 quoteExactInput / swapExactInput 成交
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Contract, formatUnits, parseUnits } from "ethers";
import { ZERO } from "./config.js";
import { useApp } from "./store.jsx";
import { Avatar, CopyBtn } from "./ui.jsx";
import { fmtBnb, fmtUsd, fmtToken, shortAddr, errText, isAddr } from "./format.js";
import { TRADE_ABI, ERC20_ABI, TAX_ABI, tradeIface, erc20Iface } from "./chain.js";

const SLIPPAGE_BPS = 1000n; // 10% 滑点保护（与旧版一致）
const BUY_PRESETS = ["0.01", "0.05", "0.1", "0.5"];

function safeParse(v) {
  try {
    const t = String(v || "").trim();
    if (!/^\d*\.?\d+$/.test(t)) return 0n;
    return parseUnits(t, 18);
  } catch (_) {
    return 0n;
  }
}

function fmtAmt(v, digits = 6) {
  // 18 位数量 → 去掉多余 0 的易读字符串
  const s = formatUnits(v, 18);
  const [i, f] = s.split(".");
  if (!f) return i;
  const cut = f.slice(0, digits).replace(/0+$/, "");
  return cut ? `${i}.${cut}` : i;
}

function fmtGwei(w) {
  const n = Number(w || 0n) / 1e9;
  return String(+n.toFixed(n >= 0.01 ? 4 : 6));
}

export default function TradeModal({ token, onClose }) {
  const { cfg, wallet, sendTx, toast, refresh, refreshBalance, provider, connect } = useApp();
  const coin = token.coin;
  const sym = token.symbol || shortAddr(coin);
  const portal = cfg.trade;
  const sub = token.subsidy || null;
  const subOn = !!(sub && sub.rewardBps > 0);
  const subBps = subOn ? sub.rewardBps / 100 : 0;
  const subGwei = fmtGwei(sub && sub.rewardGasPrice > 0n ? sub.rewardGasPrice : 100_000_000n);
  const subCap = fmtBnb(sub && sub.cap > 0n ? sub.cap : 3_000_000_000_000_000n, 6);

  const [side, setSide] = useState("buy");
  const [amt, setAmt] = useState("0.1");
  const [q, setQ] = useState({ loading: false, out: 0n, err: "" });
  const [tax, setTax] = useState(null);
  const [tokenBal, setTokenBal] = useState(null);
  const [allowance, setAllowance] = useState(null);
  const [stage, setStage] = useState("idle"); // idle | approving | signing | confirm
  const [err, setErr] = useState("");
  const [result, setResult] = useState(null);
  const seq = useRef(0);

  const amount = useMemo(() => safeParse(amt), [amt]);

  // ---------- 读余额 / 税率 / 授权 ----------
  const loadMeta = useCallback(async () => {
    if (!isAddr(coin)) return;
    const erc = new Contract(coin, ERC20_ABI, provider);
    try {
      if (wallet.address) {
        const [bal, allow] = await Promise.all([erc.balanceOf(wallet.address), erc.allowance(wallet.address, portal)]);
        setTokenBal(BigInt(bal));
        setAllowance(BigInt(allow));
      }
    } catch (_) {}
    try {
      const t = new Contract(coin, TAX_ABI, provider);
      const [b, s] = await Promise.all([t.buyTaxRate(), t.sellTaxRate()]);
      setTax({ b: Number(b) / 100, s: Number(s) / 100 });
    } catch (_) {
      setTax(null);
    }
  }, [coin, provider, wallet.address, portal]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  // ---------- 报价（防抖 300ms，带序号防乱序） ----------
  const quote = useCallback(
    async (s, amtBig) => {
      const my = ++seq.current;
      if (amtBig <= 0n) {
        setQ({ loading: false, out: 0n, err: "" });
        return;
      }
      setQ({ loading: true, out: 0n, err: "" });
      try {
        const c = new Contract(portal, TRADE_ABI, provider);
        const p = s === "buy" ? { inputToken: ZERO, outputToken: coin, inputAmount: amtBig } : { inputToken: coin, outputToken: ZERO, inputAmount: amtBig };
        const out = await c.quoteExactInput.staticCall(p);
        if (my !== seq.current) return;
        if (out === null || out === undefined) throw new Error("空报价");
        setQ({ loading: false, out: BigInt(out), err: BigInt(out) === 0n ? "Portal 报价为 0" : "" });
      } catch (e) {
        if (my !== seq.current) return;
        setQ({ loading: false, out: 0n, err: "暂无报价（该代币可能还没有可成交的池子）" });
      }
    },
    [portal, provider, coin]
  );

  useEffect(() => {
    const t = setTimeout(() => quote(side, amount), 300);
    return () => clearTimeout(t);
  }, [side, amount, quote]);

  useEffect(() => {
    setErr("");
    setResult(null);
  }, [side]);

  const switchSide = (s) => {
    if (stage !== "idle") return;
    setSide(s);
    setAmt(s === "buy" ? "0.1" : tokenBal && tokenBal > 0n ? trimAmt(tokenBal) : "1000000");
  };

  const fillMax = () => {
    if (side === "buy") {
      if (wallet.address && wallet.chainId === cfg.chainId) {
        // 预留 0.002 给 gas，避免 Max 之后余额不够付手续费
        const keep = parseUnits("0.002", 18);
        const v = wallet.balance > keep ? wallet.balance - keep : 0n;
        setAmt(fmtAmt(v, 6));
      }
    } else if (tokenBal !== null) {
      setAmt(trimAmt(tokenBal));
    }
  };

  const needsApprove = side === "sell" && allowance !== null && amount > 0n && allowance < amount;
  const busy = stage !== "idle";
  const buyTooMuch = side === "buy" && wallet.address && wallet.chainId === cfg.chainId && amount > wallet.balance;
  const sellTooMuch = side === "sell" && tokenBal !== null && amount > tokenBal;
  const canClick = !busy && amount > 0n && !err && !buyTooMuch && !sellTooMuch;

  // ---------- 执行交易 ----------
  const doTrade = async () => {
    if (busy) return;
    setErr("");
    setResult(null);
    if (!wallet.address) {
      const r = await connect();
      if (!r.ok) setErr(r.error);
      return;
    }
    if (wallet.chainId !== cfg.chainId) {
      setErr(`钱包当前不在「${cfg.name}」，请先在右上角切换网络`);
      return;
    }
    if (amount <= 0n) {
      setErr("请输入有效数量");
      return;
    }
    if (buyTooMuch) {
      setErr(`钱包余额不足（${fmtBnb(wallet.balance, 4)} ${cfg.symbol}）`);
      return;
    }
    if (sellTooMuch) {
      setErr("卖出数量超过余额");
      return;
    }

    try {
      if (side === "buy") {
        const c = new Contract(portal, TRADE_ABI, provider);
        const out = BigInt(await c.quoteExactInput.staticCall({ inputToken: ZERO, outputToken: coin, inputAmount: amount }));
        if (out <= 0n) throw new Error("Portal 报价为 0");
        const minOut = (out * (10000n - SLIPPAGE_BPS)) / 10000n;
        const data = tradeIface.encodeFunctionData("swapExactInput", [
          { inputToken: ZERO, outputToken: coin, inputAmount: amount, minOutputAmount: minOut, permitData: "0x" },
        ]);
        setStage("signing");
        toast("info", "请在钱包里确认买入交易");
        const tx = await sendTx({ to: portal, value: amount, data });
        setStage("confirm");
        const rc = await tx.wait();
        if (!rc || Number(rc.status) !== 1) throw new Error("交易已上链但执行失败");
        setResult({ hash: tx.hash, side: "buy", inAmt: amount, out, minOut });
        toast("ok", `买入 $${sym} 已上链（约 ${fmtToken(out)} 枚）`);
      } else {
        // 卖出：授权不足先 approve
        const erc = new Contract(coin, ERC20_ABI, provider);
        let allow = BigInt(await erc.allowance(wallet.address, portal));
        if (allow < amount) {
          setStage("approving");
          toast("info", "授权不足，请先在钱包里确认 approve");
          const at = await sendTx({ to: coin, data: erc20Iface.encodeFunctionData("approve", [portal, amount]) });
          const arc = await at.wait();
          if (!arc || Number(arc.status) !== 1) throw new Error("approve 交易执行失败");
          allow = BigInt(await erc.allowance(wallet.address, portal));
          setAllowance(allow);
          if (allow < amount) throw new Error("授权仍未生效，请稍后重试");
        }
        const c = new Contract(portal, TRADE_ABI, provider);
        const out = BigInt(await c.quoteExactInput.staticCall({ inputToken: coin, outputToken: ZERO, inputAmount: amount }));
        if (out <= 0n) throw new Error("Portal 报价为 0");
        const minOut = (out * (10000n - SLIPPAGE_BPS)) / 10000n;
        const data = tradeIface.encodeFunctionData("swapExactInput", [
          { inputToken: coin, outputToken: ZERO, inputAmount: amount, minOutputAmount: minOut, permitData: "0x" },
        ]);
        setStage("signing");
        toast("info", "请在钱包里确认卖出交易");
        const tx = await sendTx({ to: portal, value: 0n, data });
        setStage("confirm");
        const rc = await tx.wait();
        if (!rc || Number(rc.status) !== 1) throw new Error("交易已上链但执行失败");
        setResult({ hash: tx.hash, side: "sell", inAmt: amount, out, minOut });
        toast("ok", `卖出 $${sym} 已上链（约 ${fmtBnb(out, 6)} ${cfg.symbol}）`);
      }
      refresh();
      refreshBalance();
      loadMeta();
    } catch (e) {
      const rejected = e && (e.code === "ACTION_REJECTED" || e.code === 4001 || e?.info?.error?.code === 4001);
      setErr(rejected ? "你已在钱包里取消了这笔交易" : errText(e));
    } finally {
      setStage("idle");
    }
  };

  const btnLabel = !wallet.address
    ? "连接钱包后交易"
    : busy
      ? stage === "approving"
        ? "钱包授权中…"
        : stage === "signing"
          ? "钱包确认中…"
          : "等待上链确认…"
      : side === "buy"
        ? `买入 $${sym}`
        : needsApprove
          ? `授权并卖出 $${sym}`
          : `卖出 $${sym}`;

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal trade-modal card">
        <div className="modal-head">
          <div className="tm-head">
            <Avatar symbol={sym} size={40} />
            <div className="tm-name">
              <b>{sym}</b>
              <span className="muted sm">{token.name || "—"} · 市值 {token.marketCap ? `${fmtUsd(token.marketCap)} USDT` : "—"}</span>
            </div>
          </div>
          <button className="iconbtn" onClick={onClose} disabled={busy} aria-label="关闭">✕</button>
        </div>

        <div className="tm-tabs">
          <button type="button" className={side === "buy" ? "on" : ""} onClick={() => switchSide("buy")} disabled={busy}>买入</button>
          <button type="button" className={`sell ${side === "sell" ? "on" : ""}`} onClick={() => switchSide("sell")} disabled={busy}>卖出</button>
        </div>

        <div className="tm-box">
          <div className="tm-box-top">
            <span>{side === "buy" ? `支付 ${cfg.symbol}` : `卖出 ${sym}`}</span>
            <span className="muted sm">
              {side === "buy"
                ? `余额 ${wallet.address && wallet.chainId === cfg.chainId ? fmtBnb(wallet.balance, 4) : "—"} ${cfg.symbol}`
                : `余额 ${tokenBal === null ? "…" : fmtToken(tokenBal, 4)} ${sym}`}
              <button type="button" className="linkbtn" onClick={fillMax} disabled={busy}>Max</button>
            </span>
          </div>
          <div className="tm-input-row">
            <input
              name="tradeAmount"
              value={amt}
              inputMode="decimal"
              className="mono"
              onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ""))}
              placeholder={side === "buy" ? "0.1" : "1000000"}
              disabled={busy}
            />
            <span className="tm-unit">{side === "buy" ? cfg.symbol : sym}</span>
          </div>
          <div className="tm-quick">
            {side === "buy"
              ? BUY_PRESETS.map((v) => (
                  <button type="button" key={v} className={`chipbtn ${amt === v ? "on" : ""}`} onClick={() => setAmt(v)} disabled={busy}>{v}</button>
                ))
              : [25n, 50n, 100n].map((p) => (
                  <button
                    type="button"
                    key={String(p)}
                    className="chipbtn"
                    disabled={busy || tokenBal === null || tokenBal === 0n}
                    onClick={() => setAmt(p === 100n ? trimAmt(tokenBal) : fmtAmt((tokenBal * p) / 100n, 6))}
                  >
                    {p === 100n ? "全部" : `${p}%`}
                  </button>
                ))}
          </div>
        </div>

        <div className="tm-out">
          <div className="tm-out-row">
            <span className="muted sm">预计得到</span>
            <b className="mono">
              {q.loading
                ? "报价中…"
                : q.out > 0n
                  ? side === "buy"
                    ? `${fmtToken(q.out)} ${sym}`
                    : `${fmtBnb(q.out, 8)} ${cfg.symbol}`
                  : side === "sell"
                    ? "—"
                    : "—"}
            </b>
          </div>
          <div className="tm-out-meta muted sm">
            滑点保护 10%（实际成交不低于报价的 90%）
            {tax ? ` · 链上税率 买 ${tax.b}% / 卖 ${tax.s}%` : " · 经 Flap Portal 成交"}
            {q.err ? <span className="warn-text"> · {q.err}</span> : null}
          </div>
          {needsApprove && !busy && !result ? <div className="tm-note muted sm">首次卖出需要先给 Flap Portal 授权这笔数量，会先弹一笔 approve（gas 约 5 万）。</div> : null}
        </div>

        {err ? <div className="modal-err"><b>交易未完成：</b>{err}</div> : null}

        {result ? (
          <div className="result">
            <div className="res-coin">
              <Avatar symbol={sym} size={38} />
              <div>
                <b>{result.side === "buy" ? "买入已上链" : "卖出已上链"}</b>
                <span className="muted sm">
                  {result.side === "buy"
                    ? `支付 ${fmtBnb(result.inAmt, 6)} ${cfg.symbol} → 至少 ${fmtToken(result.minOut)} ${sym}`
                    : `卖出 ${fmtToken(result.inAmt)} ${sym} → 至少 ${fmtBnb(result.minOut, 8)} ${cfg.symbol}`}
                </span>
              </div>
              <span className="badge on">已确认</span>
            </div>
            <div className="res-row">
              <span className="res-k">交易哈希</span>
              <code className="mono" title={result.hash}>{result.hash}</code>
              <CopyBtn text={result.hash} label="复制" toast={toast} />
            </div>
            <div className="res-links">
              <a className="link" href={`${cfg.explorer}/tx/${result.hash}`} target="_blank" rel="noreferrer">在区块浏览器查看 ↗</a>
              <a className="link" href={`${cfg.explorer}/token/${coin}`} target="_blank" rel="noreferrer">代币页 ↗</a>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setResult(null); loadMeta(); }}>继续交易</button>
            </div>
          </div>
        ) : null}

        <button type="button" className={`btn btn-lg btn-block ${side === "sell" ? "btn-danger" : "btn-gold"}`} disabled={!canClick} onClick={doTrade}>
          {btnLabel}
        </button>
        <p className="muted sm center">
          真实交易：经 Flap Portal 的 <code>swapExactInput</code> 成交，由钱包签名确认
          {side === "sell"
            ? "；授权不足时会先弹一笔 approve。"
            : subOn
              ? `；成交后金库按 gas 补贴回买单地址（当前 ${subBps}% · gas 价上限 ${subGwei} gwei · 单次硬顶 ${subCap} ${cfg.symbol}）。`
              : "；当前金库未开启 gas 补贴。"}
        </p>
      </div>
    </div>
  );
}

function trimAmt(v) {
  return fmtAmt(v, 6);
}
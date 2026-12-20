// 已发射页：本平台（全部金库工厂花名册）发射出来的全部金库代币，支持搜索 / 按模型筛选 / 排序
import React, { useEffect, useMemo, useState } from "react";
import { MINE_KEY } from "../config.js";
import { useApp } from "../store.jsx";
import { Header, Footer } from "../layout.jsx";
import { SecHead, Avatar, CopyBtn, Crown } from "../ui.jsx";
import { fmtBnb, fmtUsd, fmtInt, shortAddr, sameAddr, ago } from "../format.js";

function loadMine() {
  try {
    const a = JSON.parse(localStorage.getItem(MINE_KEY) || "[]");
    return Array.isArray(a) ? a : [];
  } catch (_) {
    return [];
  }
}

function useNow(ms = 30000) {
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const FILTERS = [
  { id: "all", label: "全部" },
  { id: "goat", label: "托底与销毁机制" },
  { id: "dividend", label: "销毁分红" },
];
const SORTS = [
  { id: "cap", label: "市值最高" },
  { id: "new", label: "最新发射" },
  { id: "old", label: "最早发射" },
  { id: "sym", label: "符号 A–Z" },
];

export default function LaunchedPage() {
  const { data, cfg, wallet, toast, refresh } = useApp();
  const now = useNow();
  const [q, setQ] = useState("");
  const [model, setModel] = useState("all");
  const [sort, setSort] = useState("cap");
  const [mine, setMine] = useState(loadMine);

  useEffect(() => {
    const h = () => setMine(loadMine());
    window.addEventListener("storage", h);
    return () => window.removeEventListener("storage", h);
  }, []);

  const mineMap = useMemo(() => {
    const m = new Map();
    for (const x of mine) if (x && x.token) m.set(String(x.token).toLowerCase(), x);
    return m;
  }, [mine]);

  const rows = data.rows || [];

  const stats = useMemo(() => {
    let goat = 0;
    let div = 0;
    let cap = 0n;
    for (const r of rows) {
      if (r.model === "dividend") div += 1;
      else goat += 1;
      cap += r.marketCap || 0n;
    }
    return { goat, div, cap };
  }, [rows]);

  const view = useMemo(() => {
    const kw = q.trim().toLowerCase();
    let list = rows.filter((r) => {
      if (model !== "all" && r.model !== model) return false;
      if (!kw) return true;
      return [r.symbol, r.name, r.coin, r.vault, r.factoryName, r.creator]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(kw));
    });
    list = list.slice();
    if (sort === "cap") list.sort((a, b) => (b.marketCap > a.marketCap ? 1 : b.marketCap < a.marketCap ? -1 : 0));
    else if (sort === "new") list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    else if (sort === "old") list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    else if (sort === "sym") list.sort((a, b) => String(a.symbol || "").localeCompare(String(b.symbol || "")));
    return list;
  }, [rows, q, model, sort]);

  const loading = data.loading && !rows.length;

  return (
    <div className="page">
      <Header page="launched" />
      <main>
        <section className="launch-hero">
          <div className="hero-bg" aria-hidden="true" />
          <div className="lh-in">
            <div className="eyebrow gold">LAUNCHED · 本平台已发射</div>
            <h1>
              本平台发射出来的<span className="grad-gold">金库代币</span>
            </h1>
            <p className="hero-sub">
              全部数据实时读自链上：遍历本平台所有金库工厂（托底与销毁机制 / 销毁分红，含早期工厂）的花名册
              <code className="mono"> deploymentAt(i)</code>，再读每枚代币的金库与市值。共 <b>{fmtInt(rows.length)}</b> 枚，点地址旁按钮即可复制，链接直达 BscScan。
            </p>
            <div className="lt-stats">
              <div className="lt-stat card">
                <b className="mono">{loading ? "…" : fmtInt(rows.length)}</b>
                <span>已发射代币</span>
              </div>
              <div className="lt-stat card">
                <b className="mono">{loading ? "…" : fmtInt(stats.goat)}</b>
                <span>托底与销毁机制（10% + 20% 固定 · 70% 可调）</span>
              </div>
              <div className="lt-stat card">
                <b className="mono">{loading ? "…" : fmtInt(stats.div)}</b>
                <span>销毁分红（10% + 20% 固定 · 70% 可调）</span>
              </div>
              <div className="lt-stat card">
                <b className="mono">{loading ? "…" : fmtUsd(stats.cap)}</b>
                <span>合计市值（USDT）</span>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="launched">
          <SecHead
            eyebrow="ALL TOKENS"
            title="全部已发射代币"
            sub="支持按名称 / 符号 / 代币地址 / 金库地址搜索；可按金库模型筛选、按市值或发射时间排序。"
            right={
              <span className="muted sm">
                {wallet.address ? `钱包 ${shortAddr(wallet.address)} · 我发的会标出来` : "连接钱包后会标出「我发的」"}
              </span>
            }
          />

          <div className="lt-toolbar card">
            <input
              className="lt-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索：符号 / 名称 / 代币地址 / 金库地址"
              spellCheck={false}
              aria-label="搜索已发射代币"
            />
            <div className="lt-group" role="tablist" aria-label="按模型筛选">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" className={`chipbtn ${model === f.id ? "on" : ""}`} onClick={() => setModel(f.id)}>
                  {f.label}
                </button>
              ))}
            </div>
            <div className="lt-group" role="tablist" aria-label="排序方式">
              {SORTS.map((s) => (
                <button key={s.id} type="button" className={`chipbtn ${sort === s.id ? "on" : ""}`} onClick={() => setSort(s.id)}>
                  {s.label}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { refresh(); toast("info", "正在刷新链上数据…"); }} disabled={data.loading}>
              {data.loading ? "同步中…" : "刷新"}
            </button>
          </div>

          {data.error && !rows.length ? (
            <div className="empty card">
              <b>链上数据读取失败</b>
              <p className="muted">{data.error}</p>
              <button type="button" className="btn btn-gold btn-sm" onClick={refresh}>重试</button>
            </div>
          ) : loading ? (
            <div className="empty card">
              <b>正在读取已发射的金库代币…</b>
              <p className="muted">正在从各金库工厂花名册读取 deploymentAt(i)，并读取每枚代币的金库与市值</p>
            </div>
          ) : !rows.length ? (
            <div className="empty card">
              <b>还没有发射记录</b>
              <p className="muted">本平台的金库工厂 deploymentsLength 还是 0。成为第一个用金库发射羊王代币的人。</p>
              <a className="btn btn-gold btn-sm" href="#launch">去发射第一枚 →</a>
            </div>
          ) : !view.length ? (
            <div className="empty card">
              <b>没有匹配的代币</b>
              <p className="muted">换个关键词，或把筛选切回「全部」。</p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQ(""); setModel("all"); }}>清空筛选</button>
            </div>
          ) : (
            <>
              <p className="muted sm lt-count">共 {view.length} 枚{view.length !== rows.length ? `（全部 ${rows.length} 枚）` : ""} · 按「{SORTS.find((s) => s.id === sort)?.label}」排序 · 每 12 秒自动刷新</p>
              <div className="minted-grid">
                {view.map((r) => {
                  const mineRec = mineMap.get(String(r.coin).toLowerCase());
                  const isMine = wallet.address && sameAddr(r.creator, wallet.address);
                  const fresh = r.createdAt && now - r.createdAt < 3600 * 6;
                  return (
                    <div key={`${r.factory}-${r.vault}`} className={`mint card ${r.isLeader ? "is-leader" : ""}`}>
                      <div className="mint-top">
                        <Avatar symbol={r.symbol || "?"} size={42} />
                        <div className="mint-name">
                          <b>{r.symbol || "—"}</b>
                          <span className="muted sm">{r.name || "—"}</span>
                        </div>
                        <div className="mint-badges">
                          {r.isLeader ? <span className="badge gold">👑 榜首</span> : null}
                          {fresh ? <span className="badge on">新</span> : null}
                          {isMine ? <span className="badge gold">我发的</span> : null}
                        </div>
                      </div>

                      <div className="mint-tags">
                        {r.model === "dividend" ? (
                          <span className="badge gold">销毁分红</span>
                        ) : (
                          <span className="badge">托底与销毁机制</span>
                        )}
                        <span className="badge">{r.factoryName || "金库工厂"}</span>
                        {r.config && r.config.legacy ? <span className="badge">早期工厂</span> : null}
                      </div>

                      <div className="mint-rows">
                        <div className="mint-row">
                          <span className="res-k">代币</span>
                          <code className="mono" title={r.coin}>{r.coin}</code>
                          <CopyBtn text={r.coin} label="复制" toast={toast} />
                        </div>
                        <div className="mint-row">
                          <span className="res-k">金库</span>
                          <code className="mono" title={r.vault}>{r.vault}</code>
                          <CopyBtn text={r.vault} label="复制" toast={toast} />
                        </div>
                      </div>

                      <div className="mint-meta">
                        <span>市值 <b className="mono">{r.marketCap ? `${fmtUsd(r.marketCap)} USDT` : "—"}</b></span>
                        <span>金库 <b className="mono">#{r.index}</b></span>
                        <span>发射者 <b className="mono" title={r.creator}>{shortAddr(r.creator, 6, 4)}</b></span>
                        <span>{r.createdAt ? ago(r.createdAt) : ""}</span>
                      </div>

                      <div className="mint-links">
                        <a className="link" href={`${cfg.explorer}/token/${r.coin}`} target="_blank" rel="noreferrer">代币 ↗</a>
                        <a className="link" href={`${cfg.explorer}/address/${r.vault}`} target="_blank" rel="noreferrer">金库 ↗</a>
                        <a className="link" href={`${cfg.explorer}/address/${r.creator}`} target="_blank" rel="noreferrer">发射者 ↗</a>
                        {mineRec && mineRec.tx ? <a className="link" href={`${cfg.explorer}/tx/${mineRec.tx}`} target="_blank" rel="noreferrer">发射交易 ↗</a> : null}
                        <a className="link" href="#board">金库详情 →</a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}
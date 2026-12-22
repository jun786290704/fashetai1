// 顶栏 / 页脚
import React, { useEffect, useRef, useState } from "react";
import { useApp } from "./store.jsx";
import { Crown, CopyBtn, Addr, Avatar } from "./ui.jsx";
import { shortAddr, fmtBnb } from "./format.js";

function Brand() {
  return (
    <a className="brand" href="#top" onClick={(e) => { if (location.hash === "" || location.hash === "#top") { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); } }}>
      <span className="brand-mark"><Crown size={26} /></span>
      <span className="brand-text">
        <b>羊王发射台</b>
        <i>GOATKING</i>
      </span>
    </a>
  );
}

function WalletButton() {
  const { cfg, wallet, connecting, connect, switchTo, toast } = useApp();
  const wrongNet = wallet.address && wallet.chainId !== cfg.chainId;

  if (!wallet.address) {
    return (
      <button
        className="btn btn-gold btn-sm"
        disabled={connecting}
        onClick={async () => {
          const r = await connect();
          if (!r.ok) toast("err", r.error);
          else toast("ok", `已连接 ${shortAddr(r.address)}`);
        }}
      >
        {connecting ? "连接中…" : "连接钱包"}
      </button>
    );
  }
  if (wrongNet) {
    return (
      <button
        className="btn btn-warn btn-sm"
        onClick={async () => {
          const r = await switchTo();
          if (!r.ok) toast("err", r.error);
        }}
      >
        切换到 {cfg.name}
      </button>
    );
  }
  return (
    <span className="wallet-pill">
      <span className="wallet-bal" title="钱包 BNB 余额">{fmtBnb(wallet.balance, 4)} {cfg.symbol}</span>
      <Addr value={wallet.address} head={6} tail={4} toast={toast} />
    </span>
  );
}

export const QQ_GROUP_URL = "https://qun.qq.com/universal-share/share?ac=1&authKey=LdaXVOQtdUXM3uLjRSDQiOYGUZrRgU8CpMxm8p%2Bin8DJKPmOd0Pu7WxrY%2FlXOKN5&busi_data=eyJncm91cENvZGUiOiIxMTM1Nzk1MjQ4IiwidG9rZW4iOiJuMWQ4cU8yMC93WXcwM2YzNHUwUlVSWTVhdUx5UGNQakNRdHdhR3hxKzJzTEsyeWJlZnV3MjhIRXFrRVYrMTBJIiwidWluIjoiNzg2MjkwNzA0In0%3D&data=njPxCz6E1dcJu7s98X4KxPfn2C6S-z-5wiRxWQ2Lg1vywnZENcnIvzVDl4Bqp26iJYC4OTBfO3plmQ6JzWld_A&svctype=4&tempid=h5_group_info";
export const TELEGRAM_GROUP_URL = "https://t.me/yangwangflap";
export const DEBOX_GROUP_URL = "https://m.debox.pro/group?id=9kc6vbao&code=fnmvdzca";

const MENU = [
  { id: "home", label: "首页", desc: "平台首页 · 当前羊王", hash: "#top" },
  { id: "board", label: "金库榜", desc: "按市值排序的全部金库", hash: "#board" },
  { id: "mech", label: "机制", desc: "两种金库模型的分配规则", hash: "#mech" },
  { id: "launched", label: "已发射代币", desc: "本平台发射出来的全部代币", hash: "#launched" },
  { id: "launch", label: "发射代币", desc: "发射一枚自带金库的羊王代币", hash: "#launch" },
  { id: "docs", label: "文档", desc: "金库工厂合约机制说明", hash: "#docs" },
];

export function Header({ page }) {
  const { cfg, data, refresh, toast } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const isLaunch = page === "launch";
  const isLaunched = page === "launched";
  const isDocs = page === "docs";
  const isHomePage = page === "home" || !page;
  const activeMenu = isDocs ? "docs" : isLaunched ? "launched" : isLaunch ? "launch" : "home";

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  // 站内目录跳转：在总览页内锚点直接平滑滚动并改写 hash；跨页则改 hash 交给 Router 切页
  const go = (e, hash) => {
    if (e) e.preventDefault();
    setMenuOpen(false);
    const cur = location.hash || "";
    if (hash === "#top" || hash === "#board" || hash === "#mech") {
      if (isHomePage) {
        if (hash === "#top") window.scrollTo({ top: 0, behavior: "smooth" });
        else {
          const el = document.getElementById(hash.slice(1));
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        try {
          history.replaceState(null, "", hash);
        } catch (_) {
          location.hash = hash;
        }
        return;
      }
    }
    if (cur === hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    location.hash = hash;
  };

  return (
    <>
      <header className="topbar" id="top">
        <div className="topbar-in">
          <Brand />
          <nav className="nav">
            {MENU.map((it) => (
              <a key={it.id} href={it.hash} className={activeMenu === it.id ? "active" : ""} onClick={(e) => go(e, it.hash)}>
                {it.label}
              </a>
            ))}
          </nav>
          <div className="topbar-right">
            <span className="netpill" title="当前网络">
              <i className="dot gold" />
              <b className="netpill-text">BSC 主网</b>
            </span>
            <WalletButton />
            <button className="btn btn-ghost btn-sm only-desktop" onClick={() => { refresh(); toast("info", "正在刷新链上数据…"); }} disabled={data.loading}>
              {data.loading ? "同步中…" : "刷新"}
            </button>
            <div className="menu-wrap" ref={menuRef}>
              <button
                type="button"
                className={`btn btn-gold btn-sm menu-btn ${menuOpen ? "on" : ""}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span className="menu-ico" aria-hidden="true"><i /><i /><i /></span>
                <span className={`menu-caret only-desktop ${menuOpen ? "up" : ""}`} aria-hidden="true">▾</span>
              </button>
              {menuOpen ? (
                <div className="menu-pop card" role="menu" aria-label="站内目录">
                  {MENU.map((it, i) => (
                    <a
                      key={it.id}
                      role="menuitem"
                      href={it.hash}
                      className={`menu-item ${activeMenu === it.id ? "on" : ""}`}
                      onClick={(e) => go(e, it.hash)}
                    >
                      <span className="mi-k mono">{String(i + 1).padStart(2, "0")}</span>
                      <span className="mi-t">
                        <b>{it.label}</b>
                        <em>{it.desc}</em>
                      </span>
                      {activeMenu === it.id ? <span className="mi-now">当前</span> : <span className="mi-arrow">→</span>}
                    </a>
                  ))}
                  <div className="menu-pop-foot">
                    <a href="#launched" onClick={(e) => { setMenuOpen(false); }}>已发射代币页</a>
                    <a href={TELEGRAM_GROUP_URL} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>Telegram 群 ↗</a>
                    <a href={DEBOX_GROUP_URL} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>DeBox 群 ↗</a>
                    <a href={QQ_GROUP_URL} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>QQ 群 ↗</a>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>
    </>
  );
}

export function Footer() {
  const { cfg, cfgValid, toast } = useApp();
  return (
    <footer className="footer">
      <div className="footer-in">
        <div className="footer-brand">
          <span className="brand-mark sm"><Crown size={18} /></span>
          <div>
            <b>羊王发射台</b>
            <p>金库工厂发射台 —— 代币从 Flap 平台发射，税费接收地址由羊王金库工厂 CREATE2 派生。</p>
          </div>
        </div>
        <div className="footer-cols">
          <div>
            <h5>当前网络</h5>
            <p>{cfg.name} · chainId {cfg.chainId}</p>
            <p className="mono sm muted">{cfg.rpc}</p>
          </div>
          <div>
            <h5>合约</h5>
            <div>{cfgValid.factory ? <Addr value={cfg.factory} label="工厂" toast={toast} /> : <span className="muted sm">工厂未配置</span>}</div>
            <div>{cfgValid.board ? <Addr value={cfg.board} label="榜单" toast={toast} /> : <span className="muted sm">榜单未配置</span>}</div>
          </div>
          <div>
            <h5>社群</h5>
            <p>羊王发射平台 QQ 群 · 群号 1135795248</p>
            <a className="btn btn-gold btn-sm footer-qq" href={QQ_GROUP_URL} target="_blank" rel="noopener noreferrer">加入 QQ 社群 ↗</a>
            <p className="footer-tg">Telegram 群 · @yangwangflap</p>
            <a className="btn btn-ghost btn-sm footer-qq" href={TELEGRAM_GROUP_URL} target="_blank" rel="noopener noreferrer">加入 Telegram 群 ↗</a>
            <p className="footer-tg">DeBox 社群 · 9kc6vbao</p>
            <a className="btn btn-ghost btn-sm footer-qq" href={DEBOX_GROUP_URL} target="_blank" rel="noopener noreferrer">加入 DeBox 社群 ↗</a>
          </div>
        </div>
      </div>
      <div className="footer-bar">
        <span>GOATKING © {new Date().getFullYear()} · 链上数据实时读取，非投资建议</span>
        <span className="mono">v3 · React</span>
      </div>
    </footer>
  );
}
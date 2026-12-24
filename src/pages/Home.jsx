// 总览页：Hero / 榜单 / 金库详情 / 机制
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BrowserProvider, Contract, parseUnits } from "ethers";
import { DEAD } from "../config.js";
import { useApp, getEth } from "../store.jsx";
import { Header, Footer, QQ_GROUP_URL, TELEGRAM_GROUP_URL, DEBOX_GROUP_URL } from "../layout.jsx";
import { SecHead, Avatar, Crown, Addr, CopyBtn } from "../ui.jsx";
import { fmtBnb, fmtToken, fmtPrice, fmtUsd, fmtInt, mmss, ago, shortAddr, sameAddr, errText } from "../format.js";
import { DIVIDEND_VAULT_ABI, VAULT_ABI, BOARD_ABI, ERC20_ABI, erc20Iface, dividendVaultIface, vaultIface } from "../chain.js";
import TradeModal from "../TradeModal.jsx";

function useNow(ms = 1000) {
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function Hero({ onGoBoard }) {
  const { data, cfg, toast } = useApp();
  const rows = data.rows;
  const board = data.board;
  const now = useNow();

  const totals = useMemo(() => {
    let burned = 0n;
    let reward = 0n;
    let own = 0n;
    let sup = 0n;
    for (const r of rows) {
      if (r.stats) {
        burned += r.stats.burnedOwn + r.stats.burnedLeader;
        reward += r.stats.rewardsPaid;
      }
      if (r.pools) {
        own += r.pools.ownNow;
        sup += r.pools.supportNow;
      }
    }
    return { burned, reward, own, sup };
  }, [rows]);

  const leaderRow = board && board.coin ? rows.find((r) => r.isLeader) : null;
  const remain = board ? Math.max(0, board.roundStart + board.interval - now) : 0;

  return (
    <section className="hero">
      <div className="hero-bg" aria-hidden="true" />
      <div className="hero-in">
        <div className="hero-copy">
          <div className="eyebrow gold">GOATKING · 金库工厂发射台</div>
          <h1>
            给每一枚羊王代币
            <br />
            配一台<span className="grad-gold">永不停机的金库</span>
          </h1>
          <p className="hero-sub">
            <b>多金库工厂发射平台</b>：每笔税费的 <b>20%</b> 直接注入榜单合约，由榜单扫描、结算并回购销毁当前确认榜一；
            <b>合约按链上市值排名，连续确认后即为当期羊王</b>。
            <br />
            平台现有：<b>托底自销毁金库工厂</b>、<b>销毁代币分红 BNB 工厂</b>。
          </p>
          <div className="hero-cta">
            <a className="btn btn-gold btn-lg" href="#launch">立即发射代币 →</a>
            <button className="btn btn-ghost btn-lg" onClick={onGoBoard}>查看金库榜</button>
            <a className="btn btn-ghost btn-lg" href="#launched">已发射代币</a>
          </div>
          <div className="hero-community">
            <span className="muted sm">官方社群</span>
            <a href={TELEGRAM_GROUP_URL} target="_blank" rel="noopener noreferrer">Telegram 群 ↗</a>
            <a href={QQ_GROUP_URL} target="_blank" rel="noopener noreferrer">QQ 群 ↗</a>
            <a href={DEBOX_GROUP_URL} target="_blank" rel="noopener noreferrer">DeBox 社群 ↗</a>
          </div>
          <div className="hero-stats">
            <div className="hstat">
              <b className="mono">{data.loading && !rows.length ? "…" : fmtInt(rows.length)}</b>
              <span>已建金库（全部模型）</span>
            </div>
            <div className="hstat">
              <b className="mono">{data.loading && !rows.length ? "…" : fmtToken(totals.burned)}</b>
              <span>累计销毁（枚）</span>
            </div>
            <div className="hstat">
              <b className="mono">{data.loading && !rows.length ? "…" : fmtBnb(totals.reward, 6)}</b>
              <span>累计 gas 补贴（{cfg.symbol}）</span>
            </div>
            <div className="hstat">
              <b className="mono">{data.updatedAt ? new Date(data.updatedAt).toLocaleTimeString("zh-CN", { hour12: false }) : "—"}</b>
              <span>最近同步</span>
            </div>
          </div>
        </div>

        <div className="hero-card card glow">
          <div className="hc-top">
            <span className="hc-label"><Crown size={16} /> 当前羊王 · 市值第一</span>
            <span className="chip">{cfg.short}</span>
          </div>
          {leaderRow || (board && board.coin && board.coin !== "0x0000000000000000000000000000000000000000") ? (
            <>
              <div className="hc-coin">
                <Avatar symbol={(leaderRow && leaderRow.symbol) || "?"} size={52} />
                <div>
                  <b className="hc-sym">{leaderRow ? leaderRow.symbol : "LEADER"}</b>
                  <span className="muted sm">{leaderRow ? leaderRow.name : shortAddr(board.coin)}</span>
                </div>
                <span className="hc-crown">👑</span>
              </div>
              <div className="hc-mcap">
                <span className="muted sm">当前市值（USDT）</span>
                <div>
                  <b className="mono big">{fmtUsd(board.cap)}</b>
                  <i>{cfg.usd || "USDT"}</i>
                </div>
                {leaderRow ? <span className="muted sm mono">价格 {fmtPrice(leaderRow.priceWad)} {cfg.usd || "USDT"}</span> : null}
              </div>
              <div className="hc-prog">
                <div className="hc-prog-row">
                  <span>本轮进度</span>
                  <span className="mono">
                    {board.due ? "已到点，等待结算" : `${mmss(remain)} 后结算`}
                  </span>
                </div>
                <div className="bar">
                  <i style={{ width: `${board.interval ? Math.min(100, Math.max(0, ((board.interval - remain) / board.interval) * 100)) : 0}%` }} />
                </div>
                <div className="hc-meta">
                  <span>第 <b className="mono">{board.rounds + 1}</b> 轮</span>
                  <span>
                    {board.due
                      ? "已到结算窗口：先完成工厂扫描，再结算排名"
                      : "20% 税费直注榜单合约，结算确认后回购销毁"}
                  </span>
                </div>
              </div>
              {leaderRow ? (
                <div className="hc-foot">
                  <Addr value={leaderRow.coin} label="代币" toast={toast} />
                </div>
              ) : null}
            </>
          ) : (
            <div className="hc-empty">
              <Crown size={44} />
              <b>虚位以待</b>
              <p className="muted sm">还没有金库完成定价。发射第一枚带金库的羊王代币，它就是首任榜首。</p>
              <a className="btn btn-gold btn-sm" href="#launch">去发射 →</a>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function readyLabel(r) {
  if (!r.ready) return "—";
  if (r.model === "dividend") {
    if (r.ready.canSupport) return "做市就绪";
    if (r.ready.canLeaderBurn) return "羊王回购就绪";
    return "冷却中";
  }
  if (r.ready.canSupport) return "托底就绪";
  if (r.ready.canBurn) return "销毁就绪";
  return "冷却中";
}

function BoardTable({ rows, sel, onSel, onTrade }) {
  const { toast, cfg, data } = useApp();
  if (!rows.length) {
    if (data.loading) {
      return (
        <div className="empty card">
          <b>正在读取链上数据…</b>
          <p className="muted">factory.deploymentsLength → deploymentAt → 每个金库的托底与销毁 / 区间 / 就绪状态</p>
        </div>
      );
    }
    return (
      <div className="empty card">
        <b>还没有金库</b>
        <p className="muted">factory 的 deploymentsLength 为 0，或者当前网络尚未配置工厂。</p>
      </div>
    );
  }
  return (
    <div className="table-wrap card">
      <table className="board">
        <thead>
          <tr>
            <th>#</th>
            <th>代币</th>
            <th className="r">市值（USDT）</th>
            <th className="r hide-sm">价格（USDT）</th>
            <th className="r hide-sm">累计销毁（枚）</th>
            <th className="r hide-md">gas 补贴（{cfg.symbol}）</th>
            <th>金库</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={r.vault}
              className={`${sameAddr(r.vault, sel) ? "sel" : ""} ${i === 0 && r.isLeader ? "lead" : ""}`}
              onClick={() => onSel(r.vault)}
            >
              <td className="rank mono">
                {i === 0 && r.isLeader ? <Crown size={18} /> : null}
                {i + 1}
              </td>
              <td>
                <div className="coin-cell">
                  <Avatar symbol={r.symbol} size={34} />
                  <div className="coin-meta">
                    <b>{r.symbol || "—"}</b>
                    <span className="muted sm">{r.name || "—"}</span>
                    <span className={`badge ${r.model === "dividend" ? "gold" : ""}`}>{r.model === "dividend" ? "销毁分红" : "托底与销毁机制"}</span>
                    <Addr value={r.coin} head={6} tail={4} toast={toast} className="sm" />
                  </div>
                </div>
              </td>
              <td className="r mono strong">{r.marketCap ? fmtUsd(r.marketCap) : "—"}</td>
              <td className="r mono hide-sm">{r.priceWad ? fmtPrice(r.priceWad) : "—"}</td>
              <td className="r mono hide-sm">{r.stats ? fmtToken(r.stats.burnedOwn + r.stats.burnedLeader) : "—"}</td>
              <td className="r mono hide-md">{r.stats ? fmtBnb(r.stats.rewardsPaid, 6) : "—"}</td>
              <td>
                <div className="vault-cell">
                  <Addr value={r.vault} head={6} tail={4} toast={toast} className="sm" />
                  {r.isLeader ? <span className="badge gold">榜首</span> : null}
                  <span className={`badge ${r.ready && (r.ready.canSupport || r.ready.canBurn || (r.model === "dividend" && r.ready.canLeaderBurn)) ? "on" : ""}`}>
                    {readyLabel(r)}
                  </span>
                  <button type="button" className="btn btn-gold btn-xs" onClick={(e) => { e.stopPropagation(); onTrade(r); }}>买卖</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="table-note muted sm">点任意一行查看该金库的托底与销毁明细与市值区间；地址旁的「复制」可复制完整代币 / 金库地址。</p>
    </div>
  );
}

const BOARD_ERR_CN = {
  TooSoon: "结算间隔未到（每轮至少 1 小时），请等倒计时结束后再结算。",
  NoRanking: "本轮还没有工厂完成扫描快照：请先对每个已登记工厂点「扫描」直到本轮完成，再结算排名。",
  FactoryNotListed: "该工厂未在榜单合约登记，无法扫描。",
  BadBatch: "扫描批次非法：每次 limit 需在 1–10 之间。",
  BuybackCooldown: "回购冷却中（约 10 分钟一次），请稍后再试。",
  NoConfirmedLeader: "还没有连续轮次 + 确认延迟通过的榜一，暂不能回购。",
  BuybackPoolTooSmall: "可花回购资金不足：合约需保留 gas 储备与 keeper 补贴，且单笔可花金额要达到最小回购额。",
  TwapNotReady: "榜一 TWAP、汇率或供应尚未就绪，稍后再试。",
  QuoteFailed: "链上报价失败（深度不足、未迁移或交易对异常）。",
  BuybackSwapFailed: "回购兑换失败（滑点 / 流动性 / 代币税），可稍后重试。",
  NotFactory: "该地址不是已登记的金库工厂。",
};

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

// 榜单合约 keeper 面板：分页扫描工厂 → 到点结算 → 执行确认榜一回购。
// 这些写操作只存在于 GoatLeaderBuyback（独立站），不在单个金库组件内。
function BoardKeeper({ board }) {
  const { cfg, provider, wallet, connect, switchTo, refresh, toast } = useApp();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const now = useNow();

  const bc = useMemo(
    () => (cfg.board && provider ? new Contract(cfg.board, BOARD_ABI, provider) : null),
    [cfg.board, provider]
  );

  if (!board || !bc) return null;

  const remain = board.nextDue ? Math.max(0, board.nextDue - now) : 0;
  const L = board.limits || {};
  const gasFloor = (L.gasReserve || 0n) + (L.maxGasSubsidy || 0n);
  const spendable = board.balance > gasFloor ? board.balance - gasFloor : 0n;
  const hasConfirmed = !!board.confirmed && board.confirmed !== ZERO_ADDR;
  const buyFunded = hasConfirmed && spendable >= (L.minBuy || 0n);
  const topList = Array.isArray(board.topList) ? board.topList.slice(0, 5) : [];

  const run = async (key, fn, args, pendingMsg, okMsg) => {
    if (busy) return;
    setErr("");
    try {
      const eth = getEth();
      if (!eth) throw new Error("未检测到浏览器钱包：请先安装 MetaMask 或 OKX 钱包，然后刷新本页");
      if (!wallet.address) {
        const c = await connect();
        if (!c.ok) throw new Error(c.error || "请先连接钱包");
      }
      let accs = [];
      try {
        accs = await eth.request({ method: "eth_accounts" });
      } catch (_) {
        accs = [];
      }
      if (!accs || !accs.length) accs = await eth.request({ method: "eth_requestAccounts" });
      if (!accs || !accs.length) throw new Error("钱包没有返回账户，请先在钱包里解锁");
      const cid = Number(await eth.request({ method: "eth_chainId" }));
      if (cid !== cfg.chainId) {
        const s = await switchTo();
        if (!s.ok) throw new Error(s.error || `请先把钱包切换到「${cfg.name}」`);
      }

      const data = bc.interface.encodeFunctionData(fn, args || []);
      try {
        await provider.call({ from: accs[0], to: cfg.board, data });
      } catch (e) {
        const raw = e?.data || e?.info?.error?.data || e?.error?.data;
        let name = "";
        try {
          const parsed = raw && bc.interface.parseError(raw);
          name = parsed?.name || "";
        } catch (_) {}
        throw new Error(`预演未通过：${(name && BOARD_ERR_CN[name]) || errText(e)}`);
      }

      setBusy(key);
      toast("info", pendingMsg);
      const signer = await new BrowserProvider(eth).getSigner(accs[0]);
      const tx = await signer.sendTransaction({ to: cfg.board, data });
      const rc = await tx.wait();
      if (!rc || Number(rc.status) !== 1) throw new Error("交易已上链但执行失败");
      toast("ok", okMsg);
      refresh();
    } catch (e) {
      const rej = e && (e.code === "ACTION_REJECTED" || e.code === 4001 || e?.info?.error?.code === 4001);
      setErr(rej ? "你已在钱包里取消了这笔交易" : errText(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="card" style={{ margin: "14px 0", padding: "16px 18px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div>
          <h4 style={{ margin: "0 0 4px" }}>榜单维护 · Keeper</h4>
          <span className="muted sm">
            任何人都可触发：先把每个工厂本轮扫描完成，再结算；榜一连续确认后执行回购。执行者按合约规则获得 gas 补贴。
          </span>
        </div>
        <div className="vp-exec-meta" style={{ margin: 0 }}>
          <span className="vp-exec-chip">当前第 <b className="mono">{board.rounds + 1}</b> 轮</span>
          <span className="vp-exec-chip">
            {board.due ? <b className="t-own">已到结算窗口</b> : <>结算倒计时 <b className="mono">{mmss(remain)}</b></>}
          </span>
          <span className="vp-exec-chip">榜单合约余额 <b className="mono">{fmtBnb(board.balance, 6)} {cfg.symbol}</b></span>
          <span className="vp-exec-chip">可用于回购 <b className="mono">{fmtBnb(spendable, 6)} {cfg.symbol}</b></span>
        </div>
      </div>

      <div className="vp-grid" style={{ marginTop: 12 }}>
        <div className="vp-box">
          <h4>确认与候选</h4>
          <dl className="kv">
            <dt>确认榜一</dt>
            <dd>{hasConfirmed ? <Addr value={board.confirmed} head={6} tail={4} toast={toast} /> : <span className="muted">尚未确认</span>}</dd>
            <dt>确认市值</dt>
            <dd className="mono">{board.confirmedCap ? fmtUsd(board.confirmedCap) : "—"}</dd>
            <dt>待确认 / 连胜</dt>
            <dd>
              {board.pendingLeader && board.pendingLeader !== ZERO_ADDR ? (
                <>
                  <Addr value={board.pendingLeader} head={6} tail={4} toast={toast} />
                  <span className="muted sm"> · 连续 {board.pendingStreak} 轮</span>
                </>
              ) : (
                <span className="muted">无</span>
              )}
            </dd>
            <dt>候选榜</dt>
            <dd>
              {topList.length ? (
                <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
                  {topList.map((it, i) => (
                    <span key={it.coin} className="mono sm" style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                      <b>#{i + 1}</b>
                      <Addr value={it.coin} head={6} tail={4} toast={toast} />
                      <span className="muted">{fmtUsd(it.cap)}</span>
                    </span>
                  ))}
                </span>
              ) : (
                <span className="muted">本轮暂无已提交快照</span>
              )}
            </dd>
          </dl>
        </div>

        <div className="vp-box">
          <h4>工厂扫描进度</h4>
          {board.factories && board.factories.length ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {board.factories.map((f) => {
                const pct = f.passSize > 0n ? Math.min(100, Number((f.cursor * 10000n) / f.passSize) / 100) : 0;
                const done = !f.passActive && f.passSize > 0n && f.cursor >= f.passSize;
                const fbusy = busy === `scan-${f.address}`;
                return (
                  <div key={f.address}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <Addr value={f.address} head={8} tail={6} toast={toast} />
                      <span className={`badge ${done ? "on" : ""}`}>
                        {f.passActive ? `扫描中 ${f.cursor}/${f.passSize}` : done ? `本轮已扫完 · 第 ${f.passCount} 遍` : "空闲"}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        disabled={!!busy}
                        onClick={() =>
                          run(
                            `scan-${f.address}`,
                            "scanFactory",
                            [f.address, L.maxScan || 10],
                            "请在钱包确认「扫描工厂」交易（分页读取金库快照）",
                            "本批扫描完成"
                          )
                        }
                      >
                        {fbusy ? "扫描中…" : `扫描 ${L.maxScan || 10} 个`}
                      </button>
                    </div>
                    <div className="bar" style={{ marginTop: 6 }}>
                      <i style={{ width: `${pct}%` }} />
                    </div>
                    <p className="muted sm" style={{ margin: "4px 0 0" }}>
                      游标 {f.cursor.toString()} / {f.passSize.toString()} · 已提交候选 {f.committedLen}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="muted sm">榜单合约暂无已登记工厂，或工厂状态读取失败。</p>
          )}
          <p className="muted sm" style={{ margin: "8px 0 0" }}>
            结算只采纳「本轮扫描完成」的工厂快照；若点结算预演提示无排名（NoRanking），对工厂再点一次扫描开启并完成新一轮即可（金库数量少时一笔就能扫完）。
          </p>
        </div>

        <div className="vp-box">
          <h4>结算与回购</h4>
          <div className="vp-exec-actions" style={{ marginTop: 8 }}>
            <button
              type="button"
              className={`btn btn-gold btn-sm vp-exec-btn${board.due ? "" : " is-wait"}`}
              disabled={!!busy || !board.due}
              title={board.due ? "" : "结算间隔未到"}
              onClick={() =>
                run("finalize", "finalizeRanking", [], "请在钱包确认「结算本轮排名」交易", "本轮排名已结算")
              }
            >
              <span>{busy === "finalize" ? "结算中…" : board.due ? "⚡ 结算本轮排名" : `${mmss(remain)} 后可结算`}</span>
              <i className="mono">finalizeRanking()</i>
            </button>
            <button
              type="button"
              className={`btn btn-gold btn-sm vp-exec-btn${buyFunded ? "" : " is-wait"}`}
              disabled={!!busy || !buyFunded}
              title={!hasConfirmed ? "暂无确认榜一" : !buyFunded ? "可花资金不足或未留足 gas 储备" : ""}
              onClick={() =>
                run("buyback", "executeBuyback", [], "请在钱包确认「执行榜单回购」交易", "榜单回购已执行并打入黑洞")
              }
            >
              <span>
                {busy === "buyback"
                  ? "回购中…"
                  : !hasConfirmed
                    ? "待榜一确认"
                    : !buyFunded
                      ? "回购资金不足"
                      : "⚡ 执行榜单回购"}
              </span>
              <i className="mono">executeBuyback()</i>
            </button>
          </div>
          <p className="muted sm" style={{ marginTop: 8 }}>
            结算要求间隔到期且每个工厂本轮都已扫描完成；回购还要求榜一已确认、处于回购冷却外、余额在保留 gas 储备后达到最小回购额，且 TWAP / 报价可用。不满足时交易不会发出，预演会给出合约原因。
          </p>
        </div>
      </div>

      {err ? <div className="modal-err" style={{ marginTop: 12 }}><b>未完成：</b>{err}</div> : null}
    </div>
  );
}

function Tank({ title, value, cap, note, tone, children }) {
  const pct = cap > 0n ? Math.min(100, Number((value * 10000n) / cap) / 100) : 0;
  return (
    <div className={`tank ${tone}`}>
      <div className="tank-head">
        <span className="tank-title">{title}</span>
        <b className="mono">{fmtBnb(value, 6)} <i>{children}</i></b>
      </div>
      <div className="bar"><i style={{ width: `${pct}%` }} /></div>
      <p className="muted sm">{note}</p>
    </div>
  );
}

function BandStrip({ band, marketCap }) {
  if (!band) return <p className="muted sm">band() 读取失败</p>;
  const { floor, ceiling, ref, inventory, defending, selling } = band;
  if (ref === 0n) {
    return (
      <div className="band">
        <div className="band-track"><span className="band-mark" style={{ left: "50%" }} /></div>
        <p className="muted sm">托底还没初始化：等 keeper 第一次调用 support() 后，合约会记录参考高点；之后市值只要跌破参考高点（有人卖出），托底池就会买入回购。</p>
      </div>
    );
  }
  if (inventory === 0n || ceiling === 0n) {
    return (
      <div className="band">
        <div className="band-track">
          <span className="band-zone" style={{ left: "0%", width: "50%" }} />
          <span className="band-ref" style={{ left: "50%" }} title={`参考高点 ${fmtUsd(ref)} USDT`} />
        </div>
        <div className="band-labels mono sm">
          <span>买入线（参考高点）{fmtUsd(floor, 6)}</span>
          <span>参考高点 {fmtUsd(ref, 6)}</span>
          <span>止盈线 —</span>
        </div>
        <p className="muted sm">
          {marketCap < floor || defending
            ? "市值跌破参考高点（有人卖出）→ 托底池连续买入回购，直到回到参考高点（单笔上限 5 BNB）。"
            : "托底暂无持仓：市值跌破参考高点即视为有人卖出，托底池自动买入回购；买入后按持仓均价 +15% 止盈。"}
        </p>
      </div>
    );
  }
  const top = ceiling > floor ? ceiling : floor;
  const span = top - floor;
  const pos = span > 0n ? Math.min(100, Math.max(0, Number(((marketCap - floor) * 10000n) / span) / 100)) : 50;
  const rel = (x) => (span > 0n ? Math.min(100, Math.max(0, Number(((x - floor) * 10000n) / span) / 100)) : 50);
  return (
    <div className="band">
      <div className="band-track">
        <span className="band-zone" style={{ left: "0%", width: `${rel(ref)}%` }} />
        <span className="band-ref" style={{ left: `${rel(ref)}%` }} title={`参考高点 ${fmtUsd(ref)} USDT`} />
        <span className="band-mark" style={{ left: `${pos}%` }} title="当前市值（USDT）" />
      </div>
      <div className="band-labels mono sm">
        <span>买入线（参考高点）{fmtUsd(floor, 6)}</span>
        <span>参考高点 {fmtUsd(ref, 6)}</span>
        <span>止盈线 {fmtUsd(ceiling, 6)}</span>
      </div>
      <p className="muted sm">
        {marketCap < floor
          ? "市值跌破参考高点（有人卖出）→ 托底池连续买入回购（单笔上限 5 BNB），直到回到参考高点。"
          : marketCap >= ceiling
            ? (selling || marketCap >= ref
                ? "市值达到持仓均价 +15% → 托底池持续卖出止盈；价格维持不跌破止盈线就会一直卖，直到托底库存全部卖完。"
                : "市值仍低于参考高点 → 继续买入回购至参考高点，再开始持续止盈卖出。")
            : "市值在参考高点与止盈线之间 → 持有托底库存，等待继续上涨止盈。"}
      </p>
    </div>
  );
}

// 销毁分红：用户把本币打进黑洞累计份额；待领分红满 4 USDT 自动发放到钱包，未满也可随时手动领取
function MyDividend({ row }) {
  const { wallet, cfg, provider, toast, refresh, refreshBalance, connect, switchTo, data } = useApp();
  const [info, setInfo] = useState(null); // { shares, pending, totalShares, reserve }
  const [bal, setBal] = useState(null);
  const [allow, setAllow] = useState(null);
  const [amt, setAmt] = useState("");
  const [stage, setStage] = useState("idle"); // idle | approve | burn | claim
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    if (!wallet.address) return;
    try {
      const v = new Contract(row.vault, DIVIDEND_VAULT_ABI, provider);
      const r = await v.dividendInfo(wallet.address);
      setInfo({
        shares: BigInt(r.shares ?? r[0] ?? 0n),
        pending: BigInt(r.pending ?? r[1] ?? 0n),
        totalShares: BigInt(r.totalShares ?? r[2] ?? 0n),
        reserve: BigInt(r.reserve ?? r[5] ?? 0n),
      });
      const erc = new Contract(row.coin, ERC20_ABI, provider);
      const [b, a] = await Promise.all([erc.balanceOf(wallet.address), erc.allowance(wallet.address, row.vault)]);
      setBal(BigInt(b));
      setAllow(BigInt(a));
    } catch (_) {}
  }, [row.vault, row.coin, provider, wallet.address]);

  useEffect(() => {
    setInfo(null);
    setBal(null);
    setAllow(null);
    setErr("");
    setAmt("");
  }, [row.vault]);

  useEffect(() => {
    if (!wallet.address) return;
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [load, wallet.address, data.updatedAt]);

  const amount = useMemo(() => {
    try {
      const t = String(amt || "").trim();
      if (!/^\d*\.?\d+$/.test(t)) return 0n;
      return parseUnits(t, 18);
    } catch (_) {
      return 0n;
    }
  }, [amt]);

  // 直接从钱包取当前账号 / 链，避免刚 connect 后 React 闭包里的 wallet 还是旧值
  const currentAccount = async () => {
    const eth = getEth();
    if (!eth) throw new Error("未检测到浏览器钱包：请先安装 MetaMask 或 OKX 钱包，然后刷新本页");
    let accs = [];
    try {
      accs = await eth.request({ method: "eth_requestAccounts" });
    } catch (_) {
      accs = await eth.request({ method: "eth_accounts" });
    }
    if (!accs || !accs.length) throw new Error("钱包没有返回账户，请先在钱包里解锁");
    const cid = Number(await eth.request({ method: "eth_chainId" }));
    if (cid !== cfg.chainId) {
      const r = await switchTo();
      if (!r.ok) throw new Error(r.error || `请先把钱包切换到「${cfg.name}」`);
    }
    return accs[0];
  };

  const sendFresh = async (txReq) => {
    const eth = getEth();
    const bp = new BrowserProvider(eth);
    const signer = await bp.getSigner();
    return signer.sendTransaction(txReq);
  };

  const ensureWallet = async () => {
    const eth = getEth();
    if (!eth) {
      setErr("未检测到浏览器钱包：请先安装 MetaMask 或 OKX 钱包，然后刷新本页");
      return false;
    }
    if (!wallet.address) {
      const r = await connect();
      if (!r.ok) {
        setErr(r.error);
        return false;
      }
    }
    return true;
  };

  const doClaim = async () => {
    if (stage !== "idle") return;
    setErr("");
    if (!(await ensureWallet())) return;
    try {
      const who = await currentAccount();
      // 现读链上待领取额，不依赖可能还没刷新到的面板数据
      const v = new Contract(row.vault, DIVIDEND_VAULT_ABI, provider);
      const r = await v.dividendInfo(who);
      const pending = BigInt(r.pending ?? r[1] ?? 0n);
      if (pending <= 0n) {
        setErr("当前没有可领取的分红：先销毁本币参与分红，等分红池入账后再来领取");
        load();
        return;
      }
      setStage("claim");
      toast("info", "请在钱包里确认「领取分红」交易");
      const tx = await sendFresh({ to: row.vault, data: dividendVaultIface.encodeFunctionData("claimDividend", []) });
      const rc = await tx.wait();
      if (!rc || Number(rc.status) !== 1) throw new Error("交易已上链但执行失败");
      toast("ok", `已领取 ${fmtBnb(pending, 8)} ${cfg.symbol} 分红到你的钱包`);
      setStage("idle");
      refresh();
      refreshBalance();
      load();
    } catch (e) {
      const rej = e && (e.code === "ACTION_REJECTED" || e.code === 4001 || e?.info?.error?.code === 4001);
      setErr(rej ? "你已在钱包里取消了这笔交易" : errText(e));
      setStage("idle");
    }
  };

  const doBurn = async () => {
    if (stage !== "idle") return;
    setErr("");
    if (amount <= 0n) {
      setErr("请输入要销毁的本币数量");
      return;
    }
    if (!(await ensureWallet())) return;
    try {
      const who = await currentAccount();
      const erc = new Contract(row.coin, ERC20_ABI, provider);
      const [b, a] = await Promise.all([erc.balanceOf(who), erc.allowance(who, row.vault)]);
      const balNow = BigInt(b);
      const allowNow = BigInt(a);
      if (amount > balNow) {
        setErr(`销毁数量超过钱包余额（${fmtToken(balNow, 4)} ${row.symbol || ""}）`);
        return;
      }
      if (allowNow < amount) {
        setStage("approve");
        toast("info", "首次销毁需先授权金库转走这笔本币，请在钱包确认 approve");
        const at = await sendFresh({ to: row.coin, data: erc20Iface.encodeFunctionData("approve", [row.vault, amount]) });
        const arc = await at.wait();
        if (!arc || Number(arc.status) !== 1) throw new Error("approve 交易执行失败");
      }
      setStage("burn");
      toast("info", "请在钱包里确认「销毁并参与分红」交易");
      const tx = await sendFresh({ to: row.vault, data: dividendVaultIface.encodeFunctionData("burnForDividend", [amount]) });
      const rc = await tx.wait();
      if (!rc || Number(rc.status) !== 1) throw new Error("交易已上链但执行失败");
      toast("ok", `已把 ${fmtToken(amount)} ${row.symbol || ""} 打进黑洞并加入分红`);
      setAmt("");
      setStage("idle");
      refresh();
      load();
    } catch (e) {
      const rej = e && (e.code === "ACTION_REJECTED" || e.code === 4001 || e?.info?.error?.code === 4001);
      setErr(rej ? "你已在钱包里取消了这笔交易" : errText(e));
      setStage("idle");
    }
  };

  const busy = stage !== "idle";
  const sym = row.symbol || "";
  const wrongNet = !!wallet.address && wallet.chainId !== cfg.chainId;
  const pct = info && info.totalShares > 0n && info.shares > 0n ? Number((info.shares * 1000000n) / info.totalShares) / 10000 : 0;
  const label = stage === "approve" ? "钱包授权中…" : stage === "burn" ? "钱包确认中…" : stage === "claim" ? "领取确认中…" : "";
  // 满 4 USDT 自动发放（升级后的金库才有 autoPayThreshold / autoPayDue；旧金库 row.autoPay 为 null）
  const ap = row.autoPay || null;
  const apLive = !!(ap && ap.live && ap.threshold > 0n);
  const pendingUsd = info && ap && ap.rate > 0n ? (info.pending * ap.rate) / 10n ** 18n : null;
  const reached = apLive && info && info.pending > 0n && info.pending >= ap.threshold;
  const claimText = !wallet.address
    ? "连接钱包"
    : wrongNet
      ? `切换到 ${cfg.name} 后领取`
      : info && info.pending > 0n
        ? `领取 ${fmtBnb(info.pending, 8)} ${cfg.symbol} 分红`
        : "暂无可领取的分红";

  return (
    <div className="vp-box my-div">
      <div className="my-div-head">
        <h4>我的销毁分红（满 4 USDT 自动发放 · 也可随时领取）</h4>
        <span className="muted sm">
          {apLive
            ? `单个地址待领分红折合满 4 USDT（约 ${fmtBnb(ap.threshold, 6)} ${cfg.symbol}）自动发放到钱包；未满也可随时点「领取」提前提走`
            : "当前金库来自旧工厂，未启用自动发放：先销毁本币累计份额，再点「领取」把 BNB 提走"}
        </span>
      </div>
      {!wallet.address ? (
        <div className="my-div-connect">
          <p className="muted sm">连接钱包后可查看：我累计销毁了多少 {sym || "本币"}、现在能领多少 {cfg.symbol} 分红。</p>
          <button type="button" className="btn btn-gold btn-sm" disabled={busy} onClick={async () => { const r = await connect(); if (!r.ok) toast("err", r.error); }}>
            连接钱包
          </button>
        </div>
      ) : (
        <>
          <div className="my-div-stats">
            <div className="my-div-stat">
              <span>我的累计销毁份额</span>
              <b className="mono">{info ? fmtToken(info.shares, 4) : "…"} <i>{sym}</i></b>
            </div>
            <div className="my-div-stat hl">
              <span>我的待领取分红</span>
              <b className="mono">{info ? fmtBnb(info.pending, 8) : "…"} <i>{cfg.symbol}</i></b>
            </div>
            <div className="my-div-stat">
              <span>我占销毁总份额</span>
              <b className="mono">{info ? `${pct.toFixed(4)}%` : "…"}</b>
            </div>
            <div className="my-div-stat">
              <span>我的 {sym} 余额</span>
              <b className="mono">{bal !== null ? fmtToken(bal, 4) : "…"}</b>
            </div>
          </div>

          {apLive ? (
            <div className="my-div-auto">
              {reached
                ? `⚡ 你的待领分红${pendingUsd !== null ? `（≈ ${fmtUsd(pendingUsd)} USDT）` : ""}已达自动发放线：keeper 下一轮会自动发到你的钱包（任何人调用 autoPay() 也可触发）；想立即到账可点下面「领取」。`
                : `⚡ 自动发放：单个地址待领分红折合满 4 USDT（约 ${fmtBnb(ap.threshold, 6)} ${cfg.symbol}）自动发到钱包，当前${pendingUsd !== null ? `待领 ≈ ${fmtUsd(pendingUsd)} USDT` : "未达门槛"}，未满也可随时点「领取」提前提走。`}
            </div>
          ) : null}
          {wrongNet ? (
            <div className="my-div-note">
              <span>钱包当前不在「{cfg.name}」，领取 / 销毁前需要先切换网络。</span>
              <button type="button" className="btn btn-warn btn-sm" disabled={busy} onClick={async () => { const r = await switchTo(); if (!r.ok) toast("err", r.error); else toast("ok", `已切换到 ${cfg.name}`); }}>
                切换到 {cfg.name}
              </button>
            </div>
          ) : null}
          <div className="my-div-actions">
            <button
              type="button"
              className="btn btn-gold btn-sm"
              disabled={busy || (!!wallet.address && (!info || info.pending <= 0n) && !wrongNet)}
              onClick={doClaim}
            >
              {stage === "claim" ? label : claimText}
            </button>
            <div className="my-div-burn">
              <input
                className="lt-search my-div-input"
                value={amt}
                inputMode="decimal"
                placeholder={`要销毁的 ${sym || "本币"} 数量`}
                disabled={busy}
                onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ""))}
                aria-label="要销毁的本币数量"
              />
              <button type="button" className="chipbtn" disabled={busy || bal === null || bal === 0n} onClick={() => setAmt(bal !== null ? fmtToken(bal, 6).replace(/,/g, "") : "")}>全部</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy || amount <= 0n} onClick={doBurn}>
                {stage === "approve" || stage === "burn" ? label : (allow !== null && allow < amount ? "授权并销毁参与分红" : "销毁并参与分红")}
              </button>
            </div>
          </div>
          {err ? <div className="modal-err"><b>未完成：</b>{err}</div> : null}
          <p className="muted sm">
            规则：调用 <code className="mono">burnForDividend(数量)</code> 把本币直接打进黑洞地址，按「累计销毁量」占比分销毁分红池的 {cfg.symbol}。份额一直有效、不会过期；每次有新销毁前，池里已有的 BNB 会先按旧份额入账。已分配未领的 {cfg.symbol} 放在金库分红储备里{info ? `（当前储备 ${fmtBnb(info.reserve, 6)} ${cfg.symbol}）` : ""}。
            {apLive
              ? `单个地址待领满 4 USDT（约 ${fmtBnb(ap.threshold, 6)} ${cfg.symbol}）后由 keeper 或任何人调用 autoPay() 自动发到钱包；未满时也可以随时点「领取」调用 claimDividend() 提前提走。`
              : "当前金库未启用自动发放，需要自己点「领取」调用 claimDividend() 提到钱包。"}
          </p>
        </>
      )}
    </div>
  );
}

// 金库方法常见 custom error 的中文说明（预演失败时展示）
const VAULT_ERR_CN = {
  BurnPoolTooSmall: "自销毁池资金不足（未达到本轮销毁步长 / 最低执行额）",
  SupportPoolTooSmall: "托底池资金不足（单轮至少 0.006 BNB）",
  PoolTooSmall: "池子资金不足（未达到本轮最低执行额）",
  BurnTooSoon: "本轮冷却中，请稍后再试",
  SupportTooSoon: "托底本轮冷却中（新开一轮间隔 5 分钟；防守/止盈进行中可连续块执行）",
  LpTooSoon: "自动做市本轮冷却中，请稍后再试",
  NotOnDex: "当前代币尚未迁移到 DEX，做市暂时不能执行",
  OneTradePerBlock: "同一区块只能成交一次，请下一区块再试",
  TradeCapExceeded: "超出单笔交易上限（托底单笔最多 5 BNB）",
  DailyCapExceeded: "金库当日交易额度已用完",
  OutsideBand: "当前市值未跌破参考高点，也未到持仓止盈线，托底本轮无需出手",
  NothingInInventory: "托底库存为 0，暂无可卖",
  SupportDisabled: "当前金库未开启托底",
  ZeroLeader: "当前榜单没有可买入的羊王",
  HaltedByGuardian: "金库已被 Guardian 暂停",
  ZeroQuote: "报价为 0（盘口异常或未上线）",
  NothingToClaim: "当前地址没有待领的 gas 补贴",
};

// 金库可用余额 / gas 补贴 / 执行本轮回购（本金来自金库对应池子，执行者只付 gas）
function VaultExec({ row }) {
  const { toast, cfg, provider, wallet, connect, switchTo, refresh, refreshBalance } = useApp();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [owed, setOwed] = useState(null);
  const now = useNow();
  const isDiv = row?.model === "dividend";
  const sub = row?.subsidy || null;
  const rdy = isDiv ? row?.dready : row?.ready;
  const p = row?.pools;
  const dp = row?.dividendPools;
  const gc = row?.gconfig;
  const dc = row?.dconfig;

  const loadOwed = useCallback(async () => {
    if (!wallet.address || !row || !row.vault) {
      setOwed(null);
      return;
    }
    try {
      const c = new Contract(row.vault, isDiv ? DIVIDEND_VAULT_ABI : VAULT_ABI, provider);
      const v = await c.subsidyOwed(wallet.address);
      setOwed(BigInt(v ?? 0n));
    } catch (_) {
      setOwed(null);
    }
  }, [row?.vault, isDiv, wallet.address, provider]);

  useEffect(() => {
    loadOwed();
  }, [loadOwed, row?.avail, row?.stats, row?.subsidy]);

  if (!row) return null;

  const defaultMin = 6_000_000_000_000_000n; // 0.006 BNB
  const burnMin = isDiv ? (dc && dc.burnMin ? dc.burnMin : defaultMin) : (gc && gc.burnMin ? gc.burnMin : defaultMin);
  const maxTrade = isDiv ? (dc && dc.maxTrade ? dc.maxTrade : 0n) : (gc && gc.maxTrade ? gc.maxTrade : 0n);
  const supportMax = gc && gc.supportMaxTrade ? gc.supportMaxTrade : 5_000_000_000_000_000_000n;
  const legs = isDiv
    ? [
        { key: "marketMake", fn: "marketMake", name: "自动做市", sub: "来回买卖 · 单轮上限", tone: "own", bps: dc ? dc.lpBps : 2000, jar: dp ? dp.lpNow : null, ready: !!(rdy && rdy.canLp), at: rdy ? rdy.nextLpAt : 0, min: burnMin },
        { key: "leaderBurn", fn: "leaderBurn", name: "羊王回购", sub: "整池一次买入销毁", tone: "lead", bps: dc ? dc.leaderBps : 2000, jar: dp ? dp.leaderNow : null, ready: !!(rdy && rdy.canLeaderBurn), at: rdy ? rdy.nextLeaderBurnAt : 0, min: burnMin },
      ]
    : [
        // 羊王重构后金库内只有自销毁 / 托底两池；20% 榜单分账在分账时直接转给
        // GoatLeaderBuyback，由榜单合约的 scan/finalize/executeBuyback 处理，金库没有 leaderBurn。
        { key: "burn", fn: "burn", name: "本币回购", sub: "自销毁", tone: "own", bps: gc ? gc.ownBurnBps : 4000, jar: p ? p.ownNow : null, ready: !!(rdy && rdy.canBurn), at: rdy ? rdy.nextBurnAt : 0, min: 0n },
        { key: "support", fn: "support", name: "托底回购", sub: "跌破高点买 · 涨15%持续卖到空仓", tone: "sup", bps: gc ? gc.supportBps : 3000, jar: p ? p.supportNow : null, ready: !!(rdy && rdy.canSupport), at: rdy ? rdy.nextSupportAt : 0, min: burnMin },
      ];
  const usable = legs.reduce((s, l) => s + (l.jar || 0n), 0n);
  const bpsSum = legs.reduce((s, l) => s + (l.bps || 0), 0);
  const sharePct = (l) => (usable > 0n ? Number(((l.jar || 0n) * 10000n) / usable) / 100 : bpsSum ? Math.round((l.bps / bpsSum) * 10000) / 100 : 0);
  const anyReady = legs.some((l) => l.ready);
  const anyCooling = legs.some((l) => !l.ready && l.at > now);
  const statusText = anyReady ? "可执行" : anyCooling ? "冷却中 / 待轮到" : "等待资金积累";
  // 现役羊王工厂金库每轮自销毁步长 0.00009–0.0003 BNB；早期 legacy 金库实现仍是旧的 0.00003–0.00006 BNB
  const gLegacy = !isDiv && !!(row.config && row.config.legacy);
  const rangeText = isDiv
    ? `做市满 ${fmtBnb(burnMin, 6)} BNB 执行（单轮上限 ${fmtBnb(maxTrade, 4)} BNB）· 羊王满 ${fmtBnb(burnMin, 6)} BNB 整池一次买入`
    : `${gLegacy ? "自销毁 0.00003–0.00006" : "自销毁 0.00009–0.0003"} BNB/轮（最短 1 秒）· 托底 ${fmtBnb(burnMin, 6)}–${fmtBnb(supportMax, 4)} BNB · 20% 榜单分账直注 GoatLeaderBuyback，由榜单统一扫描结算回购`;
  const gwei = (w) => {
    const n = Number(w || 0n) / 1e9;
    return String(+n.toFixed(n >= 0.01 ? 4 : 6));
  };
  const subOn = !!(sub && sub.rewardBps > 0);
  const pct = subOn ? sub.rewardBps / 100 : 130;
  const subGasText = sub ? gwei(sub.rewardGasPrice) : "0.1";
  const subCapText = sub ? fmtBnb(sub.cap, 6) : "0.003";

  const prepareWallet = async () => {
    const eth = getEth();
    if (!eth) throw new Error("未检测到浏览器钱包：请先安装 MetaMask 或 OKX 钱包，然后刷新本页");
    if (!wallet.address) {
      const c = await connect();
      if (!c.ok) throw new Error(c.error || "请先连接钱包");
    }
    let accs = await eth.request({ method: "eth_accounts" });
    if (!accs || !accs.length) accs = await eth.request({ method: "eth_requestAccounts" });
    if (!accs || !accs.length) throw new Error("钱包没有返回账户，请先在钱包里解锁");
    const cid = Number(await eth.request({ method: "eth_chainId" }));
    if (cid !== cfg.chainId) {
      const s = await switchTo();
      if (!s.ok) throw new Error(s.error || `请先把钱包切换到「${cfg.name}」`);
    }
    return { eth, accs };
  };

  const sendVaultCall = async (key, data, pendingMsg, okMsg) => {
    const { eth, accs } = await prepareWallet();
    // 提交前模拟（eth_call）：会回滚就直接提示原因，不让钱包白签名
    try {
      await provider.call({ from: accs[0], to: row.vault, data });
    } catch (e) {
      const raw = e?.data || e?.info?.error?.data || e?.error?.data;
      const parsed = raw && (isDiv ? dividendVaultIface : vaultIface).parseError(raw);
      throw new Error(`预演未通过：${(parsed && VAULT_ERR_CN[parsed.name]) || errText(e)}`);
    }
    setBusy(key);
    toast("info", pendingMsg);
    const bp = new BrowserProvider(eth);
    const signer = await bp.getSigner(accs[0]);
    const tx = await signer.sendTransaction({ to: row.vault, data });
    const rc = await tx.wait();
    if (!rc || Number(rc.status) !== 1) throw new Error("交易已上链但执行失败");
    toast("ok", okMsg);
    refresh();
    refreshBalance();
    await loadOwed();
  };

  const runLeg = async (leg) => {
    if (busy) return;
    setErr("");
    try {
      const data = (isDiv ? dividendVaultIface : vaultIface).encodeFunctionData(leg.fn, []);
      await sendVaultCall(
        leg.key,
        data,
        `请在钱包里确认「执行本轮${leg.name}」交易（本金来自金库，你只付 gas）`,
        `${leg.name}本轮已确认；gas 补贴已发放或记账，可在本面板查看待领补贴`
      );
    } catch (e) {
      const rej = e && (e.code === "ACTION_REJECTED" || e.code === 4001 || e?.info?.error?.code === 4001);
      setErr(rej ? "你已在钱包里取消了这笔交易" : errText(e));
    } finally {
      setBusy("");
    }
  };

  const claimOwed = async () => {
    if (busy) return;
    setErr("");
    try {
      const data = (isDiv ? dividendVaultIface : vaultIface).encodeFunctionData("claimSubsidy", []);
      await sendVaultCall("claim", data, "请在钱包里确认「领取 gas 补贴」交易", "gas 补贴已领取到钱包");
    } catch (e) {
      const rej = e && (e.code === "ACTION_REJECTED" || e.code === 4001 || e?.info?.error?.code === 4001);
      setErr(rej ? "你已在钱包里取消了这笔交易" : errText(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="vp-exec">
      <div className="vp-exec-title">
        <span className="vp-exec-crown" aria-hidden="true">♛</span>
        <div>
          <h4>{isDiv ? "销毁分红金库" : "托底与销毁金库"}</h4>
          <span className="muted sm">{isDiv ? "做市 + 羊王回购 · 链上执行" : "自销毁 + 托底 · 链上执行"}</span>
        </div>
      </div>
      <div className="vp-exec-hero">
        <div className="vp-exec-top">
          <div className="vp-exec-bal">
            <span className="muted sm">本轮回购本金</span>
            <b className="mono big">{fmtBnb(usable, 8)} <i>{cfg.symbol}</i></b>
          </div>
          <span className={`vp-exec-status ${anyReady ? "ok" : ""}`}>{anyReady ? "⚡ " : "〰 "}{statusText}</span>
        </div>
        <div className="vp-exec-range muted sm mono">{rangeText}</div>
        <div className="vp-exec-bar" aria-hidden="true">
          {legs.map((l) => (l.jar && usable > 0n ? <i key={l.key} className={`seg-${l.tone}`} style={{ flex: `${Math.max(Number((l.jar * 10000n) / usable), 2)} 0 0` }} /> : null))}
        </div>
        <div className={`vp-exec-legs n${legs.length}`}>
          {legs.map((l) => (
            <div key={l.key} className="vp-exec-leg">
              <span className={`vp-exec-leg-name t-${l.tone}`}>{l.tone === "lead" ? "♛" : l.tone === "sup" ? "◈" : "♨"} {l.name} <i className="muted sm">{l.sub}</i></span>
              <div className="vp-exec-leg-pct"><b className={`mono t-${l.tone}`}>{sharePct(l)}%</b><span className="muted sm">{cfg.symbol} 池</span></div>
              <span className="muted sm mono">配额 {l.jar !== null ? fmtBnb(l.jar, 8) : "—"} {cfg.symbol}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="vp-exec-meta">
        <span className="vp-exec-chip">金库可用余额 <b className="mono">{row.avail !== null && row.avail !== undefined ? fmtBnb(row.avail, 8) : "—"} {cfg.symbol}</b></span>
        <span className="vp-exec-chip">最高补贴预留（单次硬顶） <b className="mono">{sub ? fmtBnb(sub.cap, 8) : "—"} {cfg.symbol}</b></span>
        <span className="vp-exec-chip">⚡ 当前链上补贴 <b className="mono">{sub ? (subOn ? `${subGasText} gwei × ${pct}%` : "未开启") : "—"}</b></span>
        <span className="vp-exec-chip">今日已补贴 <b className="mono">{sub ? `${sub.rewardedToday !== null ? fmtBnb(sub.rewardedToday, 8) : "—"} / ${fmtBnb(sub.rewardDailyCap, 4)}` : "—"}</b> {cfg.symbol}</span>
        <span className={`vp-exec-chip${owed && owed > 0n ? " hl" : ""}`}>我的待领补贴 <b className="mono">{wallet.address ? (owed !== null ? `${fmtBnb(owed, 8)} ${cfg.symbol}` : "—") : "连接钱包查看"}</b></span>
        {sub && !sub.live ? <span className="muted sm">旧版金库未暴露今日已补视图，按默认参数显示</span> : null}
      </div>
      <div className="vp-exec-actions">
        {legs.map((l) => {
          const funded = l.min > 0n && (l.jar || 0n) < l.min;
          const wait = !l.ready && l.at && l.at > now ? `${mmss(l.at - now)} 后可动` : funded ? `满 ${fmtBnb(l.min, 6)} 后可执行` : "暂未就绪（待注资 / 冷却中）";
          const btnLabel = busy === l.key ? "钱包确认中…" : l.ready ? `⚡ 执行本轮${l.name}` : wait;
          const extra = l.key === "leaderBurn" && l.min > 0n ? ` · 满 ${fmtBnb(l.min, 6)} 整池` : l.key === "marketMake" && l.min > 0n ? ` · 满 ${fmtBnb(l.min, 6)}` : "";
          return (
            <button key={l.key} type="button" className={`btn btn-gold btn-sm vp-exec-btn${l.ready ? "" : " is-wait"}`} disabled={!!busy || !l.ready} title={l.ready ? "" : wait} onClick={() => runLeg(l)}>
              <span>{btnLabel}</span>
              <i className="mono">池 {l.jar !== null ? fmtBnb(l.jar, 6) : "—"} {cfg.symbol}{extra}</i>
            </button>
          );
        })}
        {wallet.address && owed !== null && owed > 0n ? (
          <button type="button" className="btn btn-ghost btn-sm vp-exec-btn" disabled={!!busy} onClick={claimOwed}>
            <span>{busy === "claim" ? "领取中…" : "领取 gas 补贴"}</span>
            <i className="mono">待领 {fmtBnb(owed, 8)} {cfg.symbol}</i>
          </button>
        ) : null}
      </div>
      <p className="muted sm">
        {isDiv
          ? "本金来自金库对应池子（自动做市池 / 羊王回购池）· 执行者支付 Gas · 提交前先预演交易。"
          : "本金来自金库对应池子（自销毁池 / 托底池）；榜单分账（20%）在分账时已直接转给榜单合约，不在本金库内，也没有金库内的榜首回购按钮。· 执行者支付 Gas · 提交前先预演交易。"}
        {subOn
          ? ` gas 补贴 = 实际消耗 gas × min(${subGasText} gwei, tx.gasprice) × ${pct}%，单次硬顶 ${subCapText} ${cfg.symbol}，在 swap 前从本轮出金的池子预付；池子不够按余额封顶，直接发放失败会记账，执行者可用 claimSubsidy() 领取。`
          : " 当前金库 gas 补贴未开启。"}
      </p>
      {err ? <div className="modal-err"><b>未完成：</b>{err}</div> : null}
    </div>
  );
}

function DividendVaultPanel({ row, onTrade }) {
  const { toast, cfg } = useApp();
  const now = useNow();
  if (!row) return null;
  const p = row.dividendPools;
  const s = row.dstats;
  const rd = row.dready;
  const dc = row.dconfig;
  const dd = dc ? dc.dividendBps / 100 : 50;
  const dl = dc ? dc.lpBps / 100 : 20;
  const dg = dc ? dc.leaderBps / 100 : 20;
  const dPlatBps = dc ? 10000 - (dc.dividendBps + dc.lpBps + dc.leaderBps) : 1000;
  const dPlat = dPlatBps / 100; // 现役销毁分红工厂固定 10%，历史金库可能是 5% 或旧佣金制
  const dNew = dPlatBps === 1000 || dPlatBps === 500;
  return (
    <div className="vault-panel card">
      <div className="vp-head">
        <div className="coin-cell">
          <Avatar symbol={row.symbol} size={46} />
          <div>
            <div className="vp-title">
              <b>{row.symbol || "—"}</b>
              <span className="muted">{row.name || "—"}</span>
              <span className="badge gold">{dNew ? `销毁分红 · ${dd}/${dl}/${dg} + 平台 ${dPlat}%` : `销毁分红 · ${dd}/${dl}/${dg}（早期）`}</span>
              {row.isLeader ? <span className="badge gold">👑 当前榜首</span> : null}
              <span className="badge">第 #{row.index} 个金库</span>
            </div>
            <div className="vp-addrs">
              <span className="muted sm">代币</span>
              <Addr value={row.coin} head={8} tail={6} toast={toast} />
              <span className="muted sm">金库</span>
              <Addr value={row.vault} head={8} tail={6} toast={toast} />
            </div>
          </div>
        </div>
        <div className="vp-mcap">
          <span className="muted sm">市值（USDT）</span>
          <b className="mono big">{row.marketCap ? fmtUsd(row.marketCap) : "—"} <i>USDT</i></b>
          <span className="muted sm mono">价格 {row.priceWad ? fmtPrice(row.priceWad) : "—"} USDT · 供应 {fmtToken(row.supply, 0)}</span>
          <button type="button" className="btn btn-gold btn-sm vp-trade" onClick={() => onTrade(row)}>买入 / 卖出 {row.symbol || ""}</button>
        </div>
      </div>

      <div className="tanks">
        <Tank title={`销毁分红池（${dd}%）`} value={p ? p.dividendNow : 0n} cap={50_000_000_000_000_000n} tone="t-sup" note={`${dd}% 金库实收税额：用户把本币打进黑洞（burnForDividend）即按累计销毁量占比分 BNB；${row.autoPay && row.autoPay.live ? `单个地址待领满 4 USDT（约 ${fmtBnb(row.autoPay.threshold, 6)} BNB）自动发放到钱包，未满也可随时自己点「领取」（claimDividend）提前提走` : "当前旧金库未启用自动发放，需要自己点「领取」（claimDividend）提到钱包"}，已分配未领的放在分红储备里${dNew ? `。平台维护 ${dPlat}% 从销毁分红腿里出（60%→${60 - dPlat}%）` : ""}。`}>
          {cfg.symbol}
        </Tank>
        <Tank title={`自动做市池（${dl}%）`} value={p ? p.lpNow : 0n} cap={50_000_000_000_000_000n} tone="t-lead" note={`${dl}% 金库实收税额：机器人每 5 分钟用做市池预算从 Flap Portal 买入本币，紧接着把买到的本币全部卖回 BNB，卖回的钱 + 零钱回到做市池滚下一轮——来回买卖，不加池、不锁 LP、不烧币；曲线 / DEX 阶段都能跑，两腿都有滑点保护。`}>
          {cfg.symbol}
        </Tank>
        <Tank title={`羊王回购池（${dg}%）`} value={p ? p.leaderNow : 0n} cap={50_000_000_000_000_000n} tone="t-burn" note={`${dg}% 金库实收税额：池子达到 burnMin（当前 0.006 BNB）后整池一次性买入当前羊王（市值第一）并打进黑洞；自身登顶也直接整池买自己，不再按单笔上限拆单。`}>
          {cfg.symbol}
        </Tank>
      </div>

      <MyDividend row={row} />

      <VaultExec row={row} />

      <div className="vp-grid">
        <div className="vp-box">
          <h4>销毁分红进度</h4>
          <dl className="kv">
            <dt>累计已分配</dt><dd className="mono">{p ? fmtBnb(p.distributed, 6) : "—"} <i>{cfg.symbol}</i></dd>
            <dt>已领取</dt><dd className="mono">{p ? fmtBnb(p.claimed, 6) : "—"} <i>{cfg.symbol}</i></dd>
            <dt>待领取储备</dt><dd className="mono">{p ? fmtBnb(p.dividendReserve, 6) : "—"} <i>{cfg.symbol}</i></dd>
            <dt>自动发放</dt>
            <dd className="mono">
              {row.autoPay && row.autoPay.live
                ? row.autoPay.eligible > 0
                  ? `满 4 USDT 自动 · 当前 ${row.autoPay.eligible} 个地址待发 ${fmtBnb(row.autoPay.total, 6)} ${cfg.symbol}`
                  : `满 4 USDT 自动（约 ${fmtBnb(row.autoPay.threshold, 6)} ${cfg.symbol}）`
                : "未启用（旧金库，仅手动领取）"}
            </dd>
            <dt>累计销毁份额</dt><dd className="mono">{s ? fmtToken(s.totalShares) : "—"} <i>枚</i></dd>
          </dl>
          <p className="muted sm">
            分配比例（金库实收税额）：{dNew ? `平台维护 ${dPlat}% / 销毁分红 ${dd}% / 自动做市 ${dl}% / 羊王回购 ${dg}%，共 100%。平台维护费从销毁分红腿里出（60%→${60 - dPlat}%），不额外加税。` : `销毁分红 ${dd}% / 自动做市 ${dl}% / 羊王回购 ${dg}%（早期旧税档金库，平台按旧佣金公式在分配前抽取约成交额的 0.06%）。`}
          </p>
        </div>
        <div className="vp-box">
          <h4>机器人就绪状态</h4>
          <ul className="ready-list">
            <li><span className={`dot ${rd && rd.canLp ? "green" : ""}`} />自动做市池 <b>{rd ? (rd.canLp ? "就绪" : rd.nextLpAt > now ? `${mmss(rd.nextLpAt - now)} 后可动` : "未就绪（待注资/冷却中）") : "—"}</b></li>
            <li><span className={`dot ${rd && rd.canLeaderBurn ? "green" : ""}`} />羊王回购池 <b>{rd ? (rd.canLeaderBurn ? "就绪" : rd.nextLeaderBurnAt > now ? `${mmss(rd.nextLeaderBurnAt - now)} 后可动` : "未就绪（待注资）") : "—"}</b></li>
          </ul>
          <p className="muted sm">做市＝来回买卖：每轮用 min(做市池, maxTrade) 先 BNB→本币买入，再把买到的本币全部卖回 BNB，所得回池继续滚；曲线与 DEX 阶段都可执行，单笔原子完成（卖腿失败则整笔回滚，金库不受损），不铸 LP。</p>
        </div>
        <div className="vp-box">
          <h4>累计统计</h4>
          <dl className="kv">
            <dt>用户烧币销毁</dt><dd className="mono">{s ? fmtToken(s.totalShares) : "—"} <i>{row.symbol}</i></dd>
            <dt>羊王买单销毁</dt><dd className="mono">{s ? fmtToken(s.leaderBurned) : "—"} <i>枚</i></dd>
            <dt>已补贴 gas</dt><dd className="mono">{s ? fmtBnb(s.rewardsPaid, 6) : "—"} <i>{cfg.symbol}</i></dd>
            <dt>做市轮次</dt><dd className="mono">{s ? s.lpCount : "—"}</dd>
            <dt>做市买入 BNB / 来回币量</dt><dd className="mono">{s ? `${fmtBnb(s.lpBnbUsed, 6)} / ${fmtToken(s.lpCoinUsed)}` : "—"}</dd>
            <dt>羊王回购花费</dt><dd className="mono">{s ? fmtBnb(s.leaderSpent, 6) : "—"} <i>{cfg.symbol}</i></dd>
          </dl>
        </div>
      </div>

      <div className="vp-foot muted sm">
        <span>创建者 <code className="mono" title={row.creator}>{shortAddr(row.creator, 8, 6)}</code></span>
        <span>工厂 <code className="mono" title={row.factory}>{shortAddr(row.factory, 8, 6)}</code></span>
        <CopyBtn text={row.coin} label="复制代币地址" toast={toast} />
        <CopyBtn text={row.vault} label="复制金库地址" toast={toast} />
        <a className="link" href={`${cfg.explorer}/address/${row.vault}`} target="_blank" rel="noreferrer">在浏览器查看金库 ↗</a>
        <span className="muted">黑洞地址 {shortAddr(DEAD, 6, 4)}</span>
      </div>
    </div>
  );
}

function VaultPanel({ row, onTrade }) {
  const { toast, cfg } = useApp();
  const now = useNow();
  if (!row) return null;
  const p = row.pools;
  const s = row.stats;
  const rd = row.ready;
  const b = row.band;
  const gc = row.gconfig;
  const ga = gc ? gc.ownBurnBps / 100 : 40;
  const gb = gc ? gc.leaderBps / 100 : 20;
  const gs = gc ? gc.supportBps / 100 : 30;
  const gSum = gc ? gc.ownBurnBps + gc.leaderBps + gc.supportBps : 9000;
  const gNew = gc ? gSum === 9000 : true; // 现役：平台 10% + 羊王 20% 固定，本币销毁/托底合计 70%
  const gDeepOld = !gNew && gSum === 9500; // 上一版：平台 5% + 本币 45 + 羊王 20 + 托底 30
  const gLegacy = !!(row.config && row.config.legacy);
  const gStep = gLegacy ? "0.00003–0.00006" : "0.00009–0.0003";
  const cd = (at) => (at ? (at <= now ? "就绪" : `${mmss(at - now)} 后`) : "—");

  return (
    <div className="vault-panel card">
      <div className="vp-head">
        <div className="coin-cell">
          <Avatar symbol={row.symbol} size={46} />
          <div>
            <div className="vp-title">
              <b>{row.symbol || "—"}</b>
              <span className="muted">{row.name || "—"}</span>
              {row.isLeader ? <span className="badge gold">👑 当前榜首</span> : null}
              <span className="badge">第 #{row.index} 个金库</span>
            </div>
            <div className="vp-addrs">
              <span className="muted sm">代币</span>
              <Addr value={row.coin} head={8} tail={6} toast={toast} />
              <span className="muted sm">金库</span>
              <Addr value={row.vault} head={8} tail={6} toast={toast} />
            </div>
          </div>
        </div>
        <div className="vp-mcap">
          <span className="muted sm">市值（USDT）</span>
          <b className="mono big">{row.marketCap ? fmtUsd(row.marketCap) : "—"} <i>USDT</i></b>
          <span className="muted sm mono">价格 {row.priceWad ? fmtPrice(row.priceWad) : "—"} USDT · 供应 {fmtToken(row.supply, 0)}</span>
          <button type="button" className="btn btn-gold btn-sm vp-trade" onClick={() => onTrade(row)}>买入 / 卖出 {row.symbol || ""}</button>
        </div>
      </div>

      <div className="tanks">
        <Tank title={`自销毁池（${ga}%）`} value={p ? p.ownNow : 0n} cap={10_000_000_000_000_000n} tone="t-burn" note={`${ga}% 金库实收税额：每轮 ${gStep} BNB、最短间隔 1 秒（每秒一笔），买回本币打进黑洞（含黑洞持仓）${gNew ? "。平台维护 10% 固定划出、不占这 70% 额度（本币销毁/托底由开发者发射时自选，默认 40/30）" : gDeepOld ? "。平台维护 5% 从本币销毁腿里出（50%→45%）" : ""}。`}>
          {cfg.symbol}
        </Tank>
        <div className="tank t-lead">
          <div className="tank-head">
            <span className="tank-title">榜单分账（{gb}% 直注）</span>
            <b className="mono">GoatLeaderBuyback</b>
          </div>
          <p className="muted sm" style={{ marginTop: 10 }}>
            {gb}% 金库实收税额在每次分账时<b>直接转给榜单合约</b>，不在本金库内形成榜首池，也没有金库内的「榜首回购」按钮。
            榜单按「工厂分页扫描 → 到点结算 → 连续轮次确认」选出榜一，随后任何人都可调用 <code className="mono">executeBuyback()</code> 用榜单资金回购并销毁。
          </p>
          {cfg.board ? (
            <div style={{ marginTop: 8 }}>
              <Addr value={cfg.board} head={8} tail={6} toast={toast} />
              <a className="link" style={{ marginLeft: 8 }} href={`${cfg.explorer}/address/${cfg.board}`} target="_blank" rel="noreferrer">浏览器 ↗</a>
            </div>
          ) : null}
        </div>
        <Tank title={`托底池（${gs}%）`} value={p ? p.supportNow : 0n} cap={50_000_000_000_000_000_000n} tone="t-sup" note={`${gs}% 金库实收税额：参考高点只上移；市值跌破参考高点（有人卖出）即触发托底买入回购，连续买入直到回到参考高点（单笔上限 5 BNB）；回到高点后达到持仓均价 +15% 开始止盈，只要价格持续在止盈线上方就连续卖出，直到库存全部卖完；池子超过 50 BNB 溢出转入销毁池。`}>
          {cfg.symbol}
        </Tank>
      </div>
      <p className="muted sm tanks-split">
        {gNew
          ? `金库实收税额分配：平台维护 10%（固定） · 本币销毁 ${ga}% · 榜单分账 ${gb}%（固定，直注 GoatLeaderBuyback 榜单合约） · 托底 ${gs}%，共 100%。平台维护费从金库实收里固定划出、不额外加税；70% 额度（默认 本币 40 / 托底 30）由开发者发射时自选。`
          : gDeepOld
            ? `金库实收税额分配：平台维护 5% · 本币销毁 ${ga}% · 榜单 / 羊王回购 ${gb}% · 托底 ${gs}%，共 100%。平台维护费从本币销毁腿里出（50%→45%），不额外加税。`
            : `金库实收税额分配：本币销毁 ${ga}% · 榜单 / 羊王回购 ${gb}% · 托底 ${gs}%（早期旧税档金库，平台按旧佣金公式在分配前抽取）。`}
      </p>

      <VaultExec row={row} />

      <div className="vp-grid">
        <div className="vp-box">
          <h4>市值托底区间</h4>
          <BandStrip band={b} marketCap={row.marketCap} />
        </div>
        <div className="vp-box">
          <h4>机器人就绪状态</h4>
          <ul className="ready-list">
            <li><span className={`dot ${rd && rd.canSupport ? "green" : ""}`} />托底池 <b>{rd ? (rd.canSupport ? "就绪" : rd.nextSupportAt > now ? `${mmss(rd.nextSupportAt - now)} 后可动` : "未就绪（待注资）") : "—"}</b></li>
            <li><span className={`dot ${rd && rd.canBurn ? "green" : ""}`} />自销毁池 <b>{rd ? (rd.canBurn ? "就绪" : rd.nextBurnAt > now ? `${mmss(rd.nextBurnAt - now)} 后可动` : "未就绪") : "—"}</b></li>
            <li><span className="dot" />榜单回购 <b>在榜单合约执行（扫描 / 结算 / 回购），不在本金库</b></li>
          </ul>
          <p className="muted sm">前两项时间由合约 readiness() 返回，机器人（keeper）按它决定何时下单；榜单结算与回购请使用本页「榜单维护」操作区。</p>
        </div>
        <div className="vp-box">
          <h4>累计统计</h4>
          <dl className="kv">
            <dt>已销毁（本币自销毁）</dt><dd className="mono">{s ? fmtToken(s.burnedOwn) : "—"} <i>{row.symbol}</i></dd>
            <dt>榜单回购销毁</dt><dd className="mono">由榜单合约统一执行</dd>
            <dt>已补贴 gas</dt><dd className="mono">{s ? fmtBnb(s.rewardsPaid, 6) : "—"} <i>{cfg.symbol}</i></dd>
            <dt>待领取补贴</dt><dd className="mono">{s ? fmtBnb(s.pendingDead, 6) : "—"} <i>{cfg.symbol}</i></dd>
            <dt>托底买 / 卖 次数</dt><dd className="mono">{s ? `${s.buys} / ${s.sells}` : "—"}</dd>
            <dt>托底累计买入 / 卖出</dt><dd className="mono">{s ? `${fmtBnb(s.bought, 4)} / ${fmtBnb(s.sold, 4)}` : "—"} <i>{cfg.symbol}</i></dd>
          </dl>
        </div>
      </div>

      <div className="vp-foot muted sm">
        <span>创建者 <code className="mono" title={row.creator}>{shortAddr(row.creator, 8, 6)}</code></span>
        <CopyBtn text={row.coin} label="复制代币地址" toast={toast} />
        <CopyBtn text={row.vault} label="复制金库地址" toast={toast} />
        <a className="link" href={`${cfg.explorer}/address/${row.vault}`} target="_blank" rel="noreferrer">在浏览器查看金库 ↗</a>
        <span className="muted">黑洞地址 {shortAddr(DEAD, 6, 4)}</span>
      </div>
    </div>
  );
}

const MECHS = [
  { k: "01", t: "自销毁池", big: "每秒", unit: "一拍", c: "t-burn", d: "交易税的一部分每轮注入 0.00009–0.0003 BNB，最短每 1 秒买一次本币直接打进黑洞。销毁不是记账，是真实减少流通。" },
  { k: "02", t: "羊王榜单合约", big: "扫描 → 结算 → 回购", unit: "20% 税费直注 · 每轮结算", c: "t-lead", d: "20% 税费在分账时直接进入 GoatLeaderBuyback 榜单合约。keeper 分页扫描各工厂金库快照，到点 finalizeRanking() 结算；榜一需连续轮次与确认延迟后才成为 confirmed。任何人都可在冷却、资金与 TWAP 条件满足时调用 executeBuyback()，用榜单资金买入确认榜一并打进黑洞，执行者获得 gas 补贴。" },
  { k: "03", t: "托底池", big: "跌破高点", unit: "买入 / 涨15%持续卖到空仓", c: "t-sup", d: "跟踪参考高点（只上移）：市值只要跌破参考高点（有人卖出）就触发托底买入，连续买入直到回到参考高点（单笔上限 5 BNB）；回到高点且达到持仓均价 +15% 开始止盈，若价格持续在止盈线上方就每块连续卖出，直到托底池的币全部卖完。池子超过 50 BNB 的部分溢出转入销毁池。" },
  { k: "04", t: "gas 补贴", big: "130–150%", unit: "0.1 gwei 上限 · 硬顶 0.003 BNB", c: "t-rew", d: "金库各执行腿（羊王为本币销毁 / 托底，分红模型另含做市 / 羊王回购）在 swap 前先按 gas 预估计提并预付补贴：按 gas 的 130%–150%，gas 价上限 0.1 gwei，单次硬顶 0.003 BNB，日上限 5 BNB；池子不够按余额封顶。直接发放失败会记账，执行者可用 claimSubsidy() 领取。榜单的扫描 / 结算 / 回购同样有独立 keeper 补贴。" },
];

function Mech() {
  return (
    <section id="mech" className="section">
      <SecHead eyebrow="MECHANISM" title="两种金库模型，各管一套分配" sub="两种模型统一：平台维护 10% 固定 + 榜单分账 20% 写死（直注 GoatLeaderBuyback 榜单合约；销毁分红模型的 20% 仍在其金库内用于羊王回购），剩余 70% 由开发者发射时自选——托底与销毁机制在本币销毁 / 托底间分（默认 40/30）；销毁分红在销毁分红 BNB / 自动做市间分（默认 50/20）。平台维护费从模型里出、不额外加税；链上税率发射时自选 1%–10%。规则都写在合约里，机器人只负责在条件满足时按下开关。" right={<a className="btn btn-ghost btn-sm" href="#docs">合约机制文档 →</a>} />
      <div className="mech-grid">
        {MECHS.map((m) => (
          <div key={m.k} className={`mech card ${m.c}`}>
            <div className="mech-top">
              <span className="mech-k mono">{m.k}</span>
              <h3>{m.t}</h3>
            </div>
            <div className="mech-big">
              <b>{m.big}</b>
              <i>{m.unit}</i>
            </div>
            <p>{m.d}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  const { data, cfg, cfgValid, refresh } = useApp();
  const rows = data.rows;
  const [sel, setSel] = useState("");
  const [tradeRow, setTradeRow] = useState(null);
  useEffect(() => {
    if (!rows.length) return;
    if (!sel || !rows.some((r) => sameAddr(r.vault, sel))) setSel(rows[0].vault);
  }, [rows, sel]);
  // 弹窗里的 token 跟着最新轮询数据走（市值 / 池子变化能实时反映）
  const tradeLive = tradeRow ? rows.find((r) => sameAddr(r.vault, tradeRow.vault)) || tradeRow : null;
  const selRow = rows.find((r) => sameAddr(r.vault, sel)) || rows[0] || null;
  const goBoard = () => {
    const el = document.getElementById("board");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="page">
      <Header page="home" />
      <main>
        <Hero onGoBoard={goBoard} />

        {data.error ? (
          <div className="banner err card">
            <b>链上读取失败：</b>{data.error}
            <button className="btn btn-ghost btn-sm" onClick={refresh}>重试</button>
          </div>
        ) : null}
        {!cfgValid.factory && !data.loading ? (
          <div className="banner warn card">
            <b>当前网络（{cfg.name} · chainId {cfg.chainId}）配置异常：未找到可用金库工厂。</b>
            请检查前端配置中的工厂地址。
          </div>
        ) : null}

        <section id="board" className="section">
          <SecHead
            eyebrow="LEADERBOARD"
            title="羊王金库榜"
            sub="按链上市值倒序。羊王模型的销毁与托底在各自金库内执行，20% 榜单分账由 GoatLeaderBuyback 统一扫描、结算与回购；榜单合约不碰用户本金。"
            right={<span className="muted sm">共 {data.loading && !rows.length ? "…" : data.rows.length} 个金库</span>}
          />
          <BoardKeeper board={data.board} />
          <BoardTable rows={rows} sel={selRow ? selRow.vault : ""} onSel={setSel} onTrade={setTradeRow} />
          {selRow ? (
            selRow.model === "dividend" ? (
              <DividendVaultPanel row={selRow} onTrade={setTradeRow} />
            ) : (
              <VaultPanel row={selRow} onTrade={setTradeRow} />
            )
          ) : null}
        </section>

        <Mech />
      </main>
      {tradeLive ? <TradeModal token={tradeLive} onClose={() => setTradeRow(null)} /> : null}
      <Footer />
    </div>
  );
}
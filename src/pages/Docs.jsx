// 合约文档页（#docs）：解释金库工厂合约机制 —— 发射流程、两种金库模型、每条分配腿、榜单与羊王回购
import React from "react";
import { useApp } from "../store.jsx";
import { Header, Footer } from "../layout.jsx";
import { SecHead, CopyBtn } from "../ui.jsx";

const TOC = [
  { id: "docs-flow", k: "01", t: "发射与资金流" },
  { id: "docs-models", k: "02", t: "各金库工厂税费分配" },
  { id: "docs-legs", k: "03", t: "每条分配腿的机制" },
  { id: "docs-board", k: "04", t: "榜单与羊王回购" },
  { id: "docs-launch", k: "05", t: "发射流程（工厂侧）" },
  { id: "docs-addr", k: "06", t: "当前网络合约地址" },
];

function FlowStep({ n, title, children, last }) {
  return (
    <div className="docs-step">
      <div className="docs-step-n mono">{n}</div>
      <div className="docs-step-b">
        <b>{title}</b>
        <p>{children}</p>
      </div>
      {last ? null : <span className="docs-step-arrow" aria-hidden="true">→</span>}
    </div>
  );
}

function Leg({ tone, k, title, share, children }) {
  return (
    <div className={`mech card ${tone} docs-leg`}>
      <div className="mech-top">
        <span className="mech-k mono">{k}</span>
        <h3>{title}</h3>
      </div>
      <div className="mech-big">
        <b>{share}</b>
        <i>实收税额占比</i>
      </div>
      <p>{children}</p>
    </div>
  );
}

function allocRows(f) {
  const kind = f.kind === "dividend" ? "dividend" : "goat";
  const [a, b, c] = f.bps || (kind === "dividend" ? [5000, 2000, 2000] : [4000, 2000, 3000]);
  const legacy = !!f.legacy;
  const rows = [];
  if (legacy) rows.push({ k: "平台维护费", v: "按旧佣金公式抽取", muted: true });
  else rows.push({ k: "平台维护费", v: "10%（写死）", gold: true });
  if (kind === "dividend") {
    if (f.flexibleSplit && !legacy) {
      rows.push({ k: "销毁分红 BNB", v: "0–70%（发射时自选，默认 50%）" });
      rows.push({ k: "自动做市（来回买卖）", v: "70% − 分红（默认 20%）" });
      rows.push({ k: "回购羊王", v: "20%（写死）", gold: true });
    } else {
      rows.push({ k: "销毁分红 BNB", v: `${a / 100}%` });
      rows.push({ k: legacy ? "自动做市（旧版：加池锁 LP）" : "自动做市（来回买卖）", v: `${b / 100}%` });
      rows.push({ k: "回购羊王", v: `${c / 100}%` });
    }
  } else if (f.flexibleSplit && !legacy) {
    rows.push({ k: "本币销毁", v: "0–70%（发射时自选，默认 40%）" });
    rows.push({ k: "平台回购款（BNB 直转项目平台控制地址）", v: "20%（写死）", gold: true });
    rows.push({ k: "托底", v: "70% − 本币销毁（默认 30%）" });
  } else {
    rows.push({ k: "本币销毁", v: `${a / 100}%` });
    rows.push({ k: "羊王回购", v: `${b / 100}%` });
    rows.push({ k: "托底", v: `${c / 100}%` });
  }
  rows.push({ k: "合计（实收税额）", v: "100%", sum: true });
  return rows;
}

function FactoryAlloc({ f, toast }) {
  const kindLabel = f.kind === "dividend" ? "销毁分红模型" : "托底与销毁机制模型";
  const [a, b, c] = f.bps || [];
  return (
    <div className={`card docs-fac ${f.legacy ? "is-legacy" : ""}`}>
      <div className="docs-fac-head">
        <div>
          <b>{f.name}</b>
          <span className="muted sm">{kindLabel}{f.legacy ? " · 早期工厂（只读，不再用于发射）" : " · 现役金库工厂"}</span>
        </div>
        <div className="docs-fac-badges">
          <span className={`badge ${f.legacy ? "" : "gold"}`}>{f.flexibleSplit && !f.legacy ? "10% / 20% 固定 · 70% 可调" : `${a / 100} / ${b / 100} / ${c / 100}`}</span>
        </div>
      </div>
      {f.tagline ? <p className="muted sm docs-fac-tag">{f.tagline}</p> : null}
      <table className="docs-tbl docs-tbl-single">
        <thead>
          <tr>
            <th>分配项</th>
            <th>比例</th>
          </tr>
        </thead>
        <tbody>
          {allocRows(f).map((r) => (
            <tr key={r.k} className={r.sum ? "docs-tbl-sum" : ""}>
              <td>{r.k}</td>
              <td className={`mono ${r.gold ? "gold-text" : ""} ${r.muted ? "muted" : ""}`}>{r.v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="docs-fac-foot">
        <code className="mono sm muted" title={f.address}>{f.address}</code>
        <CopyBtn text={f.address} label="复制工厂地址" toast={toast} />
      </div>
      {f.legacy ? (
        <p className="muted sm docs-fac-note">历史版本工厂：已暂停新发射，仅保留链上历史金库。</p>
      ) : f.flexibleSplit && f.kind === "dividend" ? (
        <p className="muted sm docs-fac-note">发射时由开发者在 <code className="mono">vaultData</code> 里传 <code className="mono">dividendBps + lpBps = 7000</code>（默认 50/20）；平台 10% 与回购羊王 20% 写死在工厂与金库合约，任何人都改不了。</p>
      ) : f.flexibleSplit ? (
        <p className="muted sm docs-fac-note">发射时由开发者在 <code className="mono">vaultData</code> 里传 <code className="mono">ownBurnBps + supportBps = 7000</code>（默认 40/30）；平台 10% 与回购羊王 20% 写死在工厂与金库合约，任何人都改不了。</p>
      ) : f.kind === "dividend" ? (
        <p className="muted sm docs-fac-note">平台维护费从销毁分红 BNB 里出（60%→55%），其它腿不变；实收税额合计 100%。</p>
      ) : (
        <p className="muted sm docs-fac-note">平台维护费从本币销毁里出（50%→45%），其它腿不变；实收税额合计 100%。</p>
      )}
    </div>
  );
}

export default function DocsPage() {
  const { cfg, toast } = useApp();
  const factories = Array.isArray(cfg.factories) ? cfg.factories : [];
  const active = factories.filter((f) => !f.legacy);
  const sym = cfg.symbol;

  return (
    <div className="page">
      <Header page="docs" />
      <main>
        <section className="launch-hero">
          <div className="hero-bg" aria-hidden="true" />
          <div className="lh-in">
            <div className="eyebrow gold">DOCS · 合约文档</div>
            <h1>
              金库工厂<span className="grad-gold">合约机制</span>
            </h1>
            <p className="hero-sub">
              代币从 <b>Flap 平台</b> 发射（<code className="mono">VaultPortal.newTokenV6WithVault</code>），税费接收地址由你选的{" "}
              <b>羊王金库工厂</b> 在回调里为它 <b>CREATE2 派生</b>。一个发射台挂多个金库工厂、每种模型一个：{" "}
              <b>托底与销毁机制</b>（平台 10% 固定 · 回购羊王 20% 固定 · 剩余 70% 由开发者发射时在本币销毁 / 托底间自选，默认 40/30）与 <b>销毁分红</b>
              （平台 10% 固定 · 回购羊王 20% 固定 · 剩余 70% 由开发者发射时在销毁分红 BNB / 自动做市间自选，默认 50/20），发射时选哪个工厂、填多少比例就按哪个来。
            </p>
            <div className="docs-toc">
              {TOC.map((x) => (
                <a key={x.id} href={`#${x.id}`} className="docs-toc-item">
                  <span className="mono">{x.k}</span>
                  {x.t}
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* 01 发射与资金流 */}
        <section className="section" id="docs-flow">
          <SecHead eyebrow="ARCHITECTURE" title="发射与资金流" sub="一笔发射交易同时完成发币与建金库；之后每笔买卖税的绝大部分实时进入这枚代币自己的金库。" />
          <div className="card docs-flow">
            <FlowStep n="1" title="Flap VaultPortal 发币">
              调用 <code className="mono">newTokenV6WithVault</code>，传入选定的金库工厂地址作为 <code className="mono">vaultFactory</code>；
              代币是 Flap 税币模板（tokenVersion 6），总供应 10 亿枚固定，税时长 100 年、防科学家 3 天。
            </FlowStep>
            <FlowStep n="2" title="金库工厂回调派生金库">
              Flap 部署完税币后回调所选工厂，工厂用 CREATE2 为该代币派生一枚专属金库（前端磨盐让代币地址以 7777 结尾），
              并写入自己的花名册 <code className="mono">deploymentAt(i)</code>。金库就是这枚代币的税费接收地址。
            </FlowStep>
            <FlowStep n="3" title="交易收税 → 全部进金库">
              每笔买入 / 卖出按发射时设定的税率（1%–10%，买卖同率）收税。Flap 税引擎先抽 5% 渠道费，其余全部打给金库；<b>Flap 侧销毁 0%、LP 0%，税不进 Flap 池子</b>。
            </FlowStep>
            <FlowStep n="4" title="金库按模型分罐" last>
              金库收到实收税额后按当前模型分进 4 个罐子（平台维护费 + 3 条模型腿），由机器人（Keeper）在链下按条件调用金库的公开函数执行。
              参数写死在链上合约里，没有后台改数。
            </FlowStep>
          </div>
        </section>

        {/* 02 各金库工厂税费分配 */}
        <section className="section" id="docs-models">
          <SecHead eyebrow="VAULT FACTORIES" title="各金库工厂税费分配" sub="一个金库工厂 = 一种金库模型 + 一套税费分配比例；发射时选哪个工厂，这枚代币的金库就按那张表分配。" />
          <div className="docs-facs">
            {active.map((f) => (
              <FactoryAlloc key={f.id} f={f} toast={toast} />
            ))}
          </div>
          <p className="muted sm docs-note">
            表内比例是<b>金库实收税额</b>（Flap 税引擎先抽 5% 渠道费之后的 95%）。两种现役工厂统一：平台维护费 <b>10% 写死</b>，均<b>从金库分配里出、不额外加税</b>；剩余 <b>70%</b> 由开发者发射时自选——托底与销毁机制在本币销毁 / 托底间分（默认 40/30），销毁分红模型在销毁分红 BNB / 自动做市间分（默认 50/20），比例经 <code className="mono">vaultData</code> 写入并在链上校验。其中 20% 这一腿两种模型不同：<b>托底与销毁（GoatVault）</b>的 20% 是<b>平台回购款</b>，以 BNB 直接转给项目平台控制的地址 <code className="mono">0x8D8a…F506</code>，该地址由项目方控制且可升级，金库本身不保证这笔资金用于回购；<b>销毁分红模型</b>的 20% 是金库内的羊王回购池，由机器人买入当前市值第一并销毁。
          </p>
        </section>

        {/* 03 每条分配腿 */}
        <section className="section" id="docs-legs">
          <SecHead eyebrow="ALLOCATION LEGS" title="每条分配腿的机制" sub="实收税额 = Flap 抽走 5% 渠道费之后、真正打进金库的那部分税。" />
          <div className="docs-legs">
            <Leg tone="t-lead" k="PLATFORM" title="平台维护费" share="10%（写死）">
              服务器维护、网站维护、合约审计与 Keeper 基础设施费用，从金库实收税额里固定划出 10%：两种模型统一（写死在合约里，发射时不会因此多加税）。
            </Leg>
            <Leg tone="t-burn" k="BURN" title="本币销毁（托底与销毁机制）" share="0–70%（默认 40%）">
              机器人用本币销毁罐里的 {sym} 在市场上买回本币，直接转入黑洞地址，流通量真实减少。每轮注入 0.00009–0.0003 BNB，最短间隔 1 秒（每秒一笔），单笔仍受上限约束。
            </Leg>
            <Leg tone="t-rew" k="DIVIDEND" title="销毁分红 BNB（销毁分红模型）" share="0–70%（默认 50%）">
              用户把本币销毁换成累计销毁份额（<code className="mono">burnForDividend</code>，需先授权代币），金库把这部分份额的 {sym} 按比例分给出销毁者；比例由开发者发射时自选（与自动做市合计 70%，平台 10% 与回购羊王 20% 固定）。
              <b>单个地址待领分红折合满 4 USDT 自动发放到钱包</b>（由 keeper 或任何人调用 <code className="mono">autoPay</code> 触发，每轮最多处理 60 个地址）；未满 4 USDT 也可以随时自己点「领取」（<code className="mono">claimDividend</code>）提前提走。升级前的旧金库没有自动发放，仅支持手动领取。
            </Leg>
            <Leg tone="t-sup" k="MARKET MAKE" title="自动做市（销毁分红模型）" share="70% − 分红（默认 20%）">
              <b>不是加池子拿 LP</b>，而是机器人来回买卖：用做市罐里的 {sym} 先买入本币，再把买到的本币全部卖回 {sym}，所得回罐滚动。
              单笔原子执行，卖腿失败整笔回滚，不锁 LP、不加池子。
            </Leg>
            <Leg tone="t-lead" k="FEE" title="平台回购款（托底与销毁 / GoatVault）" share="20%（写死）">
              20% 税收以 <b>BNB</b> 形式<b>直接转给项目平台控制的地址</b> <code className="mono">0x8D8a0B836C3EC6c4F1BCe1a555DCB4768Bf1F506</code>，属于平台收取的回购费用。该地址由项目方控制且可升级，<b>金库本身不保证这笔资金用于回购</b>；资金到账后的具体用途由项目方安排，不在金库合约内强制执行。
            </Leg>
            <Leg tone="t-lead" k="LEADER" title="羊王回购 / 榜首回购（销毁分红模型）" share="20%">
              仅销毁分红模型：机器人从榜单读取当前市值第一的代币（当前羊王）；榜首池累计达到 <code className="mono">burnMin</code>（当前 0.006 BNB）后，把池子里的 BNB <b>整池一次性买入并销毁</b>，跳过 <code className="mono">maxTrade</code> 与深度限制；如果当前羊王就是这枚代币自己，同样直接整池买自己。池子不足 0.006 BNB 时不会触发。
            </Leg>
            <Leg tone="t-rew" k="KEEPER" title="Keeper Gas 补贴" share="130%–150% · 硬顶 0.003 BNB">
              本币销毁、榜首买入、托底买入会在 swap 前先按 gas 预估计提并预付补贴；补贴率按 <b>130%–150%</b>、gas 价上限 <b>0.1 gwei</b>、单次硬顶 <b>0.003 BNB</b>、日上限 <b>5 BNB</b>。补贴只从本轮出金的池子扣，池子不够按余额封顶；直接发放失败会记入 <code className="mono">subsidyOwed</code>，执行者随时调用 <code className="mono">claimSubsidy()</code> 领取。当前有效参数以 <code className="mono">subsidyInfo()</code> 为准。
            </Leg>
            <Leg tone="t-sup" k="SUPPORT" title="托底（托底与销毁机制）" share="70% − 本币销毁（默认 30%）">
              比例由开发者发射时自选（与本币销毁合计 70%，平台 10% 与平台回购款 20% 固定）。合约跟踪参考高点（只上移不跟跌）：市值只要跌破参考高点（相当于有人卖出），托底池就用储备买入回购，并可在连续区块继续买入直到回到参考高点（单笔上限 5 BNB，新开一轮间隔 5 分钟）；买入后记录持仓均价，回到参考高点且市值达到持仓均价 +15% 后开始止盈，只要价格维持在止盈线上方就连续卖出（每笔上限 5 BNB），直到托底池的币全部卖出；跌破止盈线则暂停，等回升再继续。托底池超过 50 BNB 的部分溢出转入销毁池。
            </Leg>
          </div>
        </section>

        {/* 04 榜单与羊王回购 */}
        <section className="section" id="docs-board">
          <SecHead eyebrow="LEADERBOARD" title="榜单与羊王回购" sub="全部工厂、全部模型共用一张榜单，按市值全局排序出唯一的「当前羊王」；榜单用于排名展示，销毁分红模型的榜首回购会按榜单买入，GoatVault 的 20% 平台回购款不读榜单、也不在链上执行回购。" />
          <div className="docs-two">
            <div className="card docs-box">
              <h3>榜单怎么排序</h3>
              <p>
                榜单合约（GoatLeaderBuyback 内置榜单）收录所有金库工厂的金库；每个金库的市值由预言机（Oracle）喂价，榜单按
                <b> 市值 = 价格 × 供应量 </b> 全局降序排，第 1 名就是市值第一的羊王，榜单只认数字、不认运营后台。市值统一以 <b>USDT</b> 结算（Flap Portal 的 BNB 报价 × PancakeSwap WBNB/USDT 实时汇率）。
              </p>
            </div>
            <div className="card docs-box">
              <h3>金库怎么找到羊王，会不会卡住</h3>
              <p>
                金库不写死具体代币，而是调用榜单读取当前榜首再按结果下单；如果某一轮榜单读数不可用或不在可执行窗口，金库对应函数直接返回、跳过这一轮，
                机器人下一轮照常重试，<b>不会把钱卡在合约里</b>。
              </p>
            </div>
            <div className="card docs-box">
              <h3>新增金库工厂</h3>
              <p>
                新模型 = 新金库工厂，只要在榜单里登记该工厂（<code className="mono">addFactory</code>），它发射出来的金库就会自动进入全局榜单，共用同一枚羊王。
              </p>
            </div>
          </div>
        </section>

        {/* 05 发射流程 */}
        <section className="section" id="docs-launch">
          <SecHead eyebrow="LAUNCH FLOW" title="发射流程（工厂侧）" sub="前端只做本地磨盐与模拟，真正的发币 + 建金库由 Flap VaultPortal 在一笔交易里完成。" />
          <div className="card docs-flow">
            <FlowStep n="1" title="本地磨 CREATE2 盐">
              前端在本地循环尝试 salt，直到预测出的代币地址以 <b className="gold-text">7777</b> 结尾，全部在浏览器里算，不消耗 gas。
            </FlowStep>
            <FlowStep n="2" title="eth_call 模拟">
              用当前参数（名称、符号、税率、首买金额、金库工厂，灵活分账模型再加自选比例的 <code className="mono">vaultData</code>）对 <code className="mono">newTokenV6WithVault</code> 做一次只读模拟，失败就不弹钱包签名。
            </FlowStep>
            <FlowStep n="3" title="钱包签名，一笔交易">
              带上首买金额调用 VaultPortal。模拟不签名，真正上链只有这一笔交易；Gas 估算失败时按 6M 兜底。
            </FlowStep>
            <FlowStep n="4" title="解析事件 + 金库 CALLBACK" last>
              交易确认后解析 <code className="mono">FlapTaxVaultTokenCreated</code> 事件拿到代币地址与金库地址；金库由所选工厂在 Flap 回调里
              CREATE2 派生并自动登记到工厂花名册，同时进入榜单。
            </FlowStep>
          </div>
        </section>

        {/* 06 当前网络合约地址 */}
        <section className="section" id="docs-addr">
          <SecHead eyebrow="CONTRACTS" title="当前网络合约地址" sub={`${cfg.name} · chainId ${cfg.chainId} · 地址实时取自当前前端配置`} />
          <div className="card docs-addr">
            <div className="docs-addr-row"><span>网络</span><b>{cfg.name}（chainId {cfg.chainId}）</b></div>
            <div className="docs-addr-row">
              <span>Flap VaultPortal（发币入口）</span>
              <code className="mono">{cfg.vaultPortal || "—"}</code>
              {cfg.vaultPortal ? <CopyBtn text={cfg.vaultPortal} label="复制" toast={toast} /> : null}
            </div>
            <div className="docs-addr-row">
              <span>Flap Trade（Portal / CREATE2 部署方）</span>
              <code className="mono">{cfg.trade || "—"}</code>
              {cfg.trade ? <CopyBtn text={cfg.trade} label="复制" toast={toast} /> : null}
            </div>
            <div className="docs-addr-row">
              <span>Flap 税币实现（tokenVersion 6）</span>
              <code className="mono">{cfg.taxImpl || "—"}</code>
              {cfg.taxImpl ? <CopyBtn text={cfg.taxImpl} label="复制" toast={toast} /> : null}
            </div>
            <div className="docs-addr-row">
              <span>GoatLeaderBuyback（内置榜单 + 平台回购款）</span>
              <code className="mono">{cfg.board || "—"}</code>
              {cfg.board ? <CopyBtn text={cfg.board} label="复制" toast={toast} /> : null}
            </div>
            {active.map((f) => (
              <div className="docs-addr-row" key={f.id}>
                <span>金库工厂 · {f.name}</span>
                <code className="mono">{f.address}</code>
                <CopyBtn text={f.address} label="复制" toast={toast} />
              </div>
            ))}
            </div>
          <div className="docs-cta">
            <a className="btn btn-gold" href="#launch">去发射代币 →</a>
            <a className="btn btn-ghost" href="#launched">看看已发射代币</a>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

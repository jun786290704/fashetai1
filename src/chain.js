// 链上读取层：多金库工厂（每种模型一个工厂）→ 每个金库的三池 / 统计 / 区间 / 就绪状态 → 榜单市值
import { JsonRpcProvider, Contract, Interface } from "ethers";
import VAULT_ABI from "./abi/GoatVault.json";
import FACTORY_ABI from "./abi/GoatVaultFactory.json";
import DIVIDEND_VAULT_ABI from "./abi/GoatDividendVault.json";
import DIVIDEND_FACTORY_ABI from "./abi/GoatDividendVaultFactory.json";
import BOARD_ABI from "./abi/GoatLeaderBuyback.json";
import { isAddr, sameAddr } from "./format.js";

export { VAULT_ABI, FACTORY_ABI, DIVIDEND_VAULT_ABI, DIVIDEND_FACTORY_ABI, BOARD_ABI };

export const PORTAL_ABI = [
  "function newTokenV6WithVault((string name,string symbol,string meta,uint8 dexThresh,bytes32 salt,uint8 migratorType,address quoteToken,uint256 quoteAmt,bytes permitData,bytes32 extensionID,bytes extensionData,uint8 dexId,uint8 lpFeeProfile,uint16 buyTaxRate,uint16 sellTaxRate,uint64 taxDuration,uint64 antiFarmerDuration,uint16 mktBps,uint16 deflationBps,uint16 dividendBps,uint16 lpBps,uint256 minimumShareBalance,address dividendToken,address commissionReceiver,uint8 tokenVersion,address vaultFactory,bytes vaultData)) payable returns (address)",
  "event FlapTaxVaultTokenCreated(address indexed token,address indexed vault,address indexed vaultFactory)",
];

export const TRADE_ABI = [
  "function quoteExactInput((address inputToken,address outputToken,uint256 inputAmount) p) view returns (uint256)",
  "function swapExactInput((address inputToken,address outputToken,uint256 inputAmount,uint256 minOutputAmount,bytes permitData) p) payable returns (uint256)",
];

export const ERC20_ABI = [
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner,address spender) view returns (uint256)",
  "function approve(address spender,uint256 amount) returns (bool)",
];

// Flap 税币的税率读取（非税币 / 旧版可能没有这两个方法，调用方要 try/catch）
export const TAX_ABI = [
  "function buyTaxRate() view returns (uint16)",
  "function sellTaxRate() view returns (uint16)",
];

export const tradeIface = new Interface(TRADE_ABI);
export const erc20Iface = new Interface(ERC20_ABI);

export const vaultIface = new Interface(VAULT_ABI);
export const dividendVaultIface = new Interface(DIVIDEND_VAULT_ABI);
export const factoryIface = new Interface(FACTORY_ABI);
export const boardIface = new Interface(BOARD_ABI);
export const portalIface = new Interface(PORTAL_ABI);

let _provider = null;
let _providerKey = "";
export function makeProvider(cfg) {
  const key = `${cfg.chainId}|${cfg.rpc}`;
  if (_provider && _providerKey === key) return _provider;
  _provider = new JsonRpcProvider(cfg.rpc, cfg.chainId, { staticNetwork: true, batchMaxCount: 20 });
  _providerKey = key;
  return _provider;
}

const ZERO = "0x0000000000000000000000000000000000000000";
const pick = (r, name, idx) => (r && r[name] !== undefined ? r[name] : r?.[idx]);

async function safe(p, fallback = null) {
  try {
    return await p;
  } catch (_) {
    return fallback;
  }
}

/** 榜单（没有配置 / 调用失败返回 null） */
export async function loadBoard(provider, cfg) {
  if (!isAddr(cfg.board)) return null;
  try {
    const b = new Contract(cfg.board, BOARD_ABI, provider);
    const [
      best, bestCap, confirmed, confirmedCap, pendingLeader, pendingStreak,
      rounds, lastFinalizeAt, interval, bnbUsd, topLength, block,
      pendingSince, topListR, factoryCountR, balance,
      maxScanR, minBuyR, gasReserveR, maxSubsidyR, confirmDelayR, confirmRoundsR,
    ] = await Promise.all([
      safe(b.best(), ZERO),
      safe(b.bestCap(), 0n),
      safe(b.confirmed(), ZERO),
      safe(b.confirmedCap(), 0n),
      safe(b.pendingLeader(), ZERO),
      safe(b.pendingStreak(), 0n),
      safe(b.rounds(), 0n),
      safe(b.lastFinalizeAt(), 0n),
      safe(b.ROUND_INTERVAL(), 3600n),
      safe(b.bnbUsdWad(), 0n),
      safe(b.topLength(), 0n),
      safe(provider.getBlock("latest"), null),
      safe(b.pendingSince(), 0n),
      safe(b.topList(), []),
      safe(b.factoriesLength(), 0n),
      safe(provider.getBalance(cfg.board), 0n),
      safe(b.MAX_SCAN_PER_CALL(), 10n),
      safe(b.MIN_BUY(), 6_000_000_000_000_000n),
      safe(b.GAS_RESERVE(), 200_000_000_000_000_000n),
      safe(b.MAX_GAS_SUBSIDY(), 20_000_000_000_000_000n),
      safe(b.LEADER_CONFIRM_DELAY(), 600n),
      safe(b.LEADER_CONFIRM_ROUNDS(), 2n),
    ]);
    const hasConfirmed = !!confirmed && confirmed !== ZERO;
    const last = BigInt(lastFinalizeAt ?? 0n);
    const intv = BigInt(interval ?? 3600n);
    const now = BigInt(block?.timestamp ?? Math.floor(Date.now() / 1000));
    const nextDue = last > 0n ? last + intv : 0n;
    const top = BigInt(topLength ?? 0n);

    // 已登记工厂的分页扫描进度（keeper 需先把每个工厂本轮扫描完成才能结算）。
    const factoryCount = Number(factoryCountR ?? 0);
    const factories = [];
    for (let i = 0; i < factoryCount; i++) {
      const addr = await safe(b.factoryAt(i), ZERO);
      if (!addr || addr === ZERO) continue;
      const st = await safe(b.factoryState(addr), null);
      factories.push({
        address: addr,
        passSize: st ? BigInt(pick(st, "passSize", 0)) : 0n,
        cursor: st ? BigInt(pick(st, "cursor", 1)) : 0n,
        passActive: st ? Boolean(pick(st, "passActive", 2)) : false,
        passCount: st ? Number(pick(st, "passCount", 3)) : 0,
        committedLen: st ? Number(pick(st, "committedLen", 4)) : 0,
      });
    }

    const topList = Array.isArray(topListR)
      ? topListR.map((it) => ({
          coin: String(pick(it, "coin", 0) || ZERO),
          cap: BigInt(pick(it, "marketCap", 1) ?? 0n),
        }))
      : [];

    return {
      coin: hasConfirmed ? confirmed : best,
      cap: BigInt((hasConfirmed ? confirmedCap : bestCap) ?? 0n),
      due: last === 0n || now >= nextDue,
      rounds: Number(rounds),
      complete: top > 0n,
      roundStart: Number(last),
      interval: Number(intv),
      nextDue: Number(nextDue),
      lastUpdate: Number(last),
      usdtPerBnb: BigInt(bnbUsd ?? 0n),
      best,
      bestCap: BigInt(bestCap ?? 0n),
      confirmed,
      confirmedCap: BigInt(confirmedCap ?? 0n),
      pendingLeader,
      pendingStreak: Number(pendingStreak),
      pendingSince: Number(pendingSince ?? 0),
      topList,
      factories,
      balance: BigInt(balance ?? 0n),
      limits: {
        maxScan: Number(maxScanR ?? 10),
        minBuy: BigInt(minBuyR ?? 6_000_000_000_000_000n),
        gasReserve: BigInt(gasReserveR ?? 200_000_000_000_000_000n),
        maxGasSubsidy: BigInt(maxSubsidyR ?? 20_000_000_000_000_000n),
        confirmDelay: Number(confirmDelayR ?? 600),
        confirmRounds: Number(confirmRoundsR ?? 2),
      },
    };
  } catch (_) {
    return null;
  }
}

async function readToken(provider, coin) {
  const t = new Contract(coin, ERC20_ABI, provider);
  const [name, symbol, supply] = await Promise.all([
    safe(t.name(), ""),
    safe(t.symbol(), ""),
    safe(t.totalSupply(), 0n),
  ]);
  return { name: typeof name === "string" ? name : "", symbol: typeof symbol === "string" ? symbol : "", supply: BigInt(supply ?? 0n) };
}

/** 统一市值来源：榜单 marketCapOf 优先，其次金库给的值 */
async function readMarket(provider, cfg, d, token, fallbackCap) {
  const boardCap = await safe(
    isAddr(cfg.board) ? new Contract(cfg.board, BOARD_ABI, provider).marketCapOf(d.coin) : Promise.resolve(null)
  );
  const capFromBoard = boardCap ? BigInt(pick(boardCap, "marketCap", 0)) : 0n;
  const priced = boardCap ? !!pick(boardCap, "priced", 3) : false;
  const priceWad = boardCap ? BigInt(pick(boardCap, "priceWad", 1)) : 0n;
  const supply = boardCap && pick(boardCap, "supply", 2) ? BigInt(pick(boardCap, "supply", 2)) : token.supply;
  return { marketCap: capFromBoard || fallbackCap || 0n, priced, priceWad, supply };
}

// ---------------------------------------------------------------- 三池模型 GoatVault
// 补贴参数下限与单次硬顶（与合约 SUB_CAP / MIN_REWARD_BPS / MIN_REWARD_GAS_PRICE 对齐）
const SUB_CAP_FALLBACK = 3_000_000_000_000_000n; // 0.003 BNB
const MIN_REWARD_BPS = 13_000; // 130%
const MAX_REWARD_BPS = 15_000; // 150%
const REWARD_GAS_PRICE_CAP = 100_000_000n; // 0.1 gwei

function clampRewardBps(bps) {
  if (!bps) return 0;
  return Math.max(MIN_REWARD_BPS, Math.min(MAX_REWARD_BPS, bps));
}

function buildSubsidy(subR, reward) {
  if (subR) {
    const rawBps = Number(pick(subR, "rewardBps", 1));
    const rawPrice = BigInt(pick(subR, "rewardGasPrice", 2));
    const rawCap = BigInt(pick(subR, "cap", 0));
    const on = rawBps > 0;
    return {
      cap: rawCap > 0n ? rawCap : SUB_CAP_FALLBACK,
      rewardBps: clampRewardBps(rawBps),
      rewardGasPrice: on ? REWARD_GAS_PRICE_CAP : rawPrice,
      rewardDailyCap: BigInt(pick(subR, "rewardDailyCap", 3)),
      rewardedToday: BigInt(pick(subR, "rewardedToday", 4)),
      live: true,
    };
  }
  if (!reward) return null;
  const rawBps = reward.rewardBps || 0;
  const on = rawBps > 0;
  return {
    cap: SUB_CAP_FALLBACK,
    rewardBps: clampRewardBps(rawBps),
    rewardGasPrice: on ? REWARD_GAS_PRICE_CAP : (reward.rewardGasPrice || 0n),
    rewardDailyCap: reward.rewardDailyCap || 0n,
    rewardedToday: null, // 旧版实现不暴露今日已补，显示 —
    live: false,
  };
}

async function readGoatVault(provider, cfg, d, usdtRate = 0n) {
  const vault = new Contract(d.vault, VAULT_ABI, provider);
  // 2026-12 重构后的 GoatVault 只有 own/support 两池；20% 分账直转 GoatLeaderBuyback，
  // 金库内不再有 leader 池 / leaderTarget / leaderBurn。
  const [bandR, statsR, poolsR, readyR, cfgR, token, subR, avail] = await Promise.all([
    safe(vault.band()),
    safe(vault.stats()),
    safe(vault.pools()),
    safe(vault.readiness()),
    safe(vault.config()),
    readToken(provider, d.coin),
    safe(vault.subsidyInfo()),
    safe(provider.getBalance(d.vault)),
  ]);

  const gconfig = cfgR
    ? {
        ownBurnBps: Number(pick(cfgR, "ownBurnBps", 0)),
        leaderBps: Number(pick(cfgR, "leaderBps", 1)),
        supportBps: Number(pick(cfgR, "supportBps", 2)),
        rewardBps: Number(pick(cfgR, "rewardBps", 6)),
        rewardGasPrice: BigInt(pick(cfgR, "rewardGasPrice", 13) ?? 0n),
        rewardDailyCap: BigInt(pick(cfgR, "rewardDailyCap", 14) ?? 0n),
        maxTrade: BigInt(pick(cfgR, "maxTrade", 7) ?? 0n),
        supportMaxTrade: BigInt(pick(cfgR, "supportMaxTrade", 9) ?? 0n),
        burnMin: BigInt(pick(cfgR, "burnMin", 12) ?? 0n),
      }
    : null;
  const subsidy = buildSubsidy(subR, gconfig);

  // 金库合约的 band() 以 BNB 计价（托底哨兵逻辑本身用 BNB 不变）；前端统一按榜单汇率折算为 USDT 展示
  const toUsd = (v) => (usdtRate > 0n ? (v * usdtRate) / 10n ** 18n : v);
  const band = bandR
    ? {
        marketCap: toUsd(BigInt(pick(bandR, "marketCap", 0))),
        floor: toUsd(BigInt(pick(bandR, "floor", 1))),
        ceiling: toUsd(BigInt(pick(bandR, "ceiling", 2))),
        ref: toUsd(BigInt(pick(bandR, "ref", 3))),
        inventory: BigInt(pick(bandR, "inventory", 4)),
        reserve: BigInt(pick(bandR, "reserve", 5)),
        defending: Boolean(pick(bandR, "defending", 6)),
        selling: Boolean(pick(bandR, "selling", 7)),
      }
    : null;

  // stats(): buys,sells,bought,sold,burnedOwn,rewardsPaid,pendingDead（7 项）
  // buys/sells 为托底成交次数；bought/sold 为托底累计花出/收回的 BNB；
  // burnedOwn 为销毁代币数量；rewardsPaid/pendingDead 为 BNB。
  const stats = statsR
    ? {
        buys: Number(pick(statsR, "buys", 0)),
        sells: Number(pick(statsR, "sells", 1)),
        bought: BigInt(pick(statsR, "bought", 2)),
        sold: BigInt(pick(statsR, "sold", 3)),
        burnedOwn: BigInt(pick(statsR, "burnedOwn", 4)),
        rewardsPaid: BigInt(pick(statsR, "rewardsPaid", 5)),
        pendingDead: BigInt(pick(statsR, "pendingDead", 6)),
        // 兼容旧 UI 汇总字段：羊王模型榜首回购已迁移到 GoatLeaderBuyback。
        burnedLeader: 0n,
      }
    : null;

  // pools(): ownNow,supportNow,inventory,income,bought,sold,unpriced（7 项）
  // 除 inventory 为代币数量外，其余为 BNB；bought/sold 为托底累计 BNB 口径。
  const pools = poolsR
    ? {
        ownNow: BigInt(pick(poolsR, "ownNow", 0)),
        supportNow: BigInt(pick(poolsR, "supportNow", 1)),
        inventory: BigInt(pick(poolsR, "inventory", 2)),
        income: BigInt(pick(poolsR, "income", 3)),
        bought: BigInt(pick(poolsR, "bought", 4)),
        sold: BigInt(pick(poolsR, "sold", 5)),
        unpriced: BigInt(pick(poolsR, "unpriced", 6)),
        // 兼容字段：本金库不再持有榜首池。
        leaderNow: 0n,
      }
    : null;

  // readiness(): canSupport,canBurn,nextSupportAt,nextBurnAt（4 项）
  const ready = readyR
    ? {
        canSupport: !!pick(readyR, "canSupport", 0),
        canBurn: !!pick(readyR, "canBurn", 1),
        nextSupportAt: Number(pick(readyR, "nextSupportAt", 2)),
        nextBurnAt: Number(pick(readyR, "nextBurnAt", 3)),
        // 兼容字段：羊王金库无 leaderBurn 就绪态。
        canLeaderBurn: false,
        nextLeaderBurnAt: 0,
      }
    : null;

  const market = await readMarket(provider, cfg, d, token, band?.marketCap);

  return {
    index: d.index,
    vault: d.vault,
    coin: d.coin,
    creator: d.creator,
    createdAt: Number(d.createdAt || 0),
    factory: d.factory,
    factoryName: d.factoryName,
    model: d.model || "goat",
    config: d.config || null,
    name: token.name,
    symbol: token.symbol,
    supply: market.supply,
    priceWad: market.priceWad,
    priced: market.priced,
    marketCap: market.marketCap,
    band,
    gconfig,
    subsidy,
    avail: avail !== null ? BigInt(avail) : null,
    stats,
    pools,
    ready,
    // 羊王金库已无榜首目标；榜单身份统一由 GoatLeaderBuyback 维护。
    leaderTarget: ZERO,
    isSelfLeader: false,
  };
}

// ---------------------------------------------------------------- 销毁分红模型 GoatDividendVault
async function readDividendVault(provider, cfg, d, _usdtRate = 0n) {
  const vault = new Contract(d.vault, DIVIDEND_VAULT_ABI, provider);
  const [poolsR, statsR, readyR, cfgR, leaderTarget, token, subR, avail, thR, dueR, rateR] = await Promise.all([
    safe(vault.pools()),
    safe(vault.stats()),
    safe(vault.readiness()),
    safe(vault.config()),
    safe(vault.leaderTarget(), ZERO),
    readToken(provider, d.coin),
    safe(vault.subsidyInfo()),
    safe(provider.getBalance(d.vault)),
    safe(vault.autoPayThreshold()), // 满 4 USDT 自动发放阈值（BNB）；旧金库无该函数 → null
    safe(vault.autoPayDue()),
    safe(vault.bnbUsdWad()), // USDT per BNB（1e18）
  ]);

  const autoPay =
    thR !== null && dueR !== null
      ? {
          live: true,
          threshold: BigInt(thR), // 4 USDT 折合的 BNB 数
          usd: 4n * 10n ** 18n,
          rate: rateR !== null ? BigInt(rateR) : 0n,
          eligible: Number(pick(dueR, "eligible", 0)),
          total: BigInt(pick(dueR, "total", 1)),
        }
      : null;

  const dividendPools = poolsR
    ? {
        dividendNow: BigInt(pick(poolsR, "dividendNow", 0)),
        lpNow: BigInt(pick(poolsR, "lpNow", 1)),
        leaderNow: BigInt(pick(poolsR, "leaderNow", 2)),
        dividendReserve: BigInt(pick(poolsR, "dividendReserve", 3)),
        income: BigInt(pick(poolsR, "income", 4)),
        distributed: BigInt(pick(poolsR, "distributed", 5)),
        claimed: BigInt(pick(poolsR, "claimed", 6)),
        unpriced: BigInt(pick(poolsR, "unpriced", 7)),
      }
    : null;

  const dstats = statsR
    ? {
        lpCount: Number(pick(statsR, "lpCount", 0)),
        lpBnbUsed: BigInt(pick(statsR, "lpBnbUsed", 1)),
        lpCoinUsed: BigInt(pick(statsR, "lpCoinUsed", 2)),
        leaderSpent: BigInt(pick(statsR, "leaderSpent", 3)),
        leaderBurned: BigInt(pick(statsR, "leaderBurned", 4)),
        rewardsPaid: BigInt(pick(statsR, "rewardsPaid", 5)),
        pendingDead: BigInt(pick(statsR, "pendingDead", 6)),
        totalShares: BigInt(pick(statsR, "totalShares", 7)),
      }
    : null;

  const dready = readyR
    ? {
        canLeaderBurn: !!pick(readyR, "canLeaderBurn", 0),
        canLp: !!pick(readyR, "canLp", 1),
        nextLpAt: Number(pick(readyR, "nextLpAt", 2)),
        nextLeaderBurnAt: Number(pick(readyR, "nextLeaderBurnAt", 3)),
      }
    : null;

  const dconfig = cfgR
    ? {
        dividendBps: Number(pick(cfgR, "dividendBps", 0)),
        lpBps: Number(pick(cfgR, "lpBps", 1)),
        leaderBps: Number(pick(cfgR, "leaderBps", 2)),
        rewardBps: Number(pick(cfgR, "rewardBps", 4)),
        rewardGasPrice: BigInt(pick(cfgR, "rewardGasPrice", 8) ?? 0n),
        rewardDailyCap: BigInt(pick(cfgR, "rewardDailyCap", 9) ?? 0n),
        maxTrade: BigInt(pick(cfgR, "maxTrade", 5) ?? 0n),
        burnMin: BigInt(pick(cfgR, "burnMin", 6) ?? 0n),
      }
    : null;
  const subsidy = buildSubsidy(subR, dconfig);

  const market = await readMarket(provider, cfg, d, token, 0n);

  // 归一到与三池模型相同的字段名，列表 / 汇总代码不用关心模型差异
  const pools = dividendPools
    ? {
        ownNow: dividendPools.dividendNow,
        leaderNow: dividendPools.leaderNow,
        supportNow: dividendPools.lpNow,
        inventory: 0n,
        income: dividendPools.income,
        bought: 0n,
        sold: 0n,
        unpriced: dividendPools.unpriced,
      }
    : null;
  const stats = dstats
    ? {
        buys: dstats.lpCount,
        sells: 0,
        bought: dstats.lpBnbUsed,
        sold: 0,
        burnedOwn: dstats.totalShares,
        burnedLeader: dstats.leaderBurned,
        rewardsPaid: dstats.rewardsPaid,
        pendingDead: dstats.pendingDead,
      }
    : null;
  const ready = dready
    ? {
        canSupport: dready.canLp,
        canBurn: false,
        canLeaderBurn: dready.canLeaderBurn,
        nextSupportAt: dready.nextLpAt,
        nextBurnAt: 0,
      }
    : null;

  return {
    index: d.index,
    vault: d.vault,
    coin: d.coin,
    creator: d.creator,
    createdAt: Number(d.createdAt || 0),
    factory: d.factory,
    factoryName: d.factoryName,
    model: "dividend",
    config: dconfig,
    name: token.name,
    symbol: token.symbol,
    supply: market.supply,
    priceWad: market.priceWad,
    priced: market.priced,
    marketCap: market.marketCap,
    band: null,
    dividendPools,
    dstats,
    dready,
    dconfig,
    autoPay,
    subsidy,
    avail: avail !== null ? BigInt(avail) : null,
    pools,
    stats,
    ready,
    leaderTarget: String(leaderTarget || ZERO),
    isSelfLeader: sameAddr(leaderTarget, d.coin),
  };
}

function readVault(provider, cfg, d, usdtRate = 0n) {
  return d.model === "dividend" ? readDividendVault(provider, cfg, d, usdtRate) : readGoatVault(provider, cfg, d, usdtRate);
}

/** 一次读全：榜单 + 全部已配置金库工厂的全部金库（单个坏金库不影响整体） */
export async function loadOverview(provider, cfg) {
  const factories = (Array.isArray(cfg.factories) ? cfg.factories : [])
    .filter((f) => f && isAddr(f.address))
    .map((f) => ({ ...f, kind: f.kind || "goat" }));
  if (!factories.length) {
    return { board: null, rows: [], rosterCount: 0, factoryMissing: true, models: [] };
  }

  const board = await loadBoard(provider, cfg);
  const usdtRate = board?.usdtPerBnb || 0n;
  const perFactory = await Promise.all(
    factories.map(async (f) => {
      try {
        const abi = f.kind === "dividend" ? DIVIDEND_FACTORY_ABI : FACTORY_ABI;
        const factory = new Contract(f.address, abi, provider);
        const n = Number(await factory.deploymentsLength());
        const count = Math.min(n, 120);
        const idx = Array.from({ length: count }, (_, i) => i);
        const list = await Promise.all(
          idx.map(async (i) => {
            const d = await factory.deploymentAt(i);
            return {
              index: i,
              vault: pick(d, "vault", 0),
              coin: pick(d, "coin", 1),
              creator: pick(d, "creator", 2),
              createdAt: pick(d, "createdAt", 3),
              factory: f.address,
              factoryName: f.name || f.id,
              model: f.kind,
              config: f,
            };
          })
        );
        return { f, n, list };
      } catch (_) {
        return { f, n: 0, list: [] };
      }
    })
  );

  const deployments = perFactory.flatMap((x) => x.list);
  const rows = await Promise.all(deployments.map((d) => readVault(provider, cfg, d, usdtRate).catch(() => null)));
  const clean = rows.filter(Boolean);
  clean.sort((a, b) => (b.marketCap > a.marketCap ? 1 : b.marketCap < a.marketCap ? -1 : 0));
  const leaderCoin = board && board.coin && board.coin !== ZERO ? board.coin : null;
  for (const r of clean) r.isLeader = !!leaderCoin && sameAddr(r.coin, leaderCoin);
  const top = clean[0]?.marketCap || 0n;
  for (const r of clean) r.gapToTop = top ? `(${r.marketCap})` : "0";
  const rosterCount = perFactory.reduce((s, x) => s + x.n, 0);
  const models = perFactory.map((x) => ({
    id: x.f.id,
    name: x.f.name,
    kind: x.f.kind,
    address: x.f.address,
    tagline: x.f.tagline || "",
    bps: x.f.bps || null,
    flexibleSplit: !!x.f.flexibleSplit,
    count: x.n,
  }));
  return { board, rows: clean, rosterCount, factoryMissing: false, models };
}

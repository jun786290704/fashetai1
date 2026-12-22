// 独立发射页：表单 → 磨 7777 salt → 模拟 → 签名 → 解析 FlapTaxVaultTokenCreated
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BrowserProvider,
  Contract,
  AbiCoder,
  ZeroHash,
  concat,
  getCreate2Address,
  hexlify,
  keccak256,
  parseEther,
  formatEther,
  randomBytes,
  toBeHex,
  isAddress,
} from "ethers";
import { MINE_KEY, ZERO } from "../config.js";
import { useApp } from "../store.jsx";
import { Header, Footer } from "../layout.jsx";
import { SecHead, Avatar, CopyBtn, Crown } from "../ui.jsx";
import { fmtBnb, fmtUsd, fmtInt, shortAddr, errText, sameAddr, isAddr, ago } from "../format.js";
import { portalIface, FACTORY_ABI } from "../chain.js";

const CLONE_PREFIX = "0x3d602d80600a3d3981f3363d3d373d3d3d363d73";
const CLONE_SUFFIX = "0x5af43d82803e903d91602b57fd5bf3";

const TAX_DURATION = 3153600000; // 100 年
const ANTI_FARMER = 259200; // 3 天
const MKT_BPS = 10000; // 全部税进金库：生态/市值 100%，Flap 侧 0 销毁 / 0 LP
const DEFLATION_BPS = 0;
const LP_BPS = 0;
const SUPPLY_READONLY = "1,000,000,000";

// 创建者首买：与 Flap 官方 BNB 曲线（curveType 20）一致，最多可买 800M 枚
const CREATOR_MAX_TOKENS = 800_000_000n;
const CURVE_SUPPLY = 1_000_000_000n;
const CURVE_H = 107_036_752n;
const CURVE_K_X100 = 679_720_565_728n; // 6,797,205,657.28 × 100
const CURVE_R_X100 = 614n; // 6.14 × 100
const BUY_FEE_RATE_PCT = 1; // Flap BSC 协议买入费率 1%（另加代币买卖税）

function creatorFeePct(tax) {
  const t = Number(tax);
  return BUY_FEE_RATE_PCT + (Number.isFinite(t) ? Math.min(10, Math.max(1, t)) : 5);
}

// 输入代币数量（整枚）→ 需要支付的 BNB（wei，向上取整）
function quoteForCreatorTokens(tokens, feePct) {
  if (tokens <= 0n) return 0n;
  const t = tokens > CREATOR_MAX_TOKENS ? CREATOR_MAX_TOKENS : tokens;
  const remaining = (CURVE_SUPPLY + CURVE_H - t) * 10n ** 18n;
  if (remaining <= 0n) return 0n;
  const base = (CURVE_K_X100 * 10n ** 36n - CURVE_R_X100 * 10n ** 18n * remaining) / (100n * remaining);
  if (base <= 0n) return 0n;
  const keep = 100n - BigInt(feePct);
  return (base * 100n + keep - 1n) / keep;
}

// 输入 BNB（wei）→ 能买到的代币数量（整枚，向下取整，封顶 800M）
function creatorTokensForQuote(quoteWei, feePct) {
  if (quoteWei <= 0n) return 0n;
  const keep = 100n - BigInt(feePct);
  const net = (quoteWei * keep) / 100n;
  const denom = net + CURVE_R_X100 * 10n ** 16n;
  if (denom <= 0n) return 0n;
  const consumed = (CURVE_K_X100 * 10n ** 16n) / denom;
  const got = CURVE_SUPPLY + CURVE_H - consumed;
  if (got <= 0n) return 0n;
  return got > CREATOR_MAX_TOKENS ? CREATOR_MAX_TOKENS : got;
}

// 输入框用的 BNB 字符串（截断到 6 位小数，不会超过原值）
function bnbInputValue(wei) {
  if (wei <= 0n) return "0";
  const s = formatEther(wei);
  const [i, f = ""] = s.split(".");
  const cut = f.slice(0, 6).replace(/0+$/, "");
  return cut ? `${i}.${cut}` : i;
}

function parseCreatorBuy(unit, value, tax) {
  const feePct = creatorFeePct(tax);
  const maxQuote = quoteForCreatorTokens(CREATOR_MAX_TOKENS, feePct);
  const raw = String(value || "").trim();
  if (unit === "token") {
    if (!/^\d+$/.test(raw)) return { feePct, maxQuote, tokens: 0n, quoteWei: 0n, valid: false, overMax: false };
    const tokens = BigInt(raw);
    const overMax = tokens > CREATOR_MAX_TOKENS;
    return {
      feePct,
      maxQuote,
      tokens: overMax ? CREATOR_MAX_TOKENS : tokens,
      quoteWei: overMax ? 0n : quoteForCreatorTokens(tokens, feePct),
      valid: true,
      overMax,
    };
  }
  if (!/^\d*\.?\d+$/.test(raw)) return { feePct, maxQuote, tokens: 0n, quoteWei: 0n, valid: false, overMax: false };
  try {
    const quoteWei = parseEther(raw);
    const overMax = quoteWei > maxQuote;
    return {
      feePct,
      maxQuote,
      tokens: overMax ? 0n : creatorTokensForQuote(quoteWei, feePct),
      quoteWei: overMax ? 0n : quoteWei,
      valid: true,
      overMax,
    };
  } catch (_) {
    return { feePct, maxQuote, tokens: 0n, quoteWei: 0n, valid: false, overMax: false };
  }
}

// 两种模型统一：平台维护费 10% 固定 + 回购羊王 20% 固定，剩余 70% 由开发者在发射时自由分配
//   - 销毁分红：70% 在 销毁分红 BNB / 自动做市 之间分配（默认 50/20）
//   - 托底与销毁机制：70% 在 本币销毁 / 托底 之间分配（默认 40/30）
const FLEX_SHARE = 70;
const FLEX_PLATFORM_PCT = 10;
const FLEX_LEADER_SHARE = 20;
function splitBps(model, form) {
  const fallback = model && model.kind === "dividend" ? [5000, 2000, 2000] : [4000, 2000, 3000];
  const [a0, b0, c0] = (model && model.bps) || fallback;
  const flex = !!(model && model.flexibleSplit);
  if (flex && model.kind === "dividend") {
    const raw = Number(form && form.divShare);
    const share = Number.isFinite(raw) ? Math.min(FLEX_SHARE, Math.max(0, Math.round(raw))) : 50;
    return [share * 100, (FLEX_SHARE - share) * 100, FLEX_LEADER_SHARE * 100];
  }
  if (flex && model.kind === "goat") {
    const raw = Number(form && form.goatShare);
    const share = Number.isFinite(raw) ? Math.min(FLEX_SHARE, Math.max(0, Math.round(raw))) : 40;
    return [share * 100, FLEX_LEADER_SHARE * 100, (FLEX_SHARE - share) * 100];
  }
  return [a0, b0, c0];
}

// ---------------------------------------------------------------- 图片 → 512×512 PNG → IPFS 元数据
// Flap 代币的 meta 字段是 IPFS 元数据 JSON 的 CID，JSON 里 image 指向图片 CID。
// 上传走开放的 IPFS HTTP API（无需密钥、支持 CORS）；Flap 官方 GraphQL 上传端点有地区限制，这里不依赖它。
const IPFS_ADD_URL = "https://api.thegraph.com/ipfs/api/v0/add?pin=true";

async function ipfsAdd(blob, filename) {
  const fd = new FormData();
  fd.append("file", blob, filename);
  const res = await fetch(IPFS_ADD_URL, { method: "POST", body: fd });
  if (!res.ok) throw new Error(`IPFS 上传失败（HTTP ${res.status}）`);
  const j = await res.json();
  const cid = j.Hash || j.cid || j.IpfsHash || "";
  if (!cid) throw new Error("IPFS 未返回 CID");
  return String(cid);
}

async function uploadTokenMeta(imageBlob, meta) {
  let imageCid = "";
  if (imageBlob) imageCid = await ipfsAdd(imageBlob, "image.png");
  const json = {
    description: meta.description || "",
    creator: meta.creator || "",
    website: meta.website || "",
    twitter: meta.twitter || "",
    telegram: meta.telegram || "",
    github: meta.github || null,
    youtube: meta.youtube || null,
    debox: meta.debox || "",
    ...(meta.aveCommunity ? { ave_community: meta.aveCommunity } : {}),
    buy: null,
    sell: null,
  };
  if (imageCid) json.image = `ipfs://${imageCid}`;
  const metaBlob = new Blob([JSON.stringify(json)], { type: "application/json" });
  const metaCid = await ipfsAdd(metaBlob, "metadata.json");
  return { metaCid, imageCid };
}

function isHttpUrl(value) {
  try {
    const u = new URL(String(value || "").trim());
    return (u.protocol === "https:" || u.protocol === "http:") && !!u.hostname && (u.hostname === "localhost" || u.hostname.includes(".") || /^(\d{1,3}\.){3}\d{1,3}$/.test(u.hostname));
  } catch (_) {
    return false;
  }
}

function validateSocialLinks(form) {
  const t = (v) => String(v || "").trim();
  const url = (v) => isHttpUrl(v);
  const telegram = t(form.telegram);
  if (telegram) {
    const ok = url(telegram) && ["t.me", "www.t.me"].includes(new URL(telegram).hostname.toLowerCase()) && new URL(telegram).pathname.length > 1;
    if (!ok) return "Telegram 链接格式不对，请填 https://t.me/username";
  }
  const twitter = t(form.twitter);
  if (twitter) {
    const ok = url(twitter) && ["x.com", "www.x.com", "twitter.com", "www.twitter.com"].includes(new URL(twitter).hostname.toLowerCase()) && new URL(twitter).pathname.length > 1;
    if (!ok) return "Twitter / X 链接格式不对，请填 https://x.com/username";
  }
  for (const [key, label] of [["website", "网站"], ["github", "GitHub"], ["youtube", "YouTube"]]) {
    const v = t(form[key]);
    if (v && !url(v)) return `${label} 链接格式不对，请填完整 http(s) 链接`;
  }
  const debox = t(form.debox);
  if (debox) {
    let ok = false;
    try {
      const u = new URL(debox);
      const host = u.hostname.toLowerCase();
      ok = u.protocol === "https:" && (host === "debox.pro" || host.endsWith(".debox.pro")) && u.pathname.length > 1;
    } catch (_) {}
    if (!ok) return "DeBox 链接格式不对，请填 https://m.debox.pro/group?id=groupid";
  }
  const ave = t(form.aveCommunity);
  if (ave) {
    let ok = false;
    try {
      const u = new URL(ave);
      ok = u.protocol === "https:" && u.hostname.toLowerCase() === "c.ave.ai" && u.pathname.length > 1 && !/[\s\\\u0000-\u001f\u007f-\u009f]/.test(ave) && ave.length <= 100;
    } catch (_) {}
    if (!ok) return "Ave 社群链接格式不对，请填 https://c.ave.ai/...（不超过 100 字符）";
  }
  return "";
}

/** 任意图片 → 512×512 居中裁切的 PNG Blob + 96×96 缩略图 dataURL（本机记录展示用） */
async function normalizeImage(file) {
  if (!file) throw new Error("没有选择图片");
  if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type || "")) throw new Error("仅支持 PNG / JPG / WebP / GIF 图片");
  if (file.size > 3 * 1024 * 1024) throw new Error("图片不能超过 3MB");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("图片解析失败，请换一张图片"));
      i.src = url;
    });
    const draw = (size) => {
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("浏览器不支持图片处理");
      const s = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
      const sx = ((img.naturalWidth || img.width) - s) / 2;
      const sy = ((img.naturalHeight || img.height) - s) / 2;
      ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
      return c;
    };
    const full = draw(512);
    const blob = await new Promise((resolve) => full.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("图片处理失败");
    const thumb = draw(96).toDataURL("image/jpeg", 0.82);
    const preview = full.toDataURL("image/png");
    return { blob, preview, thumb };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadMine() {
  try {
    const a = JSON.parse(localStorage.getItem(MINE_KEY) || "[]");
    return Array.isArray(a) ? a : [];
  } catch (_) {
    return [];
  }
}
function saveMine(list) {
  try {
    localStorage.setItem(MINE_KEY, JSON.stringify(list.slice(0, 200)));
  } catch (_) {}
}

/** 磨 salt：CREATE2 地址以 7777 结尾 */
async function grindSalt(trade, initCodeHash, onProgress, signal) {
  const seed = randomBytes(20);
  const MAX = 3_000_000;
  let i = 0;
  while (i < MAX) {
    if (signal && signal.aborted) throw new Error("已取消");
    const end = Math.min(MAX, i + 800);
    for (; i < end; i++) {
      const salt = hexlify(concat([seed, toBeHex(i, 12)]));
      const addr = getCreate2Address(trade, salt, initCodeHash);
      if (addr.toLowerCase().endsWith("7777")) {
        onProgress(i + 1, addr);
        return { salt, predicted: addr };
      }
    }
    onProgress(i, "");
    await new Promise((r) => setTimeout(r, 0));
  }
  throw new Error("300 万次尝试内没有找到 7777 结尾的地址，请重试");
}

function buildPortalTuple({ name, symbol, meta = "", salt, quoteAmt, buyRate, sellRate, factory, vaultData = "0x" }) {
  return [
    name,
    symbol,
    meta || "", // meta = IPFS 元数据 JSON 的 CID（含图片 / 简介 / 社交链接）
    1, // dexThresh
    salt,
    1, // migratorType
    ZERO, // quoteToken = 原生 BNB
    quoteAmt,
    "0x", // permitData
    ZeroHash, // extensionID
    "0x", // extensionData
    0, // dexId
    0, // lpFeeProfile
    buyRate, // buyTaxRate (bps, 100 = 1%)
    sellRate, // sellTaxRate
    TAX_DURATION,
    ANTI_FARMER,
    MKT_BPS,
    DEFLATION_BPS,
    0, // dividendBps
    LP_BPS,
    0, // minimumShareBalance
    ZERO, // dividendToken
    ZERO, // commissionReceiver
    6, // tokenVersion
    factory, // vaultFactory
    vaultData, // 灵活比例：销毁分红 abi.encode(dividendBps, lpBps)；托底与销毁 abi.encode(ownBurnBps, supportBps)；空 = 默认
  ];
}

// ---------------------------------------------------------------- 表单（受控：值提升到页面，供预览卡实时显示）
function LaunchForm({ data, setField, onLaunch, busy, models, modelId, setModelId }) {
  const { cfg, cfgValid, wallet, toast } = useApp();
  const { name, symbol, desc, buy, buyUnit = "token", tax, twitter, telegram, website, github, youtube, debox, aveCommunity, agree, imgBlob, imgPreview } = data;
  const [uploading, setUploading] = useState(false);
  const model = models.find((m) => m.id === modelId) || models[0] || null;
  const divShare = Number.isFinite(Number(data.divShare)) ? Math.min(FLEX_SHARE, Math.max(0, Math.round(Number(data.divShare)))) : 50;
  const goatShare = Number.isFinite(Number(data.goatShare)) ? Math.min(FLEX_SHARE, Math.max(0, Math.round(Number(data.goatShare)))) : 40;
  const [a, b, c] = splitBps(model, data);
  const div = model && model.kind === "dividend";
  const isFlexDividend = !!(div && model.flexibleSplit);
  const isFlexGoat = !!(model && model.kind === "goat" && model.flexibleSplit);

  const sym = symbol.trim().toUpperCase();
  const buyParsed = useMemo(() => parseCreatorBuy(buyUnit, buy, tax), [buyUnit, buy, tax]);
  const quoteAmt = buyParsed.quoteWei;
  const balanceEnough = wallet.address && wallet.chainId === cfg.chainId ? wallet.balance >= quoteAmt : true;
  const nameErr = !name.trim() ? "请填写代币名称" : name.trim().length > 32 ? "名称最多 32 个字符" : "";
  const symErr = !sym ? "请填写代币符号" : !/^[A-Z0-9\u4E00-\u9FFF]{1,10}$/.test(sym) ? "符号可用中文、大写字母/数字，最多 10 位" : "";
  const buyErr = !buyParsed.valid
    ? (buyUnit === "token" ? "首买数量格式不对（请填整数代币数量）" : "首买金额格式不对（不首买填 0）")
    : buyParsed.overMax
      ? (buyUnit === "token"
        ? "最多可购买 800M 枚代币"
        : `超过上限：购买 800M 枚代币最高需 ${fmtBnb(buyParsed.maxQuote, 4)} ${cfg.symbol}`)
      : !balanceEnough
        ? "报价代币余额不足，请减少购买数量或充值后再发射"
        : "";

  const switchBuyUnit = () => {
    if (buyUnit === "token") {
      const p = parseCreatorBuy("token", buy, tax);
      setField("buy", p.tokens > 0n ? bnbInputValue(quoteForCreatorTokens(p.tokens, p.feePct)) : "0");
      setField("buyUnit", "quote");
    } else {
      const p = parseCreatorBuy("quote", buy, tax);
      setField("buy", p.tokens > 0n ? p.tokens.toString() : "0");
      setField("buyUnit", "token");
    }
  };
  const setBuyPercent = (pct) => {
    if (buyUnit === "token") {
      setField("buy", ((CREATOR_MAX_TOKENS * BigInt(pct)) / 100n).toString());
    } else {
      setField("buy", bnbInputValue((buyParsed.maxQuote * BigInt(pct)) / 100n));
    }
  };

  const onPickImage = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const out = await normalizeImage(file);
      setField("imgBlob", out.blob);
      setField("imgPreview", out.preview);
      setField("imgThumb", out.thumb);
    } catch (err) {
      toast("err", errText(err) || "图片处理失败");
    }
  };
  const clearImage = () => {
    setField("imgBlob", null);
    setField("imgPreview", "");
    setField("imgThumb", "");
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy || uploading) return;
    if (!wallet.address) return toast("err", "请先点右上角「连接钱包」");
    if (wallet.chainId !== cfg.chainId) return toast("err", `钱包不在 ${cfg.name}，请先点右上角切换网络`);
    if (!model || !isAddr(model.address)) return toast("err", "当前网络未配置该金库工厂");
    if (nameErr) return toast("err", nameErr);
    if (symErr) return toast("err", symErr);
    if (buyErr) return toast("err", buyErr);
    const socialErr = validateSocialLinks(data);
    if (socialErr) return toast("err", socialErr);
    if (!agree) return toast("err", "请先勾选确认项");
    const links = {
      website: website.trim(),
      twitter: twitter.trim(),
      telegram: telegram.trim(),
      github: github.trim(),
      youtube: youtube.trim(),
      debox: debox.trim(),
      aveCommunity: aveCommunity.trim(),
    };
    const hasLinks = Object.values(links).some(Boolean);
    let meta = "";
    if (imgBlob || hasLinks || desc.trim()) {
      setUploading(true);
      toast("info", imgBlob ? "正在上传图片与元数据到 IPFS…" : "正在上传元数据到 IPFS…");
      try {
        const up = await uploadTokenMeta(imgBlob, {
          description: desc.trim().slice(0, 200),
          creator: wallet.address,
          ...links,
        });
        meta = up.metaCid;
      } catch (err) {
        setUploading(false);
        return toast("err", `${imgBlob ? "图片" : "元数据"}上传失败：${errText(err) || "网络异常"}，请重试或移除${imgBlob ? "图片" : "填写内容"}`);
      }
      setUploading(false);
    }
    const isFlexDividend = !!(model && model.kind === "dividend" && model.flexibleSplit);
    const isFlexGoat = !!(model && model.kind === "goat" && model.flexibleSplit);
    const divBps = divShare * 100;
    const lpBps = (FLEX_SHARE - divShare) * 100;
    const ownBurnBps = goatShare * 100;
    const supportBps = (FLEX_SHARE - goatShare) * 100;
    const vaultData = isFlexDividend
      ? AbiCoder.defaultAbiCoder().encode(["uint256", "uint256"], [divBps, lpBps])
      : isFlexGoat
        ? AbiCoder.defaultAbiCoder().encode(["uint256", "uint256"], [ownBurnBps, supportBps])
        : "0x";
    onLaunch({
      name: name.trim(),
      symbol: sym,
      meta,
      image: imgPreview || "",
      imageThumb: data.imgThumb || "",
      desc: desc.trim().slice(0, 200),
      quoteAmt,
      buyUnit,
      buyTokens: buyParsed.tokens,
      buyRate: tax * 100, // 链上税率 = 所选模型税（1%–10%），平台维护费从金库分配里出，不额外加税
      sellRate: tax * 100,
      twitter: links.twitter,
      telegram: links.telegram,
      website: links.website,
      github: links.github,
      youtube: links.youtube,
      debox: links.debox,
      aveCommunity: links.aveCommunity,
      factory: model.address,
      modelKind: model.kind || "goat",
      modelName: model.name || "",
      modelId: model.id,
      vaultData,
      divShare,
      divBps,
      lpBps,
      goatShare,
      ownBurnBps,
      supportBps,
    });
  };

  return (
    <form className="launch-form card" onSubmit={submit}>
      <div className="lf-head">
        <h3><Crown size={18} /> 发射参数</h3>
        <span className="chip">{cfg.short}</span>
      </div>

      <div className="lf-models">
        <span className="muted sm">选择金库模型（每种模型 = 一个独立金库工厂）</span>
        <div className="model-grid">
          {models.map((m) => {
            const [a, b, c] = m.bps || (m.kind === "dividend" ? [5000, 2000, 2000] : [4000, 2000, 3000]);
            const div = m.kind === "dividend";
            const labels = div ? ["销毁分红", "自动做市", "回购羊王"] : ["本币销毁", "羊王回购", "托底"];
            return (
              <button
                key={m.id}
                type="button"
                className={`model-card ${m.id === modelId ? "sel" : ""}`}
                onClick={() => setModelId(m.id)}
                disabled={busy}
              >
                <div className="mc-top">
                  <b>{m.name}</b>
                  <span className="badge gold">{m.flexibleSplit ? `${FLEX_PLATFORM_PCT}% / 20% 固定 · ${FLEX_SHARE}% 可调` : `${a / 100} / ${b / 100} / ${c / 100}`}</span>
                </div>
                <p className="muted sm">{m.tagline}</p>
                <div className="chips">
                  <span className="badge gold">平台 {FLEX_PLATFORM_PCT}%</span>
                  <span className="badge">{labels[0]} {a / 100}%</span>
                  <span className="badge">{labels[1]} {b / 100}%</span>
                  <span className="badge">{labels[2]} {c / 100}%</span>
                </div>
                <code className="mono sm muted" title={m.address}>{shortAddr(m.address, 8, 6)}</code>
              </button>
            );
          })}
        </div>
      </div>

      <div className="field">
        <span>代币图片 <em className="opt">PNG / JPG / WebP / GIF · 自动裁成 512×512 PNG 上传 IPFS，把元数据 CID 写进代币的 meta</em></span>
        <div className="img-up">
          <label className={`img-drop ${imgPreview ? "has" : ""}`}>
            <input name="image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onPickImage} disabled={busy || uploading} />
            {imgPreview ? <img src={imgPreview} alt="代币图片预览" /> : <span><b>＋</b><em>点击上传图片</em></span>}
          </label>
          <div className="img-up-side">
            {imgPreview ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearImage} disabled={busy || uploading}>移除图片</button>
            ) : null}
            <p className="muted sm">
              {uploading
                ? "正在上传到 IPFS…"
                : imgPreview
                  ? "已裁成 512×512 PNG；发射时上传 IPFS，并把包含图片、简介与社交链接的元数据 CID 写入代币合约。"
                  : "点左侧方框选图（最大 3MB）。不上传图片也可以发射；填写的简介或社交链接仍会写入 IPFS 元数据。"}
            </p>
          </div>
        </div>
      </div>

      <div className="lf-row">
        <label className="field">
          <span>代币名称 <i>*</i></span>
          <input name="name" value={name} maxLength={32} onChange={(e) => setField("name", e.target.value)} placeholder="例如：羊王测试币" />
          {name && nameErr ? <em className="err-note">{nameErr}</em> : null}
        </label>
        <label className="field">
          <span>代币符号 <i>*</i> <em className="opt">支持中文 / 大写字母 / 数字，最多 10 位</em></span>
          <input name="symbol" value={symbol} maxLength={10} onChange={(e) => setField("symbol", e.target.value.toUpperCase().replace(/[^A-Z0-9\u4E00-\u9FFF]/g, ""))} placeholder="GOATT 或 羊王" spellCheck={false} />
          {symErr && sym ? <em className="err-note">{symErr}</em> : null}
        </label>
      </div>

      <label className="field">
        <span>简介 <em className="opt">选填 · 上传图片时写入 IPFS 元数据（最多 200 字）</em></span>
        <textarea name="desc" value={desc} maxLength={200} rows={2} onChange={(e) => setField("desc", e.target.value)} placeholder="一句话介绍这枚代币…" />
      </label>

      <label className="field">
        <span>总供应量 <em className="opt">Flap 税币模板固定，不可修改</em></span>
        <input name="supply" value={SUPPLY_READONLY} readOnly className="readonly mono" />
      </label>

      <div className="field">
        <span>创建者代币购买 <em className="opt">选填 · 最多可购买 800M 枚；超额支付将自动退回</em></span>
        <p className="muted sm" style={{ margin: 0 }}>创建者少量买入有助于减少抢跑，提高代币发行安全性。可输入想买的代币数量，或点击右侧切换为按 {cfg.symbol} 金额购买。</p>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <span className="sm" style={{ color: "#c7d0e2" }}>购买数量（{buyUnit === "token" ? "代币" : cfg.symbol}）</span>
          <span className="mono sm" style={{ color: buyErr && !balanceEnough ? "#fca5a5" : "var(--muted)" }}>
            余额：{wallet.address ? fmtBnb(wallet.balance, 6) : "—"} {cfg.symbol}
          </span>
        </div>
        <div className="lf-buy-box">
          <input
            name="buy"
            value={buy}
            inputMode={buyUnit === "token" ? "numeric" : "decimal"}
            onChange={(e) => setField("buy", buyUnit === "token" ? e.target.value.replace(/[^\d]/g, "") : e.target.value.replace(/[^\d.]/g, ""))}
            placeholder={buyUnit === "token" ? "800000000" : "0（不首买）"}
            className="mono"
          />
          <button type="button" className="lf-buy-toggle" onClick={switchBuyUnit} title="切换首买输入单位">
            ⇄ {buyUnit === "token" ? "代币" : cfg.symbol}
          </button>
        </div>
        <div className="lf-buy-shortcuts">
          {[25, 50, 75, 100].map((pct) => (
            <button key={pct} type="button" className="btn btn-ghost btn-sm" onClick={() => setBuyPercent(pct)}>
              {pct === 100 ? "最大" : `${pct}%`}
            </button>
          ))}
        </div>
        <div className="lf-buy-meta mono">
          <span className="muted">
            {buyUnit === "token"
              ? `预计支付：${buyParsed.valid && !buyParsed.overMax ? fmtBnb(quoteAmt, 4) : "—"} ${cfg.symbol}`
              : `预计获得：${buyParsed.valid && !buyParsed.overMax ? fmtInt(buyParsed.tokens) : "—"} 枚`}
          </span>
          <span className="muted">
            {buyUnit === "token" ? `最高：${fmtInt(CREATOR_MAX_TOKENS)} 枚` : `最高：约 ${fmtBnb(buyParsed.maxQuote, 4)} ${cfg.symbol}`}
          </span>
        </div>
        {buyErr && buy ? <em className="err-note">{buyErr}</em> : null}
      </div>

      <div className="field">
        <span>链上税率（买 / 卖同率）：<b className="mono gold-text">{tax}%</b></span>
        <input name="tax" type="range" min="1" max="10" step="1" value={tax} onChange={(e) => setField("tax", Number(e.target.value))} className="range" />
        <div className="scale mono sm muted"><span>1%</span><span>5%</span><span>10%</span></div>
        <p className="muted sm">平台维护费（服务器与网站维护）<b>从金库分配里出、不额外加税</b>：两种模型平台费都固定 <b>10%</b>、回购羊王固定 <b>20%</b>，剩余 <b>70%</b> 由开发者发射时自选——托底与销毁机制在本币销毁 / 托底之间分（默认 40/30），销毁分红模型在销毁分红 / 自动做市之间分（默认 50/20）。</p>
      </div>

      {isFlexDividend ? (
        <div className="field">
          <span>销毁分红 / 自动做市 分配（开发者自选）：<b className="mono gold-text">销毁分红 {divShare}% · 自动做市 {FLEX_SHARE - divShare}%</b></span>
          <input
            name="divShare"
            type="range"
            min="0"
            max={FLEX_SHARE}
            step="1"
            value={divShare}
            onChange={(e) => setField("divShare", Number(e.target.value))}
            className="range"
          />
          <div className="scale mono sm muted"><span>0% 分红 / {FLEX_SHARE}% 做市</span><span>50 / 20 默认</span><span>{FLEX_SHARE}% 分红 / 0% 做市</span></div>
          <div className="chips" style={{ marginTop: 8 }}>
            <span className="badge gold">平台维护 {FLEX_PLATFORM_PCT}%（固定）</span>
            <span className="badge gold">回购羊王 {FLEX_LEADER_SHARE}%（固定）</span>
            <span className="badge">销毁分红 {divShare}%</span>
            <span className="badge">自动做市 {FLEX_SHARE - divShare}%</span>
          </div>
          <p className="muted sm">比例写入发射交易的 vaultData，由金库工厂在链上校验（两腿之和必须 {FLEX_SHARE}00 bps）；平台 {FLEX_PLATFORM_PCT}% 与回购市值第一的 {FLEX_LEADER_SHARE}% 写死在合约里，任何人都改不了。</p>
        </div>
      ) : null}

      {isFlexGoat ? (
        <div className="field">
          <span>本币销毁 / 托底 分配（开发者自选）：<b className="mono gold-text">本币销毁 {goatShare}% · 托底 {FLEX_SHARE - goatShare}%</b></span>
          <input
            name="goatShare"
            type="range"
            min="0"
            max={FLEX_SHARE}
            step="1"
            value={goatShare}
            onChange={(e) => setField("goatShare", Number(e.target.value))}
            className="range"
          />
          <div className="scale mono sm muted"><span>0% 销毁 / {FLEX_SHARE}% 托底</span><span>40 / 30 默认</span><span>{FLEX_SHARE}% 销毁 / 0% 托底</span></div>
          <div className="chips" style={{ marginTop: 8 }}>
            <span className="badge gold">平台维护 {FLEX_PLATFORM_PCT}%（固定）</span>
            <span className="badge gold">回购羊王 {FLEX_LEADER_SHARE}%（固定）</span>
            <span className="badge">本币销毁 {goatShare}%</span>
            <span className="badge">托底 {FLEX_SHARE - goatShare}%</span>
          </div>
          <p className="muted sm">比例写入发射交易的 vaultData，由金库工厂在链上校验（本币销毁 + 托底必须 = {FLEX_SHARE}00 bps）；平台 {FLEX_PLATFORM_PCT}% 与回购市值第一的 {FLEX_LEADER_SHARE}% 写死在合约里，任何人都改不了。</p>
        </div>
      ) : null}

      <div className="lf-fixed">
        <span className="muted sm">Flap 税分配（固定）· 当前模型：{model ? model.name : "—"}</span>
        <div className="chips">
          <span className="badge gold">全部税进金库 · 生态/市值 {MKT_BPS / 100}%</span>
          <span className="badge">Flap 侧销毁 {DEFLATION_BPS / 100}%</span>
          <span className="badge">Flap 侧 LP {LP_BPS / 100}%</span>
          <span className="badge gold">税费接收方 = 你的金库</span>
        </div>
        {model && model.kind === "dividend" ? (
          <p className="muted sm">每笔交易按 <b className="mono">{tax}%</b> 收税（买 / 卖同率）：Flap 税引擎先抽 5%，其余打给金库；金库把实收税额分 4 份：<b>平台维护 {FLEX_PLATFORM_PCT}%（固定·服务器与网站维护）</b>、<b>销毁分红 {a / 100}%</b>（给烧币用户按累计销毁量分 BNB）、<b>自动做市 {b / 100}%</b>（机器人用做市池来回买卖：先买本币再全部卖回 BNB，所得回池滚动，不加池不锁 LP）、<b>回购羊王 {c / 100}%</b>（固定·买入当前羊王并销毁）。合计 100%。</p>
        ) : (
          <p className="muted sm">每笔交易按 <b className="mono">{tax}%</b> 收税（买 / 卖同率）：Flap 税引擎先抽 5%，其余打给金库；金库把实收税额分 4 份：<b>平台维护 {FLEX_PLATFORM_PCT}%（固定·服务器与网站维护）</b>、<b>本币销毁 {a / 100}%</b>（买回本币打进黑洞）、<b>羊王回购 {b / 100}%</b>（固定·买入当前羊王并销毁）、<b>托底 {c / 100}%</b>（跌破参考高点即买入回购，单笔上限 5 BNB，连续买入到回到高点；涨到持仓均价 +15% 持续卖出直到清空库存）。合计 100%。</p>
        )}
      </div>

      <div className="lf-row">
        <label className="field">
          <span>Twitter / X <em className="opt">选填</em></span>
          <input name="twitter" value={twitter} onChange={(e) => setField("twitter", e.target.value)} placeholder="https://x.com/username" spellCheck={false} />
        </label>
        <label className="field">
          <span>Telegram <em className="opt">选填</em></span>
          <input name="telegram" value={telegram} onChange={(e) => setField("telegram", e.target.value)} placeholder="https://t.me/username" spellCheck={false} />
        </label>
      </div>
      <div className="lf-row">
        <label className="field">
          <span>GitHub <em className="opt">选填</em></span>
          <input name="github" value={github} onChange={(e) => setField("github", e.target.value)} placeholder="https://github.com/username" spellCheck={false} />
        </label>
        <label className="field">
          <span>YouTube <em className="opt">选填</em></span>
          <input name="youtube" value={youtube} onChange={(e) => setField("youtube", e.target.value)} placeholder="https://www.youtube.com/@channel" spellCheck={false} />
        </label>
      </div>
      <div className="lf-row">
        <label className="field">
          <span>DeBox <em className="opt">选填</em></span>
          <input name="debox" value={debox} onChange={(e) => setField("debox", e.target.value)} placeholder="https://m.debox.pro/group?id=groupid" spellCheck={false} />
        </label>
        <label className="field">
          <span>网站 <em className="opt">选填</em></span>
          <input name="website" value={website} onChange={(e) => setField("website", e.target.value)} placeholder="https://example.com" spellCheck={false} />
        </label>
      </div>
      <label className="field">
        <span>Ave 社群 <em className="opt">选填</em></span>
        <input name="aveCommunity" value={aveCommunity} onChange={(e) => setField("aveCommunity", e.target.value)} placeholder="https://c.ave.ai/..." spellCheck={false} />
      </label>

      <label className="agree">
        <input name="agree" type="checkbox" checked={agree} onChange={(e) => setField("agree", e.target.checked)} />
        <span>
          我知道：参数写入链上后由合约执行、不会再有后台能改；首买会在发射的同一笔交易里立刻买入（数量/金额填 0 则不首买）。
        </span>
      </label>

      <button className="btn btn-gold btn-lg btn-block" type="submit" disabled={busy || uploading || !cfgValid.factory}>
        {uploading ? "上传元数据中…" : busy ? "发射进行中…" : !cfgValid.factory ? "当前网络暂不支持发射" : "开始发射 →"}
      </button>
      <p className="muted sm center">发射会连续请求你的钱包签名 1 次（模拟不签名）。预计 gas ≈ 4.7M，按 0.1 gwei 约 0.0005 {cfg.symbol}。</p>
    </form>
  );
}

// ---------------------------------------------------------------- 预览卡（跟随表单实时变化）
function PreviewCard({ form, model }) {
  const { cfg, data } = useApp();
  const name = (form.name || "").trim();
  const sym = (form.symbol || "").trim().toUpperCase();
  const tax = Number(form.tax) || 5;
  const [a, b, c] = splitBps(model, form);
  const div = model && model.kind === "dividend";
  const isFlexDividend = !!(div && model.flexibleSplit);
  const feePct = creatorFeePct(tax);
  const maxQuote = quoteForCreatorTokens(CREATOR_MAX_TOKENS, feePct);
  let quoteAmt = 0n;
  let buyTokens = 0n;
  if (form.buyUnit === "token") {
    const t = String(form.buy || "").trim();
    if (/^\d+$/.test(t)) {
      buyTokens = BigInt(t) > CREATOR_MAX_TOKENS ? CREATOR_MAX_TOKENS : BigInt(t);
      quoteAmt = quoteForCreatorTokens(buyTokens, feePct);
    }
  } else {
    const t = String(form.buy || "").trim();
    if (/^\d*\.?\d+$/.test(t)) {
      try {
        const q = parseEther(t);
        quoteAmt = q > maxQuote ? maxQuote : q;
        buyTokens = creatorTokensForQuote(quoteAmt, feePct);
      } catch (_) {}
    }
  }
  return (
    <aside className="preview card">
      <div className="pv-head">
        <span className="muted sm">实时预览</span>
        <span className="badge">Flap 税币 · tokenVersion 6</span>
      </div>
      <div className="pv-coin">
        {form.imgPreview ? <img className="pv-logo" src={form.imgPreview} alt="代币图片" /> : <Avatar symbol={sym || "?"} size={56} />}
        <div>
          <b className="pv-sym">{sym || "SYMBOL"}</b>
          <span className="muted sm">{name || "代币名称"}</span>
        </div>
      </div>
      <dl className="kv">
        <dt>总供应量</dt><dd className="mono">{SUPPLY_READONLY} <i>枚</i></dd>
        <dt>首买代币 / 支付</dt><dd className="mono">{quoteAmt > 0n ? <>{fmtInt(buyTokens)} <i>枚 ·</i> {fmtBnb(quoteAmt, 4)} <i>{cfg.symbol}</i></> : "不首买（0）"}</dd>
        <dt>买入税 / 卖出税</dt><dd className="mono">{tax}% / {tax}%</dd>
        <dt>金库实收分配</dt><dd className="mono">平台 {FLEX_PLATFORM_PCT}% · {100 - FLEX_PLATFORM_PCT}% 模型</dd>
        <dt>金库模型</dt><dd className="mono">{model ? `${model.name} · ` : "—"}{a / 100} / {b / 100} / {c / 100} <i>{div ? "销毁分红 / 做市 / 羊王" : "销毁 / 羊王 / 托底"}</i></dd>
        <dt>税时长 / 防科学家</dt><dd className="mono">100 年 / 3 天</dd>
        <dt>代币地址</dt><dd className="mono">以 <b className="gold-text">7777</b> 结尾（CREATE2 磨盐）</dd>
        <dt>虚拟金库</dt><dd className="mono">发射时由工厂 {shortAddr((model && model.address) || "", 8, 6)} 派生</dd>
      </dl>
      <div className="pv-flow">
        <div><i>1</i><span>本地磨盐<br /><em>找 …7777 地址</em></span></div>
        <div><i>2</i><span>模拟调用<br /><em>eth_call 预演</em></span></div>
        <div><i>3</i><span>钱包签名<br /><em>唯一一笔交易</em></span></div>
        <div><i>4</i><span>拿地址<br /><em>代币 + 金库</em></span></div>
      </div>
      <div className="pv-note muted sm">
        当前工厂已建金库 <b className="mono">{data.loading ? "…" : fmtInt(data.rows.length)}</b> 个
        {data.board ? <>，榜首市值 <b className="mono">{fmtUsd(data.board.cap)} USDT</b></> : null}。
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- 发射弹窗
const STEP_LABELS = ["磨 CREATE2 盐", "eth_call 模拟", "钱包签名", "等待上链确认"];

function LaunchModal({ job, onClose, onAgain }) {
  const { cfg, toast, refresh } = useApp();
  if (!job) return null;
  const { state } = job; // {step, status:'run'|'done'|'error', attempts, predicted, txHash, token, vault, error}
  const done = state.status === "done";
  const failed = state.status === "error";
  return (
    <div className="overlay">
      <div className="modal card">
        <div className="modal-head">
          <h3>{done ? "🎉 发射成功" : failed ? "发射中断" : "正在发射…"}</h3>
          {!done && !failed ? null : <button className="iconbtn" onClick={onClose} aria-label="关闭">✕</button>}
        </div>

        <div className="steps">
          {STEP_LABELS.map((label, i) => {
            const s = i + 1;
            const cls = state.status === "error" && state.step === s ? "err" : state.step > s || done ? "done" : state.step === s ? "run" : "";
            return (
              <div key={label} className={`step ${cls}`}>
                <span className="step-n">{cls === "done" ? "✓" : s}</span>
                <div className="step-body">
                  <b>{label}</b>
                  {s === 1 && state.step === 1 && !done ? <em className="mono">已尝试 {fmtInt(state.attempts)} 次{state.predicted ? ` · 命中 ${shortAddr(state.predicted)}` : "…"}</em> : null}
                  {s === 1 && state.step > 1 ? <em className="mono">{state.salt ? `salt ${shortAddr(state.salt, 10, 6)}` : ""}</em> : null}
                  {s === 2 && state.step === 2 && !done ? <em>正在预演 newTokenV6WithVault（{job.form ? job.form.name : ""}）…</em> : null}
                  {s === 2 && state.step > 2 ? <em className="mono">通过 · 返回地址 {shortAddr(state.predicted)}</em> : null}
                  {s === 3 && state.step === 3 && !done ? <em>请在钱包里确认这笔交易…</em> : null}
                  {s === 3 && state.step > 3 ? <em className="mono">已发出 {shortAddr(state.txHash, 10, 6)}</em> : null}
                  {s === 4 && state.step === 4 && !done ? <em>交易已发出，等待区块确认…</em> : null}
                  {s === 4 && done ? <em>已确认，事件 FlapTaxVaultTokenCreated 解析完成</em> : null}
                </div>
              </div>
            );
          })}
        </div>

        {failed ? (
          <div className="modal-err">
            <b>第 {state.step} 步失败：</b>{state.error}
            {state.predicted && !state.txHash ? <p className="muted sm">未发出任何交易，钱包余额与 nonce 不受影响，可以调整参数后重试。</p> : null}
            <button className="btn btn-gold btn-sm" onClick={onClose}>知道了</button>
          </div>
        ) : null}

        {done ? (
          <div className="result">
            <div className="res-coin">
              {job.form && job.form.image ? <img className="pv-logo sm" src={job.form.image} alt="代币图片" /> : <Avatar symbol={job.form ? job.form.symbol : "?"} size={44} />}
              <div>
                <b>{job.form ? job.form.symbol : ""}</b>
                <span className="muted sm">{job.form ? job.form.name : ""}</span>
              </div>
              <span className="badge on">已上链</span>
            </div>
            <div className="res-row">
              <span className="res-k">代币合约</span>
              <code className="mono" title={state.token}>{state.token}</code>
              <CopyBtn text={state.token} label="复制代币地址" toast={toast} />
            </div>
            <div className="res-row">
              <span className="res-k">金库（税费接收）</span>
              <code className="mono" title={state.vault}>{state.vault || "—"}</code>
              {state.vault ? <CopyBtn text={state.vault} label="复制金库地址" toast={toast} /> : null}
            </div>
            <div className="res-links">
              {state.txHash ? <a className="link" href={`${cfg.explorer}/tx/${state.txHash}`} target="_blank" rel="noreferrer">交易详情 ↗</a> : null}
              <a className="link" href={`${cfg.explorer}/token/${state.token}`} target="_blank" rel="noreferrer">BscScan 代币页 ↗</a>
              {state.vault ? <a className="link" href={`${cfg.explorer}/address/${state.vault}`} target="_blank" rel="noreferrer">金库地址 ↗</a> : null}
            </div>
            <div className="res-cta">
              <button className="btn btn-gold btn-sm" onClick={onAgain}>再发一枚</button>
              <button className="btn btn-ghost btn-sm" onClick={() => { refresh(); onClose(); }}>看金库榜</button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 已发射清单
function MintedList({ limit }) {
  const { data, cfg, wallet, toast } = useApp();
  const [mine, setMine] = useState(loadMine);
  useEffect(() => {
    const h = () => setMine(loadMine());
    window.addEventListener("storage", h);
    return () => window.removeEventListener("storage", h);
  }, []);
  useEffect(() => {
    // 其它组件写入后（同窗口）延迟同步
    const t = setInterval(() => setMine((m) => (JSON.stringify(m) === localStorage.getItem(MINE_KEY) ? m : loadMine())), 2000);
    return () => clearInterval(t);
  }, []);
  const mineMap = useMemo(() => {
    const m = new Map();
    for (const x of mine) if (x && x.token) m.set(String(x.token).toLowerCase(), x);
    return m;
  }, [mine]);
  const all = Array.isArray(data.rows) ? data.rows : [];
  const rows = limit ? all.slice(0, limit) : all;
  if (!all.length) {
    if (data.loading) {
      return (
        <div className="empty card">
          <b>正在读取已发射的金库代币…</b>
          <p className="muted">正在从工厂花名册读取 deploymentAt(i)</p>
        </div>
      );
    }
    return (
      <div className="empty card">
        <b>还没有发射记录</b>
        <p className="muted">工厂 deploymentsLength = 0。成为第一个用金库发射羊王代币的人。</p>
      </div>
    );
  }
  const newest = rows[0];
  return (
    <div className="minted">
      <div className="minted-banner card">
        <span className="muted sm">最新一枚</span>
        <div className="mb-in">
          {mineMap.get(String(newest.coin).toLowerCase())?.image ? <img className="pv-logo sm" src={mineMap.get(String(newest.coin).toLowerCase()).image} alt="代币图片" /> : <Avatar symbol={newest.symbol} size={40} />}
          <b>{newest.symbol || "—"}</b>
          <span className="muted sm">{newest.name}</span>
          <span className="badge">{newest.model === "dividend" ? "销毁分红" : "托底与销毁机制"}</span>
          <code className="mono" title={newest.coin}>{shortAddr(newest.coin, 10, 6)}</code>
          <CopyBtn text={newest.coin} label="复制代币地址" toast={toast} />
        </div>
      </div>
      <div className="minted-grid">
        {rows.map((r) => {
          const mineRec = mineMap.get(String(r.coin).toLowerCase());
          const isMine = wallet.address && sameAddr(r.creator, wallet.address);
          const fresh = r.createdAt && Date.now() / 1000 - r.createdAt < 3600 * 6;
          return (
            <div key={r.vault} className="mint card">
              <div className="mint-top">
                {mineRec && mineRec.image ? <img className="pv-logo sm" src={mineRec.image} alt="代币图片" /> : <Avatar symbol={r.symbol} size={40} />}
                <div className="mint-name">
                  <b>{r.symbol || "—"}</b>
                  <span className="muted sm">{r.name || "—"}</span>
                </div>
                <div className="mint-badges">
                  {r.model === "dividend" ? <span className="badge gold">销毁分红</span> : <span className="badge">托底与销毁机制</span>}
                  {fresh ? <span className="badge on">新</span> : null}
                  {isMine ? <span className="badge gold">我发的</span> : null}
                  {r.isLeader ? <span className="badge gold">👑 榜首</span> : null}
                </div>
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
                <span>市值 <b className="mono">{r.marketCap ? fmtUsd(r.marketCap) : "—"} USDT</b></span>
                <span>金库 <b className="mono">#{r.index}</b></span>
                <span>{r.createdAt ? ago(r.createdAt) : ""}</span>
              </div>
              <div className="mint-links">
                <a className="link" href={`${cfg.explorer}/token/${r.coin}`} target="_blank" rel="noreferrer">代币 ↗</a>
                <a className="link" href={`${cfg.explorer}/address/${r.vault}`} target="_blank" rel="noreferrer">金库 ↗</a>
                {mineRec && mineRec.tx ? <a className="link" href={`${cfg.explorer}/tx/${mineRec.tx}`} target="_blank" rel="noreferrer">发射交易 ↗</a> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 页面
export default function Launch() {
  const { cfg, wallet, toast, refresh, provider, sendTx, data } = useApp();
  const models = useMemo(() => (Array.isArray(cfg.factories) ? cfg.factories : []).filter((m) => isAddr(m.address) && !m.legacy), [cfg.factories]);
  const [modelId, setModelId] = useState("");
  const activeModel = models.find((m) => m.id === modelId) || models[0] || null;
  useEffect(() => {
    if (models.length && !models.some((m) => m.id === modelId)) setModelId(models[0].id);
  }, [models, modelId]);
  const [form, setForm] = useState({ name: "", symbol: "", desc: "", buy: "0", buyUnit: "token", tax: 5, divShare: 50, goatShare: 40, twitter: "", telegram: "", website: "", github: "", youtube: "", debox: "", aveCommunity: "", agree: false, imgBlob: null, imgPreview: "", imgThumb: "" });
  const setField = useCallback((k, v) => setForm((f) => ({ ...f, [k]: v })), []);
  const [job, setJob] = useState(null);

  const pushMine = (rec) => {
    const list = loadMine();
    list.unshift(rec);
    saveMine(list);
  };

  const runLaunch = useCallback(
    async (f) => {
      const update = (patch) => setJob((j) => (j ? { ...j, state: { ...j.state, ...patch } } : j));
      setJob({ form: f, state: { step: 1, status: "run", attempts: 0, predicted: "", salt: "", txHash: "", token: "", vault: "", error: "" } });
      let txHash = "";
      try {
        // 1) 磨盐
        const initCode = hexlify(concat([CLONE_PREFIX, cfg.taxImpl.toLowerCase(), CLONE_SUFFIX]));
        const initCodeHash = keccak256(initCode);
        const { salt, predicted } = await grindSalt(cfg.trade, initCodeHash, (attempts, addr) => update({ attempts, predicted: addr }));
        update({ step: 2, salt, predicted });

        // 2) 模拟
        const launchFactory = f.factory || cfg.factory;
        const tuple = buildPortalTuple({ name: f.name, symbol: f.symbol, meta: f.meta || "", salt, quoteAmt: f.quoteAmt, buyRate: f.buyRate, sellRate: f.sellRate, factory: launchFactory, vaultData: f.vaultData || "0x" });
        const data = portalIface.encodeFunctionData("newTokenV6WithVault", [tuple]);
        let ret;
        try {
          ret = await provider.call({ from: wallet.address, to: cfg.vaultPortal, value: f.quoteAmt, data });
        } catch (e) {
          const info = e?.info?.error?.message || e?.shortMessage || e?.message || "";
          throw new Error(`模拟失败，交易未发出：${String(info).replace(/\s+/g, " ").slice(0, 160)}`);
        }
        let simAddr = predicted;
        try {
          const dec = portalIface.decodeFunctionResult("newTokenV6WithVault", ret);
          if (dec && dec[0] && isAddress(dec[0])) simAddr = dec[0];
        } catch (_) {}
        update({ step: 3, predicted: simAddr });

        // 3) 签名：估算 gas（估算失败用 6M 兜底）
        let gasLimit = 6_000_000n;
        try {
          const est = await provider.estimateGas({ from: wallet.address, to: cfg.vaultPortal, value: f.quoteAmt, data });
          gasLimit = (est * 130n) / 100n;
          if (gasLimit < 3_000_000n) gasLimit = 3_000_000n;
        } catch (_) {}
        toast("info", "请在钱包里确认发射交易");
        const tx = await sendTx({ to: cfg.vaultPortal, value: f.quoteAmt, data, gasLimit });
        txHash = tx.hash;
        update({ step: 4, txHash });

        // 4) 等回执 + 解析 FlapTaxVaultTokenCreated
        const rec = await tx.wait();
        if (!rec || Number(rec.status) !== 1) throw new Error("交易已上链但执行失败（status = 0）");
        let token = simAddr;
        let vault = "";
        for (const log of rec.logs || []) {
          try {
            const parsed = portalIface.parseLog({ topics: log.topics, data: log.data });
            if (parsed && parsed.name === "FlapTaxVaultTokenCreated") {
              token = parsed.args.token || parsed.args[0];
              vault = parsed.args.vault || parsed.args[1];
              break;
            }
          } catch (_) {}
        }
        // 兜底：从所选工厂的花名册最后几条反查金库
        if (!vault) {
          try {
            const fac = new Contract(launchFactory, FACTORY_ABI, provider);
            const n = Number(await fac.deploymentsLength());
            for (let i = n - 1; i >= 0 && i >= n - 4; i--) {
              const d = await fac.deploymentAt(i);
              if (sameAddr(d.coin, token)) {
                vault = d.vault;
                break;
              }
            }
          } catch (_) {}
        }

        pushMine({ token, vault, tx: txHash, name: f.name, symbol: f.symbol, desc: f.desc, meta: f.meta || "", image: f.imageThumb || "", twitter: f.twitter, telegram: f.telegram, website: f.website, github: f.github, youtube: f.youtube, debox: f.debox, aveCommunity: f.aveCommunity, buyUnit: f.buyUnit || "token", buyTokens: f.buyTokens ? f.buyTokens.toString() : "0", quoteAmt: f.quoteAmt ? f.quoteAmt.toString() : "0", chainId: cfg.chainId, at: Date.now(), factory: launchFactory, model: f.modelName || "", dividendBps: f.divBps, lpBps: f.lpBps, ownBurnBps: f.ownBurnBps, supportBps: f.supportBps });
        update({ status: "done", token, vault });
        toast("ok", `发射成功：${f.symbol} · ${shortAddr(token)}`);
        refresh();
      } catch (e) {
        const rejected = e && (e.code === "ACTION_REJECTED" || e.code === 4001 || e?.info?.error?.code === 4001);
        setJob((j) => (j ? { ...j, state: { ...j.state, status: "error", txHash, error: rejected ? "你已在钱包里取消了这笔交易" : errText(e) } } : j));
      }
    },
    [cfg, wallet.address, provider, toast, sendTx, refresh]
  );

  return (
    <div className="page">
      <Header page="launch" />
      <main>
        <section className="launch-hero">
          <div className="hero-bg" aria-hidden="true" />
          <div className="lh-in">
            <div className="eyebrow gold">LAUNCH · 金库工厂发射台</div>
            <h1>发射一枚<span className="grad-gold">自带金库</span>的羊王代币</h1>
            <p className="hero-sub">
              代币从 <b>Flap 平台</b> 发射，税费接收地址由你选的 <b>羊王金库工厂</b> 在回调里为它 CREATE2 派生金库；发射时选哪个模型就用哪个，平台维护费从金库分配里出、不额外加税。
              {" "}<a className="link gold-text" href="#docs">金库工厂合约机制文档 →</a>
            </p>
          </div>
        </section>

        <section className="section" id="launch">
          <div className="launch-grid">
            <LaunchForm
              data={form}
              setField={setField}
              onLaunch={(f) => { if (!job || job.state.status !== "run") runLaunch(f); }}
              busy={!!job && job.state.status === "run"}
              models={models}
              modelId={activeModel ? activeModel.id : ""}
              setModelId={setModelId}
            />
            <PreviewCard form={form} model={activeModel} />
          </div>
        </section>

        <section className="section" id="minted">
          <SecHead
            eyebrow="LAUNCHED"
            title="已发射的金库代币"
            sub="这里显示最新 6 枚；完整名单、搜索、按模型筛选与排序在「已发射代币」页面。"
            right={
              <span className="minted-head-right">
                <a className="btn btn-gold btn-sm" href="#launched">查看全部 {Array.isArray(data.rows) ? data.rows.length : 0} 枚 →</a>
                <span className="muted sm">{wallet.address ? `钱包 ${shortAddr(wallet.address)} · 我发的会标出来` : "连接钱包后会标出「我发的」"}</span>
              </span>
            }
          />
          <MintedList limit={6} />
        </section>
      </main>
      <Footer />
      <LaunchModal job={job} onClose={() => setJob(null)} onAgain={() => setJob(null)} />
    </div>
  );
}
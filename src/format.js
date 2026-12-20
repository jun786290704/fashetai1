// 数值 / 地址格式化（全部输出字符串，避免 BigInt 直接进 React 子树）
import { formatEther } from "ethers";

export const isAddr = (v) => /^0x[0-9a-fA-F]{40}$/.test(String(v || "").trim());
export const sameAddr = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();
export const shortAddr = (a, head = 6, tail = 4) => (a ? `${a.slice(0, head)}…${a.slice(-tail)}` : "—");

function group(intStr) {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** BNB 金额：小额保留更多位，大额千分位 */
export function fmtBnb(v, maxDigits = 6) {
  if (v === null || v === undefined) return "—";
  const n = Number(formatEther(BigInt(v)));
  if (!isFinite(n)) return "—";
  if (n === 0) return "0";
  const abs = Math.abs(n);
  let digits = maxDigits;
  if (abs < 0.0001) digits = 10;
  else if (abs < 0.01) digits = 8;
  else if (abs < 1) digits = 6;
  else digits = Math.min(maxDigits, 4);
  const s = n.toFixed(digits);
  const trimmed = s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
  const [i, f] = trimmed.split(".");
  return f ? `${group(i)}.${f}` : group(i);
}

/** USDT 金额（18 位精度，千分位，$ 前缀） */
export function fmtUsd(v, maxDigits = 2) {
  if (v === null || v === undefined) return "—";
  const n = Number(formatEther(BigInt(v)));
  if (!isFinite(n)) return "—";
  if (n === 0) return "$0";
  const abs = Math.abs(n);
  let digits = maxDigits;
  if (abs < 0.01) digits = 6;
  else if (abs < 1) digits = 4;
  const s = n.toFixed(digits);
  const trimmed = s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
  const [i, f] = trimmed.split(".");
  return `$${f ? `${group(i)}.${f}` : group(i)}`;
}

/** 代币数量（18 位精度），最多 2 位小数 + 千分位 */
export function fmtToken(v, digits = 2) {
  if (v === null || v === undefined) return "—";
  const n = Number(formatEther(BigInt(v)));
  if (!isFinite(n)) return "—";
  if (n === 0) return "0";
  if (Math.abs(n) < 1) return n.toPrecision(3);
  const s = n.toLocaleString("en-US", { maximumFractionDigits: digits });
  return s;
}

/** 价格（USDT / 枚），极小值用科学计数 */
export function fmtPrice(v) {
  if (v === null || v === undefined) return "—";
  const n = Number(formatEther(BigInt(v)));
  if (!isFinite(n) || n === 0) return "0";
  if (n >= 0.001) return n.toPrecision(4);
  return n.toExponential(3).replace("e-", "e-");
}

export function fmtPct(num, den) {
  if (!den || den === 0n) return "—";
  const d = Number(((num - den) * 1_000_000n) / den) / 10_000;
  return `${d > 0 ? "+" : ""}${d.toFixed(2)}%`;
}

export function fmtInt(n) {
  const v = typeof n === "bigint" ? Number(n) : Number(n || 0);
  return v.toLocaleString("en-US");
}

export function mmss(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function ago(tsSec) {
  if (!tsSec) return "—";
  const s = Math.max(1, Math.floor(Date.now() / 1000 - Number(tsSec)));
  if (s < 60) return `${s} 秒前`;
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  return `${Math.floor(s / 86400)} 天前`;
}

/** 从符号派生一个稳定色相，给头像渐变用 */
export function hueOf(str) {
  let h = 0;
  for (const ch of String(str || "?")) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/** 把错误对象收敛成一句人话 */
export function errText(e) {
  if (!e) return "未知错误";
  const code = e.code || e?.info?.error?.code;
  if (code === "ACTION_REJECTED" || code === 4001) return "你已在钱包里取消了这笔交易";
  const m = e.shortMessage || e?.info?.error?.message || e.reason || e.message || String(e);
  return String(m).replace(/\s+/g, " ").slice(0, 180);
}
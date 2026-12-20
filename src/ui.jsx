// 无状态小部件：图标、头像、复制按钮、toast 容器
import React, { useCallback, useEffect, useRef, useState } from "react";
import { hueOf, shortAddr } from "./format.js";

export function Crown({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 8.2 7.2 11l4.8-6 4.8 6L21 8.2l-1.6 10.3H4.6L3 8.2Z"
        fill="url(#g1)"
        stroke="#ffe7a6"
        strokeWidth=".8"
        strokeLinejoin="round"
      />
      <circle cx="3" cy="7.5" r="1.3" fill="#ffe7a6" />
      <circle cx="21" cy="7.5" r="1.3" fill="#ffe7a6" />
      <circle cx="12" cy="4.6" r="1.4" fill="#ffe7a6" />
      <rect x="5" y="19.2" width="14" height="1.6" rx=".8" fill="#ffe7a6" />
      <defs>
        <linearGradient id="g1" x1="4" y1="5" x2="20" y2="19" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffe08a" />
          <stop offset="1" stopColor="#c98a1f" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Avatar({ symbol, size = 40 }) {
  const s = String(symbol || "?").toUpperCase();
  const h = hueOf(s);
  const txt = s.slice(0, 2) || "?";
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: `linear-gradient(135deg, hsl(${h} 72% 58%), hsl(${(h + 46) % 360} 74% 42%))`,
      }}
      aria-hidden="true"
    >
      {txt}
    </span>
  );
}

export async function copyText(val) {
  const text = String(val || "");
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

export function CopyBtn({ text, label = "复制", className = "", toast, title }) {
  const [done, setDone] = useState(false);
  const t = useRef(0);
  const onClick = useCallback(
    async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const ok = await copyText(text);
      setDone(ok);
      if (toast) toast(ok ? "ok" : "err", ok ? "已复制到剪贴板" : `复制被浏览器拦截，请手动复制：${text}`);
      clearTimeout(t.current);
      t.current = setTimeout(() => setDone(false), 1500);
    },
    [text, toast]
  );
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <button type="button" className={`copybtn ${done ? "done" : ""} ${className}`} title={title || text} onClick={onClick}>
      {done ? "已复制 ✓" : label}
    </button>
  );
}

/** 短地址 + 复制按钮（address 完整值放 title 与复制内容） */
export function Addr({ value, head = 6, tail = 4, label, className = "", toast, mono = true }) {
  if (!value) return <span className={`addr muted ${className}`}>—</span>;
  return (
    <span className={`addr ${className}`}>
      {label ? <em className="addr-k">{label}</em> : null}
      <code className={mono ? "mono" : ""} title={value}>
        {shortAddr(value, head, tail)}
      </code>
      <CopyBtn text={value} label="复制" toast={toast} />
    </span>
  );
}

export function Toasts({ items }) {
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.type || "info"}`}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

export function SecHead({ eyebrow, title, sub, right }) {
  return (
    <div className="sec-head">
      <div>
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h2 className="sec-title">{title}</h2>
        {sub ? <p className="sec-sub">{sub}</p> : null}
      </div>
      {right ? <div className="sec-right">{right}</div> : null}
    </div>
  );
}
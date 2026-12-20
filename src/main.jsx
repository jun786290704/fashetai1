// 入口：单文件内按 hash 路由挂载总览页 / 独立发射页（#launch → 发射页，其余 → 总览页）
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import css from "./styles.css";
import { AppProvider } from "./store.jsx";
import Home from "./pages/Home.jsx";
import Launch from "./pages/Launch.jsx";
import LaunchedPage from "./pages/Launched.jsx";
import DocsPage from "./pages/Docs.jsx";

const style = document.createElement("style");
style.id = "gk-style";
style.textContent = css;
document.head.appendChild(style);

function readRoute() {
  const h = location.hash || "";
  if (h.startsWith("#docs")) return "docs";
  if (h.startsWith("#launched")) return "launched";
  if (h.startsWith("#launch")) return "launch";
  if (!h && __PAGE__ === "launch") return "launch";
  return "home";
}

function scrollForHash(smooth) {
  const id = (location.hash || "").replace(/^#/, "");
  if (!id || id === "launch" || id === "launched" || id === "docs") return;
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
}

function Router() {
  const [route, setRoute] = useState(readRoute);

  useEffect(() => {
    const onHash = () => {
      const r = readRoute();
      setRoute(r);
      // 路由切换后 DOM 才更新，延后一帧再滚动到锚点
      requestAnimationFrame(() => {
        if (r === "launch" || r === "launched" || r === "docs") window.scrollTo({ top: 0 });
        else setTimeout(() => scrollForHash(true), 30);
      });
    };
    window.addEventListener("hashchange", onHash);
    // 首屏带锚点（如 #board / #mech）时，等 React 渲染完再定位
    if (location.hash && !location.hash.startsWith("#launch")) setTimeout(() => scrollForHash(false), 60);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <AppProvider>
      {route === "launched" ? <LaunchedPage /> : route === "launch" ? <Launch /> : route === "docs" ? <DocsPage /> : <Home />}
    </AppProvider>
  );
}

const el = document.getElementById("root");
createRoot(el).render(
  <React.StrictMode>
    <Router />
  </React.StrictMode>
);
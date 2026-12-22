// 构建脚本：把 React 源码 + 工厂字节码打成一个 IIFE，内联进单文件 HTML
// 运行： node build.mjs   →  dist/home.html  dist/launch.html
import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, "dist");
fs.mkdirSync(dist, { recursive: true });

// ABI 与工厂字节码随仓库一起提交（src/abi/），构建不再依赖仓库外的 goat-vault 目录，
// 这样 Vercel / Cloudflare Pages 等只拉取本仓库的 CI 也能直接 node build.mjs。
const artifactPath = path.join(here, "src/abi/GoatVaultFactory.artifact.json");
const bytecode = JSON.parse(fs.readFileSync(artifactPath, "utf8")).bytecode;
if (!/^0x[0-9a-fA-F]+$/.test(bytecode)) throw new Error("工厂字节码读取失败：" + artifactPath);

const FAVICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 8.2 7.2 11l4.8-6 4.8 6L21 8.2l-1.6 10.3H4.6L3 8.2Z" fill="#f3c36a"/><circle cx="3" cy="7.5" r="1.3" fill="#ffe6ab"/><circle cx="21" cy="7.5" r="1.3" fill="#ffe6ab"/><circle cx="12" cy="4.6" r="1.4" fill="#ffe6ab"/></svg>`
  );

function template({ title, desc }) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#05070e">
<title>${title}</title>
<meta name="description" content="${desc}">
<link rel="icon" href="${FAVICON}">
<link rel="preconnect" href="https://miaoda.feishu.cn" crossorigin>
<link rel="stylesheet" href="https://miaoda.feishu.cn/fonts/css2?family=Noto+Serif+SC:wght@600;700;900&family=Noto+Sans+SC:wght@400;500;700&family=JetBrains+Mono:wght@500;700&display=swap">
<style>
html,body{margin:0;background:#05070e;color:#eef1f8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
#boot{min-height:100vh;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;color:#8e9ab4;font-size:13px;letter-spacing:.08em}
#boot i{width:34px;height:34px;border-radius:50%;border:2px solid rgba(243,195,106,.2);border-top-color:#f3c36a;animation:spin .9s linear infinite;display:block}
@keyframes spin{to{transform:rotate(360deg)}}
</style>
</head>
<body>
<div id="root"><div id="boot"><i></i><span>GOATKING · 正在连接链上数据…</span></div></div>
<script>
/*__BUNDLE__*/
</script>
</body>
</html>`;
}

const PAGES = [
  {
    page: "home",
    out: "home.html",
    title: "羊王发射台 · GOATKING｜金库工厂发射台",
    desc: "羊王发射台：代币在 Flap 平台发射，税费接收地址由羊王金库工厂 CREATE2 派生；每个金库自带每秒销毁池、满 0.006 BNB 整池一次买入的榜首池与“跌破参考高点即买入回购 / 涨 15% 持续卖出直到清空库存”的托底池。",
  },
  {
    page: "launch",
    out: "launch.html",
    title: "发射代币 · 羊王发射台 GOATKING",
    desc: "用羊王金库工厂发射一枚自带金库的 Flap 税币：本地磨 7777 盐、eth_call 模拟、一笔钱包交易完成发币与建金库。",
  },
];

for (const p of PAGES) {
  const r = await esbuild.build({
    entryPoints: [path.join(here, "src/main.jsx")],
    bundle: true,
    format: "iife",
    target: ["es2020", "chrome90", "safari15", "firefox90"],
    minify: true,
    write: false,
    jsx: "automatic",
    charset: "utf8",
    legalComments: "none",
    loader: { ".css": "text" },
    define: {
      __PAGE__: JSON.stringify(p.page),
      __FACTORY_BYTECODE__: JSON.stringify(bytecode),
    },
    logLevel: "warning",
  });
  const raw = r.outputFiles[0].text;
  const js = raw.replace(/<\/script/gi, "<\\/script");
  const html = template(p).replace("/*__BUNDLE__*/", () => js);
  const outPath = path.join(dist, p.out);
  fs.writeFileSync(outPath, html, "utf8");
  console.log(`${p.out}: ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB`);
}
console.log("build ok →", dist);

// Vercel / Cloudflare Pages 等静态托管默认找 index.html 作为站点入口：用总览页复制一份
fs.copyFileSync(path.join(dist, "home.html"), path.join(dist, "index.html"));
console.log("index.html ← home.html");
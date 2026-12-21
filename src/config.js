// 网络预设、外部链接、本地存储键
// 前端只提供 BSC 主网（chainId 56），已移除 BSC 测试网（chainId 97）入口。
export const PRESETS = {
  56: {
    chainId: 56,
    name: "BSC 主网",
    short: "Mainnet",
    symbol: "BNB",
    usd: "USDT",
    tag: "Mainnet",
    rpc: "https://bsc-dataseed.bnbchain.org",
    trade: "0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0",
    vaultPortal: "0x90497450f2a706f1951b5bdda52B4E5d16f34C06",
    taxImpl: "0x024f18294970B5c76c0691b87f138A0317156422",
    factory: "0x8329f5cc74bC16969B79ce82a1bB9c2adca3b7ba", // 羊王金库工厂（主网 BeaconProxy 灵活分账版：平台 10% 固定 · 羊王 20% 固定 · 70% 本币销毁/托底自选）
    factories: [
      {
        id: "goat",
        kind: "goat",
        name: "托底与销毁机制",
        tagline: "平台 10% 固定 · 回购羊王 20% 固定 · 剩余 70% 由开发者自选：本币销毁 / 托底（默认 40/30）",
        address: "0x8329f5cc74bC16969B79ce82a1bB9c2adca3b7ba",
        bps: [4000, 2000, 3000],
        flexibleSplit: true,
      },
      {
        id: "dividend",
        kind: "dividend",
        name: "销毁分红",
        tagline: "平台 10% 固定 · 回购羊王 20% 固定 · 剩余 70% 由开发者自选：销毁分红 BNB / 自动做市（默认 50/20）",
        address: "0x7B5cec5aa6620E93BE34e110EF601B220a201d9c",
        bps: [5000, 2000, 2000],
        flexibleSplit: true,
      },
    ],
    board: "0x98fcEFCFc9B2C4B30c4e10b15bAeAab655BD1D8A", // 羊王榜 V3 主网（每工厂分页 Top5 + 全局分批合并，实时 BNB/USDT 结算）
    explorer: "https://bscscan.com",
    explorerName: "BscScan",
    currency: "BNB",
  },
};

// 两个已发布的 doubao-html 应用（首页 / 独立发射页）
export const LINKS = {
  home: "https://4m1hwavny76n6.doubao.link/app/app_17m6qzryeca/",
  launch: "https://4m1hwavny76n6.doubao.link/app/app_17m7m838e87/",
};

export const STORE_KEY = "goatking.cfg.v3";
export const MINE_KEY = "goatking.mine.v3";

export const ZERO = "0x0000000000000000000000000000000000000000";
export const DEAD = "0x000000000000000000000000000000000000dEaD";




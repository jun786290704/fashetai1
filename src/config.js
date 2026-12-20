// 网络预设、外部链接、本地存储键
export const PRESETS = {
  97: {
    chainId: 97,
    name: "BSC 测试网",
    short: "Testnet",
    symbol: "tBNB",
    usd: "USDT",
    tag: "Testnet",
    rpc: "https://bsc-testnet-rpc.publicnode.com",
    trade: "0x5bEacaF7ABCbB3aB280e80D007FD31fcE26510e9", // Flap 交易 Portal（也是 CREATE2 部署方）
    vaultPortal: "0x027e3704fC5C16522e9393d04C60A3ac5c0d775f", // Flap VaultPortal（发币入口）
    taxImpl: "0xE6Ff967a887084c16D0fD71548CF709542cc1557", // 税币实现（EIP-1167 克隆目标）
    factory: "0x7E5A343378146079B20D940938E58077A3A9E715", // 羊王金库工厂（BeaconProxy 灵活分账版：平台 10% 固定 · 羊王 20% 固定 · 70% 本币销毁/托底自选）
    // 一个发射台可以挂多个金库工厂，每个工厂 = 一种金库模型；发射时选哪个就用哪个 vaultFactory。
    // 只保留现役两座 Beacon 工厂；早期历史工厂与旧金库已下线，不再展示也不再扫描。
    factories: [
      {
        id: "goat",
        kind: "goat",
        name: "托底与销毁机制",
        tagline: "平台 10% 固定 · 回购羊王 20% 固定 · 剩余 70% 由开发者自选：本币销毁 / 托底（默认 40/30）",
        address: "0x7E5A343378146079B20D940938E58077A3A9E715",
        bps: [4000, 2000, 3000],
        flexibleSplit: true,
      },
      {
        id: "dividend",
        kind: "dividend",
        name: "销毁分红",
        tagline: "平台 10% 固定 · 回购羊王 20% 固定 · 剩余 70% 由开发者自选：销毁分红 BNB / 自动做市（默认 50/20）",
        address: "0xEb075c642C6f0D2fC289df40B109c70618a3340A",
        bps: [5000, 2000, 2000],
        flexibleSplit: true,
      },
    ],
    board: "0x2222264B9Cd2467431Cb8c3eDDFc0B95fcDcDAA0", // 羊王榜 V3（测试网用主网真实 BNB/USDT 汇率钉值，多工厂按 USDT 市值排名）
    explorer: "https://testnet.bscscan.com",
    explorerName: "BscScan 测试网",
    currency: "tBNB",
  },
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
    factory: "0xE589384E73c4dd7C8B5292d11fA7063f8BF23cE4", // 羊王金库工厂（主网 BeaconProxy 灵活分账版：平台 10% 固定 · 羊王 20% 固定 · 70% 本币销毁/托底自选）
    factories: [
      {
        id: "goat",
        kind: "goat",
        name: "托底与销毁机制",
        tagline: "平台 10% 固定 · 回购羊王 20% 固定 · 剩余 70% 由开发者自选：本币销毁 / 托底（默认 40/30）",
        address: "0xE589384E73c4dd7C8B5292d11fA7063f8BF23cE4",
        bps: [4000, 2000, 3000],
        flexibleSplit: true,
      },
      {
        id: "dividend",
        kind: "dividend",
        name: "销毁分红",
        tagline: "平台 10% 固定 · 回购羊王 20% 固定 · 剩余 70% 由开发者自选：销毁分红 BNB / 自动做市（默认 50/20）",
        address: "0xe07ff971Ccf8BC8949823C051bF64857bA9D3825",
        bps: [5000, 2000, 2000],
        flexibleSplit: true,
      },
    ],
    board: "0xAecE5A19A6a8e15C494A5b1792023Bf0e1656B31", // 羊王榜 V3 主网（USDT 结算 + 真实 BNB/USDT 汇率钉值）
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
# 羊王发射台 GOATKING · 前端

Web3 链游发射平台「羊王发射台」的前端页面（React 18 + ethers v6，单文件内联构建）。

## 功能

- **总览 / 金库榜**：读取链上榜单合约（GoatLeaderBoardV3）与三家金库工厂，展示金库、市值（USDT 结算）、榜首羊王与托底/回购状态。
- **发射代币**：调用 Flap `Portal.newTokenV6WithVault` 发射税币并派生羊王金库：
  - 两种金库模型：「销毁分红」（销毁分红 BNB / 自动做市 70% 可调）与「托底与销毁机制」（本币销毁 / 托底 70% 可调）；平台维护费固定 10%、回购羊王固定 20%，链上写死。
  - 代币图片：本地裁成 512×512 PNG，上传 IPFS 生成 Flap 元数据 JSON，CID 写入代币 `meta` 字段。
  - 本地磨 CREATE2 盐，使代币地址以 `7777` 结尾。
- **已发射代币**：按模型筛选、搜索、查看金库与市值。
- **机制文档**：模型说明、费用拆分、合约地址。

## 网络与合约（内置预设，页面不提供自定义配置）

| 项 | BSC 测试网（chainId 97） |
| --- | --- |
| RPC | `https://bsc-testnet-rpc.publicnode.com` |
| 托底与销毁金库工厂 | `0x7E5A343378146079B20D940938E58077A3A9E715` |
| 销毁分红金库工厂 | `0xEb075c642C6f0D2fC289df40B109c70618a3340A` |
| 榜单合约 | `0x2222264B9Cd2467431Cb8c3eDDFc0B95fcDcDAA0` |

主网地址在内置预设中预留，部署后填入 `src/config.js` 即可。

## 目录

```
src/            页面源码（config / chain / store / layout / pages / styles）
build.mjs       构建脚本：把 React + ethers 内联打包成 dist/home.html 与 dist/launch.html
dist/           构建产物（单文件 HTML，可直接浏览器打开）
scripts/        无头浏览器自检与链上端到端测试脚本
```

## 构建

```bash
npm install
node build.mjs
# 产物：dist/home.html、dist/launch.html
```

自检脚本需要 `DEPLOYER_KEY` 环境变量（仅测试网用，不入库）。

## 说明

本仓库仅为前端界面代码，链上合约在独立合约工程中；页面数据全部实时读取链上合约，非投资建议。
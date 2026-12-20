// 探针：用 eth_call 模拟 VaultPortal.newTokenV6WithVault，检查 Flap 允许的税率档位（不改链）
import { ethers } from "ethers";
import { randomBytes } from "node:crypto";

const RPC = "https://bsc-testnet-rpc.publicnode.com";
const TRADE = "0x5bEacaF7ABCbB3aB280e80D007FD31fcE26510e9";
const PORTAL = "0x027e3704fC5C16522e9393d04C60A3ac5c0d775f";
const TAX_IMPL = "0xE6Ff967a887084c16D0fD71548CF709542cc1557";
const FACTORY = "0x9961eDEdBccc77c642a1f253d19FD19094177018";
const FROM = "0x589bb4399e320F22f1417e0F102B3D11d5838506";
const ZERO = ethers.ZeroAddress;
const ZERO32 = ethers.ZeroHash;
const CLONE_PREFIX = "0x3d602d80600a3d3981f3363d3d373d3d3d363d73";
const CLONE_SUFFIX = "0x5af43d82803e903d91602b57fd5bf3";
const IFACE = new ethers.Interface([
  "function newTokenV6WithVault((string name,string symbol,string meta,uint8 dexThresh,bytes32 salt,uint8 migratorType,address quoteToken,uint256 quoteAmt,bytes permitData,bytes32 extensionID,bytes extensionData,uint8 dexId,uint8 lpFeeProfile,uint16 buyTaxRate,uint16 sellTaxRate,uint64 taxDuration,uint64 antiFarmerDuration,uint16 mktBps,uint16 deflationBps,uint16 dividendBps,uint16 lpBps,uint256 minimumShareBalance,address dividendToken,address commissionReceiver,uint8 tokenVersion,address vaultFactory,bytes vaultData)) payable returns (address)",
]);

const provider = new ethers.JsonRpcProvider(RPC);
const initCode = ethers.concat([CLONE_PREFIX, TAX_IMPL.toLowerCase(), CLONE_SUFFIX]);
const initCodeHash = ethers.keccak256(initCode);
function grind() {
  const seed = randomBytes(20);
  for (let i = 0; i < 4_000_000; i++) {
    const salt = ethers.concat([seed, ethers.toBeHex(i, 12)]);
    const a = ethers.getCreate2Address(TRADE, salt, initCodeHash);
    if (a.toLowerCase().endsWith("7777")) return { salt, a };
  }
  throw new Error("no salt");
}
const { salt, a } = grind();
console.log("salt", salt, "predicted", a);

for (const bps of [1000, 900, 800, 600, 500, 300, 100]) {
  const tuple = [
    "TaxProbe" + bps, "TP" + bps, "", 1, salt, 1, ZERO, ethers.parseEther("0.01"), "0x", ZERO32, "0x", 0, 0,
    bps, bps, 3153600000n, 259200n, 10000, 0, 0, 0, 0n, ZERO, ZERO, 6, FACTORY, "0x",
  ];
  const data = IFACE.encodeFunctionData("newTokenV6WithVault", [tuple]);
  try {
    const ret = await provider.call({ from: FROM, to: PORTAL, value: ethers.parseEther("0.01"), data });
    const addr = IFACE.decodeFunctionResult("newTokenV6WithVault", ret)[0];
    console.log(bps, "OK →", addr);
  } catch (e) {
    const msg = e?.info?.error?.message || e?.shortMessage || e?.message || "";
    console.log(bps, "REVERT →", String(msg).replace(/\s+/g, " ").slice(0, 200));
  }
}
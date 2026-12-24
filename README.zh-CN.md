# native-isp-proxy-verifier（原生 ISP 代理四维验货工具）

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [한국어](README.ko.md) · [四大运营商实测基准 (BENCHMARK.md)](BENCHMARK.md)

**零运行时依赖的 Node.js / TypeScript 开源 CLI 工具：一键核验任意静态 ISP / 静态住宅代理的真实原生运营商归属、广播 IP 识别、rDNS 纯净度与真实 RFC 1928 SOCKS5 UDP 转发能力。**

买静态 ISP / 静态住宅代理时，不能只看商家后台的国旗或黑盒欺诈分。本工具直接从代理出口（或直接输入任意裸 IP）交叉核验以下 **4 + 1 层权威网络数据**：

1. **实时出口 IP 与地理定位**：原生支持 HTTP(S) `CONNECT` 与 SOCKS5（远程 DNS 解析）隧道，核对真实出口 IP、国家、城市与 ASN 组织。
2. **权威 RIR RDAP 登记查询（原生 IP vs 广播 IP 自动判定）**：纯 HTTPS JSON 请求 `rdap.org`（自动路由至 APNIC/TWNIC、ARIN、KRNIC、RIPE、LACNIC、AFRINIC），**Windows / macOS / Linux 均无需额外安装 `whois` 命令**。注册国家与定位国家不一致时自动标红为 `BROADCAST_IP`。
3. **BGP 源路由宣告校验**：通过 RIPEstat 实时查询宣告 ASN 与路由前缀，自动识别并拦截伪装为家宽的云主机/托管商段（`HOSTING_ASN`）。
4. **反向解析（rDNS / PTR）纯净度排查**：识别中华电信 HiNet `*.hinet-ip.hinet.net` 等家宽规则并**揪出残留的旧企业客户 PTR 域名**；对默认不设 PTR 的美国 Verizon `AS701` 与韩国世宗 `AS9848` 明确标注为正常预期，避免误判。
5. **真实 RFC 1928 SOCKS5 `UDP ASSOCIATE` 实测（`--udp`）**：真实发起 `CMD=0x03` 握手并通过返回的中继端口发送 DNS-over-UDP 数据包，验证 UDP 到底通不通并输出毫秒级 RTT。

---

## 快速开始

需要 **Node.js >= 20.0.0**（零第三方运行时依赖）。

```bash
git clone https://github.com/nanoip-org/native-isp-proxy-verifier.git
cd native-isp-proxy-verifier
npm install
npm run build

# 1. 免代理直接实测三个代表性原生运营商 IP（台湾 HiNet / 美国 Verizon / 韩国世宗）
node dist/cli.js 1.34.0.10 63.112.0.1 203.227.0.20

# 2. 实测一条 SOCKS5 静态 ISP 代理 + 真实 UDP 校验 + 断言目标国家与 ASN
node dist/cli.js socks5://user:pass@203.0.113.10:1080 \
  --udp \
  --expect-country TW \
  --expect-asn 3462 \
  --strict

# 3. 批量验货 AdsPower / 控制台导出的代理列表（支持 host:port:user:pass），导出 Markdown 或 CSV 报告
node dist/cli.js --file examples/proxies.example.txt --concurrency 5 --format markdown --output audit.md
node dist/cli.js --file examples/proxies.example.txt --format csv --output audit.csv
```

> 所有输出（终端 / JSON / CSV / Markdown）都会自动脱敏密码为 `user:***@host:port`，避免团队分享报告时泄露代理凭据。需要把混杂代理列表本地转换为 AdsPower、Dolphin Anty 或比特浏览器格式，可使用 100% 纯前端运行的[代理格式转换器](https://www.nanoip.net/zh/tools/proxy-format-converter)。

---

## 判定结论说明

| 结论标签 | 含义 |
| --- | --- |
| `NATIVE_CARRIER` | RIR 登记国、BGP 宣告 ASN 与地理定位三层一致，且命中内置主流本土宽带/固网运营商指纹库。 |
| `NATIVE_OTHER` | RIR 登记国与地理定位一致且非已知云主机商（尚未收录进主推运营商列表的地方 ISP）。 |
| `BROADCAST_IP` | 跨国广播 IP：RIR 原始注册国家与地理定位国家不一致。 |
| `HOSTING_ASN` | 已知云厂商或托管机房 ASN（如 AWS、GCP、DigitalOcean、Hetzner、OVH、Vultr、M247 等）。 |
| `PROXY_ERROR` | 代理连接超时、407/SOCKS5 鉴权失败或 TLS 隧道建立失败。 |

---

## 内置主流原生运营商指纹参考

[`src/data/carriers.ts`](src/data/carriers.ts) 已收录 25+ 全球主流固网/宽带运营商，其中核心实测参考如下：

| 地区 | 运营商 | ASN | 权威注册机构 | rDNS / 定位特征 | 详细核验参考 |
| --- | --- | --- | --- | --- | --- |
| 中国台湾（TW） | 中华电信（`HiNet`） | `AS3462` | TWNIC / APNIC（`HINET-NET`） | `*.hinet-ip.hinet.net`（自动排查残留企业 PTR） | [中华电信 AS3462 指南](https://www.nanoip.net/zh/blog/chunghwa-isp-proxy-vs-vps) |
| 美国（US） | AT&T（`Fiber / U-verse`） | `AS7018` | ARIN（`SBCIS-SBIS`，`108.192.0.0/10`） | `*.lightspeed.<pop>.sbcglobal.net`（FCrDNS、双 ISP、加州尔湾） | [美国 AT&T AS7018 指南](https://www.nanoip.net/zh/blog/att-as7018-isp-proxy) |
| 美国（US） | Verizon Business / Fios | `AS701` | ARIN（`UUNET63`） | 静态 ISP 默认无 PTR 属正常；常定位弗吉尼亚阿什本 | [美国 Verizon AS701 指南](https://www.nanoip.net/zh/blog/verizon-as701-isp-proxy) |
| 韩国（KR） | 世宗网络（`Sejong Networks`） | `AS9848` | KRNIC / APNIC（`SEJONG NETWORKS`） | 默认无 PTR 属正常；定位首尔（非世宗市） | [韩国世宗 AS9848 指南](https://www.nanoip.net/zh/blog/sejong-as9848-isp-proxy) |
| 日本（JP） | Internet Initiative Japan（`IIJ`） | `AS2497` | JPNIC / APNIC（原生 `61.124.x.x`） | 默认无 PTR 属正常；东京双 ISP、非 Anycast | [日本东京 IIJ AS2497 指南](https://www.nanoip.net/zh/blog/iij-as2497-japan-isp-proxy) |
| 巴西（BR） | ML Telecom | `AS10704` | Registro.br / LACNIC（`200.234.128.0/18`） | 默认无 PTR 属正常；里约热内卢直分原生段 | [巴西 ML Telecom AS10704 指南](https://www.nanoip.net/zh/blog/ml-telecom-as10704-brazil-isp-proxy) |
| 韩国（KR） | KT / SK Broadband / LG U+ | `AS4766` / `AS9318` / `AS3786` | KRNIC / APNIC | 普遍无 PTR | — |
| 美国（US） | Comcast / Charter / Cox | `AS7922` / `AS20115` / `AS22773` | ARIN | 家宽规律 PTR | — |
| 日本（JP） | NTT（OCN）/ KDDI / SoftBank | `AS4713` / `AS2516` / `AS17676` | JPNIC / APNIC | 家宽规律 PTR | — |

---

## 技术方法论与维护方

本工具实现了我们在 **[原生运营商静态 ISP 四层实测核验研究](https://www.nanoip.net/zh/blog/native-carrier-isp-verification-study)** 中公开的可复现验货流程。

本项目以 MIT 协议开源，由 **[NanoIP](https://www.nanoip.net/zh)**（运营商级原生代理基础设施服务商，提供 100% 独享[原生静态 ISP 代理](https://www.nanoip.net/zh/products/isp)及全球住宅与 4G/5G 移动 IP）团队维护。欢迎提交 PR 补充更多地区的原生宽带运营商指纹。

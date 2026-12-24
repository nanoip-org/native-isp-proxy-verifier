# native-isp-proxy-verifier（原生 ISP 代理四維驗貨工具）

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [한국어](README.ko.md) · [四大電信商實測基準 (BENCHMARK.md)](BENCHMARK.md)

**零執行期相依套件的 Node.js / TypeScript 開源 CLI 工具：一鍵核驗任意靜態 ISP／靜態住宅代理的真實原生電信商歸屬、廣播 IP 辨識、rDNS 純淨度與真實 RFC 1928 SOCKS5 UDP 轉發能力。**

選購靜態 ISP 代理時，切勿只憑國旗圖示或黑箱分數做判斷。本工具支援透過代理出口或直接輸入 IP，自動交叉核驗 **4 + 1 層權威網路資料**：

1. **即時出口 IP 與地理定位**：原生支援 HTTP(S) `CONNECT` 與 SOCKS5（遠端 DNS），確認真實出口 IP、國別、城市與 ASN 組織。
2. **權威 RIR RDAP 登記查詢（原生 IP vs 廣播 IP 自動判定）**：純 HTTPS JSON 呼叫 `rdap.org`（TWNIC/APNIC、ARIN、KRNIC、RIPE、LACNIC、AFRINIC），跨平台免安裝系統 `whois`。當原始登記國與地理定位國衝突時自動標示 `BROADCAST_IP`。
3. **BGP 源路由宣告核驗**：透過 RIPEstat 核對宣告 ASN 與前綴，自動標記偽裝成家寬的雲端／主機託管商段（`HOSTING_ASN`）。
4. **反向解析（rDNS / PTR）純淨度檢查**：辨識中華電信 HiNet `*.hinet-ip.hinet.net` 並**標出殘留的舊企業客戶 PTR**；針對 Verizon `AS701` 與世宗 `AS9848` 等預設無 PTR 的靜態 ISP 網段標註為正常預期，避免誤判。
5. **真實 RFC 1928 SOCKS5 `UDP ASSOCIATE` 實測（`--udp`）**：實際發送 `CMD=0x03` 握手與 DNS-over-UDP 封包，驗證 UDP 是否真正可用並回報往返延遲（ms）。

---

## 快速上手（需 Node.js >= 20）

```bash
git clone https://github.com/nanoip-org/native-isp-proxy-verifier.git
cd native-isp-proxy-verifier
npm install
npm run build

# 1. 免代理直接檢驗三組代表性原生電信商 IP（台灣 HiNet / 美國 Verizon / 韓國世宗）
node dist/cli.js 1.34.0.10 63.112.0.1 203.227.0.20

# 2. 實測 SOCKS5 靜態 ISP 代理 + 真實 UDP 驗證 + 檢查目標國與 ASN
node dist/cli.js socks5://user:pass@203.0.113.10:1080 \
  --udp \
  --expect-country TW \
  --expect-asn 3462 \
  --strict

# 3. 批次驗貨 AdsPower 代理清單並匯出 Markdown / CSV 報告（密碼自動遮罩）
node dist/cli.js --file examples/proxies.example.txt --concurrency 5 --format markdown --output audit.md
```

---

## 核心原生電信商指紋參考

| 地區 | 電信商 | ASN | 權威註冊庫 | rDNS / 定位特性 | 深入核驗指南 |
| --- | --- | --- | --- | --- | --- |
| 台灣（TW） | 中華電信（`HiNet`） | `AS3462` | TWNIC / APNIC（`HINET-NET`） | `*.hinet-ip.hinet.net`（篩查殘留企業 PTR） | [中華電信 AS3462 指南](https://www.nanoip.net/zh-TW/blog/chunghwa-isp-proxy-vs-vps) |
| 美國（US） | AT&T（`Fiber / U-verse`） | `AS7018` | ARIN（`SBCIS-SBIS`，`108.192.0.0/10`） | `*.lightspeed.<pop>.sbcglobal.net`（FCrDNS、雙 ISP、加州爾灣） | [美國 AT&T AS7018 指南](https://www.nanoip.net/zh-TW/blog/att-as7018-isp-proxy) |
| 美國（US） | Verizon Business / Fios | `AS701` | ARIN（`UUNET63`） | 靜態 ISP 預設無 PTR 屬正常；常定位維吉尼亞阿什本 | [美國 Verizon AS701 指南](https://www.nanoip.net/zh-TW/blog/verizon-as701-isp-proxy) |
| 韓國（KR） | 世宗網路（`Sejong Networks`） | `AS9848` | KRNIC / APNIC（`SEJONG NETWORKS`） | 預設無 PTR 屬正常；定位首爾（非世宗市） | [韓國世宗 AS9848 指南](https://www.nanoip.net/zh-TW/blog/sejong-as9848-isp-proxy) |
| 日本（JP） | Internet Initiative Japan（`IIJ`） | `AS2497` | JPNIC / APNIC（原生 `61.124.x.x`） | 預設無 PTR 屬正常；東京雙 ISP、非 Anycast | [日本東京 IIJ AS2497 指南](https://www.nanoip.net/zh-TW/blog/iij-as2497-japan-isp-proxy) |

---

## 方法論與維護團隊

本工具依據 **[原生電信商靜態 ISP 四層實測核驗研究](https://www.nanoip.net/zh-TW/blog/native-carrier-isp-verification-study)** 的公開檢核流程打造，採 MIT 授權開源，由 **[NanoIP](https://www.nanoip.net/zh-TW)**（專注電信級原生獨享[靜態 ISP 代理](https://www.nanoip.net/zh-TW/products/isp)、住宅與 4G/5G 行動 IP 的基礎設施服務商）維護。

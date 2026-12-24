# native-isp-proxy-verifier

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [한국어](README.ko.md) · [4-Carrier Benchmarks](BENCHMARK.md)

**Zero-dependency Node.js / TypeScript CLI & library to independently audit static ISP and residential proxies across 4 authoritative network layers + real RFC 1928 SOCKS5 UDP relay.**

Stop trusting country flags or black-box fraud scores when evaluating static ISP proxies. `native-isp-proxy-verifier` inspects the live exit IP through your proxy (or audits raw IPs directly) and cross-checks:

1. **Live Exit IP & Geolocation** — Connects over HTTP(S) `CONNECT` or SOCKS5 (`socks5h` remote DNS) to confirm the real exit IP, country, city, and org/ASN.
2. **Authoritative RIR RDAP Registry** — Pure HTTPS RDAP (`rdap.org` → APNIC/TWNIC, ARIN, KRNIC, RIPE, LACNIC, AFRINIC) with zero external `whois` binary required. Detects **Native IP** vs **Broadcast IP** automatically when registry country disagrees with geolocation.
3. **BGP Origin Route & Prefix** — Confirms the announcing Autonomous System Number (ASN) and live prefix via RIPEstat. Flags known cloud/datacenter ASNs (`HOSTING_ASN`).
4. **Reverse DNS (PTR) Hygiene** — Classifies consumer broadband PTR patterns (e.g. `*.hinet-ip.hinet.net`), flags legacy third-party corporate hostnames left on broadband blocks, and avoids false alarms when unset PTR is expected (e.g. dedicated Verizon `AS701` & Sejong `AS9848` allocations).
5. **Real RFC 1928 SOCKS5 `UDP ASSOCIATE` (`--udp`)** — Performs an actual `CMD=0x03` handshake and relays a live DNS-over-UDP probe to verify whether UDP forwarding truly works (and measures UDP RTT in milliseconds).

---

## Key Features

- **Zero runtime dependencies** (`dependencies: {}`) — uses only Node.js 20+ built-in `fetch`, `net`, `tls`, `dgram`, and `dns/promises`.
- **Works with any proxy vendor or raw IPs** — accepts `http://`, `https://`, `socks5://`, `socks5h://`, AdsPower/dashboard `host:port:user:pass`, or direct IPv4/IPv6 addresses.
- **Batch auditing & CI-ready reports** — audit 10–500 proxies from a file with bounded concurrency (`-c`), export clean **Table / JSON / CSV / Markdown** reports, and enforce pass/fail exit codes (`--strict`).
- **Automatic credential redaction** — proxy passwords are always masked (`user:***@host:port`) in terminal, JSON, CSV, and Markdown output.

---

## Quick Start

Requires **Node.js >= 20.0.0**.

```bash
# Clone & build locally
git clone https://github.com/nanoip-org/native-isp-proxy-verifier.git
cd native-isp-proxy-verifier
npm install
npm run build

# 1. Direct IP audit (no proxy credentials needed — try Taiwan HiNet, US Verizon, Korea Sejong)
node dist/cli.js 1.34.0.10 63.112.0.1 203.227.0.20

# 2. Live SOCKS5 proxy audit + real RFC 1928 UDP ASSOCIATE check + strict ASN assertion
node dist/cli.js socks5://user:pass@203.0.113.10:1080 \
  --udp \
  --expect-country TW \
  --expect-asn 3462 \
  --strict

# 3. Batch audit AdsPower/dashboard proxy list & export Markdown or CSV report
node dist/cli.js --file examples/proxies.example.txt --concurrency 5 --format markdown --output audit.md
node dist/cli.js --file examples/proxies.example.txt --format csv --output audit.csv
```

> If published to npm or linked globally (`npm link`), run directly via `npx native-isp-proxy-verifier`, `native-isp-audit`, or `isp-proxy-audit`. Need to normalize mixed proxy lists (`host:port:user:pass`, URLs, CSV) for AdsPower, Dolphin Anty, or BitBrowser? Use our 100% client-side [Proxy Format Converter](https://www.nanoip.net/tools/proxy-format-converter).

### Example Output (Single Target)

```text
Target:   1.34.0.10
Exit IP:  1.34.0.10 (118ms via ipinfo.io)
Verdict:  PASS · NATIVE_CARRIER

4-Layer Audit Breakdown
  1. Exit Geo & Org : Taipei, Taipei City, TW | AS3462 Data Communication Business Group
  2. RIR RDAP       : TWNIC / APNIC | Country: TW | Net: HINET-NET | Org: Chunghwa Telecom Co., Ltd. (1.34.0.0/16)
  3. BGP Origin     : AS3462 (HINET-AS Data Communication Business Group) · 1.34.0.0/16
  4. rDNS Hygiene   : 1-34-0-10.hinet-ip.hinet.net [BROADBAND_MATCH]
  5. SOCKS5 UDP     : SKIPPED — Skipped (direct IP mode — pass a SOCKS5 proxy to test UDP ASSOCIATE).

Matched Carrier: Chunghwa Telecom (Data Communication Business Group) (HiNet, AS3462, TW)
```

---

## Verdict Taxonomy

| Verdict | Meaning |
| --- | --- |
| `NATIVE_CARRIER` | RIR RDAP country, BGP origin ASN, and geolocation agree and match a verified broadband/wireline carrier ASN. |
| `NATIVE_OTHER` | RIR RDAP country and geolocation agree on a non-hosting ASN not yet in the curated Tier-1 list. |
| `BROADCAST_IP` | RIR registration country differs from geolocation country (e.g., an ARIN US block announced/geolocated in Taiwan or Korea). |
| `HOSTING_ASN` | BGP origin ASN belongs to a known cloud/datacenter provider (AWS, GCP, DigitalOcean, Hetzner, OVH, Vultr, M247, etc.). |
| `PROXY_ERROR` | Proxy connection, authentication (`407` / SOCKS5 auth), or TLS tunnel failed. |
| `INCONCLUSIVE` | One or more external lookup layers failed or timed out. |

---

## Reference Native Broadband Carrier Fingerprints

Curated carrier rules in [`src/data/carriers.ts`](src/data/carriers.ts) cover 25+ major wireline broadband carriers worldwide. Highlights from our empirical verification methodology:

| Market | Carrier | ASN | RIR Registry | Expected rDNS / PTR | Verification Reference |
| --- | --- | --- | --- | --- | --- |
| Taiwan (TW) | Chunghwa Telecom (`HiNet`) | `AS3462` | TWNIC / APNIC (`HINET-NET`) | `*.hinet-ip.hinet.net` (flag stale corporate PTR) | [Chunghwa AS3462 Guide](https://www.nanoip.net/blog/chunghwa-telecom) |
| United States (US) | AT&T (`Fiber / U-verse`) | `AS7018` | ARIN (`SBCIS-SBIS`, `108.192.0.0/10`) | `*.lightspeed.<pop>.sbcglobal.net` (FCrDNS, Dual-ISP) | [AT&T AS7018 Audit Guide](https://www.nanoip.net/blog/att-as7018-isp-proxy) |
| United States (US) | Verizon Business / Fios | `AS701` | ARIN (`UUNET63`) | Unset PTR expected on static ISP; Ashburn, VA default geo | [Verizon AS701 Audit Guide](https://www.nanoip.net/blog/verizon-as701-isp-proxy) |
| South Korea (KR) | Sejong Networks (`Sejong Telecom`) | `AS9848` | KRNIC / APNIC (`SEJONG NETWORKS`) | Unset PTR expected; Seoul geo (not Sejong City) | [Sejong AS9848 Audit Guide](https://www.nanoip.net/blog/sejong-as9848-isp-proxy) |
| Japan (JP) | Internet Initiative Japan (`IIJ`) | `AS2497` | JPNIC / APNIC (native JP `61.124.x.x`) | Unset PTR expected; Tokyo Dual-ISP, non-anycast | [Tokyo IIJ AS2497 Audit Guide](https://www.nanoip.net/blog/iij-as2497-japan-isp-proxy) |
| Brazil (BR) | ML Telecom | `AS10704` | Registro.br / LACNIC (`200.234.128.0/18`) | Unset PTR expected; Rio de Janeiro native allocation | [ML Telecom AS10704 Audit Guide](https://www.nanoip.net/blog/ml-telecom-as10704-brazil-isp-proxy) |
| South Korea (KR) | KT / SK Broadband / LG U+ | `AS4766` / `AS9318` / `AS3786` | KRNIC / APNIC | Unset PTR common | — |
| United States (US) | Comcast / Charter / Cox | `AS7922` / `AS20115` / `AS22773` | ARIN | Carrier broadband PTR | — |
| Japan (JP) | NTT (OCN) / KDDI / SoftBank | `AS4713` / `AS2516` / `AS17676` | JPNIC / APNIC | Carrier broadband PTR | — |
| Europe (GB/DE/FR) | BT / Deutsche Telekom / Orange | `AS2856` / `AS3320` / `AS3215` | RIPE | Carrier broadband PTR | — |

Pull requests expanding [`src/data/carriers.ts`](src/data/carriers.ts) with additional verified local ISPs are welcome.

---

## Programmatic TypeScript API

```ts
import { auditTarget, verifySocks5Udp } from 'native-isp-proxy-verifier';

const report = await auditTarget('socks5://user:pass@203.0.113.10:1080', {
  checkUdp: true,
  expectedCountry: 'US',
  expectedAsn: 701,
});

console.log(report.verdict, report.exitIp, report.udp.status);
```

---

## Development & Tests

Includes offline unit tests and an end-to-end loopback RFC 1928 SOCKS5 TCP + UDP mock relay test suite using Node's native test runner:

```bash
npm run typecheck
npm test
```

---

## Methodology & Maintainer

This verifier implements the open four-layer audit pipeline published in the **[Native Carrier Static ISP Verification Study](https://www.nanoip.net/blog/native-carrier-isp-verification-study)** (covering Taiwan Chunghwa Telecom `AS3462`, US AT&T `AS7018`, US Verizon `AS701`, South Korea Sejong Networks `AS9848`, Japan Tokyo IIJ `AS2497`, and Brazil ML Telecom `AS10704`). See **[BENCHMARK.md](BENCHMARK.md)** for the full anonymized verification matrix.

Maintained as an open-source MIT project by **[NanoIP](https://www.nanoip.net)** — a carrier-grade native proxy infrastructure provider offering 100% dedicated [static ISP proxies](https://www.nanoip.net/products/isp) alongside global residential and 4G/5G mobile IPs.

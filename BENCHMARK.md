# Anonymized 4-Carrier Native Static ISP Verification Baselines

This document records reproducible, anonymized verification outputs across four major regional broadband and fixed-line carriers audited with `native-isp-proxy-verifier` between November and December 2026. Customer exit IPs are masked to `/16` or omitted for tenant privacy; every check can be reproduced independently against any provisioned static ISP IP.

## 4-Carrier Verification Matrix

| Market | Carrier | BGP Origin ASN | `ipinfo.io` Organization | Authoritative RIR | Verified City | rDNS (PTR) | Native / Allocation Notes | SOCKS5 UDP (`RFC 1928`) |
| --- | --- | --- | --- | --- | --- | --- | --- | :---: |
| **Taiwan (TW)** | Chunghwa Telecom (`HiNet`) | `AS3462` | `AS3462 Data Communication Business Group` | TWNIC / APNIC (`TW`) | Taipei, TW | `...hinet-ip.hinet.net` | `HINET-NET`, `assigned to ADSL/FTTx users` | PASS |
| **United States (US)** | Verizon (`Fios / UUNET`) | `AS701` | `AS701 Verizon Business` | ARIN (`US`) | Ashburn, VA, US | Unset (expected) | `UUNET63` direct allocation to `Verizon Business` | PASS |
| **South Korea (KR)** | Sejong Networks (`Sejong Telecom`) | `AS9848` | `AS9848 SEJONG NETWORKS` | KRNIC / APNIC (`KR`) | Seoul, KR | Unset (expected) | Fixed-line subsidiary spun off Apr 2024 (Seoul geo, not Sejong City) | PASS |
| **Japan (JP)** | Internet Initiative Japan (`IIJ`) | `AS2497` | `AS2497 Internet Initiative Japan Inc.` | APNIC / JPNIC (`JP`) | Tokyo, JP (`Asia/Tokyo`) | Unset (expected) | Native `61.124.x.x`, Dual-ISP (`ASN: ISP` + `Org: ISP`), Non-Anycast, Grade A purity (89/100, 24/24 fit) | PASS |

## Key Field Observations

1. **Brand names rarely match `ipinfo.io` verbatim.** Chunghwa Telecom displays `Data Communication Business Group` (check `HINET-NET` in APNIC/TWNIC RDAP); Verizon consolidates mobile, Fios, and Frontier under `Verizon Business` (verify `AS701` + `UUNET63` in ARIN); Sejong Telecom displays `SEJONG NETWORKS` after its April 2024 spin-off.
2. **Unset PTR is normal on dedicated carrier static ISP ranges.** Verizon (`AS701`), Sejong (`AS9848`), and Tokyo IIJ (`AS2497`) dedicated allocations leave reverse DNS unset while remaining 100% native across RIR RDAP and BGP origin. Conversely, legacy HiNet broadband ranges carry `*.hinet-ip.hinet.net` and should be screened for stale third-party corporate PTRs.
3. **Dual-ISP classification matters in Japan.** Verified Tokyo `AS2497` (IIJ) space classifies as **ISP on both ASN and Organization layers** with `Anycast: No`, avoiding the hosting flags common in cheaper broadcast Japan pools.

## Reproducible Verification Commands

```bash
# Single proxy audit (4 network layers + real RFC 1928 SOCKS5 UDP ASSOCIATE)
node dist/cli.js socks5://USER:PASS@HOST:PORT --udp

# Batch audit an AdsPower / BitBrowser proxy list and export Markdown
node dist/cli.js --file examples/proxies.example.txt --concurrency 5 --format markdown --output audit.md
```

## Reference Guides & Companion Tools

- **Full 4-Carrier Verification Study:** https://www.nanoip.net/blog/native-carrier-isp-verification-study
- **Japan Tokyo IIJ (`AS2497`) Audit Guide:** https://www.nanoip.net/blog/iij-as2497-japan-isp-proxy
- **Taiwan Chunghwa Telecom (`AS3462`) Guide:** https://www.nanoip.net/blog/chunghwa-isp-proxy-vs-vps
- **US Verizon (`AS701`) Audit Guide:** https://www.nanoip.net/blog/verizon-as701-isp-proxy
- **South Korea Sejong (`AS9848`) Audit Guide:** https://www.nanoip.net/blog/sejong-as9848-isp-proxy
- **Client-Side Proxy Format Converter (7 locales, zero uploads):** https://www.nanoip.net/tools/proxy-format-converter

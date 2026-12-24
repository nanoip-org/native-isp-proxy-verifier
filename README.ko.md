# native-isp-proxy-verifier (네이티브 ISP 프록시 4계층 검증 CLI)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [한국어](README.ko.md) · [4개국 실측 벤치마크 (BENCHMARK.md)](BENCHMARK.md)

**외부 런타임 의존성이 없는 Node.js / TypeScript 오픈소스 CLI 도구: 고정 ISP·주거용 프록시의 실제 통신사 원산지(KRNIC/APNIC/ARIN RDAP), BGP 경로, rDNS 위생 상태, 실제 RFC 1928 SOCKS5 UDP 중계 여부를 한 번에 검증합니다.**

### 핵심 검증 계층
1. **실제 출구 IP·위치 조회**: HTTP(S) `CONNECT` 및 SOCKS5(`socks5h` 원격 DNS) 터널을 통해 실제 출구 IP·국가·도시·조직을 확인합니다.
2. **공식 RIR RDAP 원산지 검증(네이티브 vs 브로드캐스트 자동 판별)**: 외부 `whois` 바이너리 없이 순수 HTTPS RDAP로 KRNIC/APNIC·ARIN·RIPE 등록 국가와 조직명을 확인해 해외 브로드캐스트 대역(`BROADCAST_IP`)을 잡아냅니다.
3. **BGP 원점 ASN 및 프리픽스 검증**: RIPEstat API로 실제 경로 공지 ASN을 확인하고, 일반 클라우드·호스팅 대역(`HOSTING_ASN`)을 자동 경고합니다.
4. **역방향 DNS(rDNS / PTR) 점검**: HiNet(`*.hinet-ip.hinet.net`) 등 광대역 패턴과 잔류 기업 호스트명을 식별하며, 세종네트웍스(`AS9848`)·Verizon(`AS701`)처럼 PTR 미설정이 정상인 대역은 오탐 없이 안내합니다.
5. **실제 RFC 1928 SOCKS5 `UDP ASSOCIATE` 검증(`--udp`)**: 실제 `CMD=0x03` 핸드셰이크와 DNS-over-UDP 패킷을 중계해 UDP 지원 여부와 응답 시간(ms)을 측정합니다.

### 빠른 시작 (Node.js >= 20)

```bash
git clone https://github.com/nanoip-org/native-isp-proxy-verifier.git
cd native-isp-proxy-verifier
npm install
npm run build

# 1. 프록시 계정 없이 한국 세종(AS9848)·대만 HiNet(AS3462)·미국 Verizon(AS701) 표본 직접 조회
node dist/cli.js 203.227.0.20 1.34.0.10 63.112.0.1

# 2. SOCKS5 고정 ISP 프록시 + 실제 UDP + ASN 단언 검증
node dist/cli.js socks5://user:pass@203.0.113.10:1080 \
  --udp \
  --expect-country KR \
  --expect-asn 9848 \
  --strict

# 3. AdsPower 프록시 목록 일괄 검증 및 Markdown/CSV 내보내기 (비밀번호 자동 마스킹)
node dist/cli.js --file examples/proxies.example.txt --concurrency 5 --format markdown --output audit.md
```

### 주요 통신사 기준값 참고

| 국가 | 통신사 | ASN | 등록 기관 | 비고 | 검증 가이드 |
| --- | --- | --- | --- | --- | --- |
| 한국 (KR) | 세종네트웍스 (`Sejong Telecom`) | `AS9848` | KRNIC / APNIC (`SEJONG NETWORKS`) | 서울 위치(세종시 아님), PTR 없음이 정상 | [세종 AS9848 가이드](https://www.nanoip.net/ko/blog/sejong-as9848-isp-proxy) |
| 대만 (TW) | 중화전신 (`HiNet`) | `AS3462` | TWNIC / APNIC (`HINET-NET`) | `*.hinet-ip.hinet.net` 패턴 확인 | [중화전신 AS3462 가이드](https://www.nanoip.net/ko/blog/chunghwa-isp-proxy-vs-vps) |
| 미국 (US) | AT&T (`Fiber / U-verse`) | `AS7018` | ARIN (`SBCIS-SBIS`, `108.192.0.0/10`) | 캘리포니아 어바인 듀얼 ISP·`*.lightspeed.<pop>.sbcglobal.net` FCrDNS | [AT&T AS7018 가이드](https://www.nanoip.net/ko/blog/att-as7018-isp-proxy) |
| 미국 (US) | Verizon Business / Fios | `AS701` | ARIN (`UUNET63`) | 애슈번 기본 위치, PTR 없음이 정상 | [Verizon AS701 가이드](https://www.nanoip.net/ko/blog/verizon-as701-isp-proxy) |
| 일본 (JP) | Internet Initiative Japan (`IIJ`) | `AS2497` | JPNIC / APNIC (`61.124.x.x`) | 도쿄 듀얼 ISP·비 애니캐스트, PTR 없음이 정상 | [도쿄 IIJ AS2497 가이드](https://www.nanoip.net/ko/blog/iij-as2497-japan-isp-proxy) |

---

본 프로젝트는 **[4개국 네이티브 통신사 고정 ISP 실측 검증 연구](https://www.nanoip.net/ko/blog/native-carrier-isp-verification-study)** 기준을 구현한 MIT 오픈소스 도구이며, 통신사급 전용 [고정 ISP 프록시](https://www.nanoip.net/ko/products/isp) 인프라 제공업체 **[NanoIP](https://www.nanoip.net/ko)**에서 유지 관리합니다.

#!/usr/bin/env node
import fs from 'node:fs/promises';
import process from 'node:process';
import { auditBatch } from './core/audit.js';
import { parseTarget, parseTargetList } from './core/parseTarget.js';
import { formatCsv } from './formatters/csv.js';
import { formatMarkdown } from './formatters/markdown.js';
import { formatSummaryTable } from './formatters/table.js';
import type { AuditReport, ParsedTarget, ProxyProtocol } from './types.js';

const VERSION = '1.0.0';

type OutputFormat = 'table' | 'json' | 'csv' | 'markdown';

interface CliArgs {
  targets: string[];
  file?: string;
  format: OutputFormat;
  output?: string;
  protocol: ProxyProtocol;
  checkUdp: boolean;
  expectedCountry?: string;
  expectedAsn?: number;
  concurrency: number;
  timeoutMs: number;
  ipinfoToken?: string;
  noColor: boolean;
  strict: boolean;
  help: boolean;
  version: boolean;
}

const HELP_TEXT = `native-isp-audit v${VERSION} — 4-layer native carrier ISP & residential proxy verifier

Usage:
  native-isp-audit <ip-or-proxy...> [options]
  native-isp-audit --file proxies.txt [options]

Target formats:
  1.34.0.10                              Direct IP audit (RDAP + BGP + Geo + rDNS)
  http://user:pass@host:port             HTTP/HTTPS proxy live exit audit
  socks5://user:pass@host:port           SOCKS5 proxy live exit + optional UDP audit
  host:port:user:pass                    AdsPower / dashboard colon format

Options:
  -f, --file <path>            Batch audit targets from a text file (one per line)
  -p, --protocol <proto>       Default protocol for host:port:user:pass (http|https|socks5, default: http)
  --udp                        Test real RFC 1928 SOCKS5 UDP ASSOCIATE + DNS-over-UDP relay
  --expect-country <ISO2>      Assert expected 2-letter country code (e.g. TW, US, KR)
  --expect-asn <ASN>           Assert expected BGP origin ASN (e.g. 3462, AS701, 9848)
  --format <fmt>               Output format: table | json | csv | markdown (default: table)
  -o, --output <path>          Write report output to a file instead of stdout
  -c, --concurrency <n>        Concurrent targets in batch mode (1-20, default: 4)
  --timeout <ms>               Per-check network timeout in ms (default: 12000)
  --ipinfo-token <token>       Optional ipinfo.io token (or set IPINFO_TOKEN env var)
  --strict                     Exit with status 2 if any target fails native/UDP/expectation checks
  --no-color                   Disable ANSI terminal colors
  -v, --version                Print version
  -h, --help                   Show this help message

Examples:
  native-isp-audit 1.34.0.10 63.112.0.1 203.227.0.20
  native-isp-audit socks5://user:pass@203.0.113.10:1080 --udp --expect-asn 3462 --expect-country TW
  native-isp-audit --file examples/proxies.example.txt --format markdown --output audit.md
`;

function parseAsnFlag(raw: string): number {
  const cleaned = raw.trim().replace(/^AS/i, '');
  if (!/^\d+$/.test(cleaned)) {
    throw new Error(`Invalid ASN "${raw}". Expected a number such as 3462 or AS701.`);
  }
  return Number(cleaned);
}

function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    targets: [],
    format: 'table',
    protocol: 'http',
    checkUdp: false,
    concurrency: 4,
    timeoutMs: 12000,
    ipinfoToken: process.env.IPINFO_TOKEN,
    noColor: Boolean(process.env.NO_COLOR) || !process.stdout.isTTY,
    strict: false,
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      args.help = true;
    } else if (arg === '-v' || arg === '--version') {
      args.version = true;
    } else if (arg === '--udp') {
      args.checkUdp = true;
    } else if (arg === '--strict') {
      args.strict = true;
    } else if (arg === '--no-color') {
      args.noColor = true;
    } else if (arg === '-f' || arg === '--file') {
      args.file = argv[++i];
    } else if (arg === '-o' || arg === '--output') {
      args.output = argv[++i];
    } else if (arg === '-p' || arg === '--protocol') {
      const val = (argv[++i] ?? '').toLowerCase();
      if (val !== 'http' && val !== 'https' && val !== 'socks5') {
        throw new Error(`Invalid --protocol "${val}". Use http, https, or socks5.`);
      }
      args.protocol = val;
    } else if (arg === '--format') {
      const val = (argv[++i] ?? '').toLowerCase();
      if (val !== 'table' && val !== 'json' && val !== 'csv' && val !== 'markdown' && val !== 'md') {
        throw new Error(`Invalid --format "${val}". Use table, json, csv, or markdown.`);
      }
      args.format = val === 'md' ? 'markdown' : (val as OutputFormat);
    } else if (arg === '--expect-country') {
      const val = (argv[++i] ?? '').trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(val)) {
        throw new Error(`Invalid --expect-country "${val}". Expected a 2-letter ISO code like TW, US, or KR.`);
      }
      args.expectedCountry = val;
    } else if (arg === '--expect-asn') {
      args.expectedAsn = parseAsnFlag(argv[++i] ?? '');
    } else if (arg === '-c' || arg === '--concurrency') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1 || n > 20) {
        throw new Error('Invalid --concurrency value. Use an integer between 1 and 20.');
      }
      args.concurrency = n;
    } else if (arg === '--timeout') {
      const ms = Number(argv[++i]);
      if (!Number.isFinite(ms) || ms < 1000) {
        throw new Error('Invalid --timeout value. Use milliseconds >= 1000.');
      }
      args.timeoutMs = ms;
    } else if (arg === '--ipinfo-token') {
      args.ipinfoToken = argv[++i];
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option "${arg}". Run with --help to see supported flags.`);
    } else {
      args.targets.push(arg);
    }
  }

  return args;
}

function hasStrictFailure(reports: AuditReport[], checkUdp: boolean): boolean {
  return reports.some((r) => {
    if (r.verdict === 'BROADCAST_IP' || r.verdict === 'HOSTING_ASN' || r.verdict === 'PROXY_ERROR' || r.verdict === 'INCONCLUSIVE') {
      return true;
    }
    if (r.expectedCountryMatch === false || r.expectedAsnMatch === false) {
      return true;
    }
    if (checkUdp && r.kind === 'proxy' && r.udp.status !== 'UDP_SUPPORTED') {
      return true;
    }
    return false;
  });
}

async function main() {
  let args: CliArgs;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  if (args.version) {
    console.log(VERSION);
    return;
  }

  if (args.help || (args.targets.length === 0 && !args.file)) {
    console.log(HELP_TEXT);
    return;
  }

  const parsedTargets: ParsedTarget[] = [];
  try {
    for (const raw of args.targets) {
      parsedTargets.push(parseTarget(raw, args.protocol));
    }
    if (args.file) {
      const fileContent = await fs.readFile(args.file, 'utf8');
      parsedTargets.push(...parseTargetList(fileContent, args.protocol));
    }
  } catch (err) {
    console.error(`Input error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  if (parsedTargets.length === 0) {
    console.error('No valid targets found to audit.');
    process.exit(1);
  }

  const showProgress = parsedTargets.length > 1 && !args.output && args.format === 'table' && process.stderr.isTTY;
  const reports = await auditBatch(parsedTargets, {
    concurrency: args.concurrency,
    timeoutMs: args.timeoutMs,
    checkUdp: args.checkUdp,
    expectedCountry: args.expectedCountry,
    expectedAsn: args.expectedAsn,
    ipinfoToken: args.ipinfoToken,
    onProgress: showProgress
      ? (done, total) => {
          process.stderr.write(`\rAuditing proxies: ${done}/${total}...`);
          if (done === total) process.stderr.write('\r' + ' '.repeat(35) + '\r');
        }
      : undefined,
  });

  let rendered: string;
  switch (args.format) {
    case 'json':
      rendered = `${JSON.stringify(reports, null, 2)}\n`;
      break;
    case 'csv':
      rendered = formatCsv(reports);
      break;
    case 'markdown':
      rendered = formatMarkdown(reports);
      break;
    default:
      rendered = `${formatSummaryTable(reports, !args.noColor && !args.output)}\n`;
      break;
  }

  if (args.output) {
    await fs.writeFile(args.output, rendered, 'utf8');
    console.error(`Wrote ${args.format} audit report (${reports.length} targets) to ${args.output}`);
  } else {
    process.stdout.write(rendered);
  }

  if (args.strict && hasStrictFailure(reports, args.checkUdp)) {
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

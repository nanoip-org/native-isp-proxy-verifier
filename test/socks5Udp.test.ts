import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import net from 'node:net';
import test from 'node:test';
import {
  buildDnsQueryPacket,
  decodeSocks5UdpPacket,
  encodeSocks5UdpPacket,
  verifySocks5Udp,
} from '../src/core/socks5Udp.js';

interface MockSocksOptions {
  requireAuth?: { user: string; pass: string };
  rejectUdpWithCode?: number;
}

async function startMockSocks5Server(opts: MockSocksOptions = {}) {
  const udpRelay = dgram.createSocket('udp4');
  await new Promise<void>((resolve) => udpRelay.bind(0, '127.0.0.1', resolve));
  const udpAddr = udpRelay.address();

  // Echo back a valid minimal DNS reply preserving the client's 2-byte transaction ID
  udpRelay.on('message', (msg, rinfo) => {
    const inner = decodeSocks5UdpPacket(msg);
    if (!inner || inner.length < 12) return;
    const dnsReply = Buffer.alloc(12);
    inner.copy(dnsReply, 0, 0, 2); // echo txId
    dnsReply.writeUInt16BE(0x8180, 2); // QR=1 (standard response), RD=1, RA=1
    const wrappedReply = encodeSocks5UdpPacket('1.1.1.1', 53, dnsReply);
    udpRelay.send(wrappedReply, rinfo.port, rinfo.address);
  });

  const tcpServer = net.createServer((socket) => {
    let stage: 'greeting' | 'auth' | 'command' = 'greeting';
    socket.on('data', (chunk) => {
      if (stage === 'greeting') {
        if (opts.requireAuth) {
          socket.write(Buffer.from([0x05, 0x02]));
          stage = 'auth';
        } else {
          socket.write(Buffer.from([0x05, 0x00]));
          stage = 'command';
        }
        return;
      }
      if (stage === 'auth') {
        const uLen = chunk[1];
        const user = chunk.subarray(2, 2 + uLen).toString('utf8');
        const pLen = chunk[2 + uLen];
        const pass = chunk.subarray(3 + uLen, 3 + uLen + pLen).toString('utf8');
        if (user === opts.requireAuth!.user && pass === opts.requireAuth!.pass) {
          socket.write(Buffer.from([0x01, 0x00]));
          stage = 'command';
        } else {
          socket.write(Buffer.from([0x01, 0x01]));
          socket.end();
        }
        return;
      }
      if (stage === 'command') {
        const cmd = chunk[1];
        if (cmd !== 0x03 || opts.rejectUdpWithCode) {
          const code = opts.rejectUdpWithCode ?? 0x07;
          socket.write(Buffer.from([0x05, code, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          return;
        }
        const portBuf = Buffer.alloc(2);
        portBuf.writeUInt16BE(udpAddr.port, 0);
        // Reply with 0.0.0.0 so we also test the common SOCKS5 0.0.0.0 -> control IP fallback
        socket.write(Buffer.concat([Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0]), portBuf]));
      }
    });
  });

  await new Promise<void>((resolve) => tcpServer.listen(0, '127.0.0.1', resolve));
  const tcpAddr = tcpServer.address() as net.AddressInfo;

  return {
    port: tcpAddr.port,
    close: async () => {
      await new Promise<void>((resolve) => tcpServer.close(() => resolve()));
      await new Promise<void>((resolve) => udpRelay.close(() => resolve()));
    },
  };
}

test('DNS query & SOCKS5 UDP packet framing roundtrip cleanly', () => {
  const { txId, packet } = buildDnsQueryPacket('example.com');
  assert.equal(packet[0], txId[0]);
  assert.equal(packet[1], txId[1]);
  const wrapped = encodeSocks5UdpPacket('1.1.1.1', 53, packet);
  const unwrapped = decodeSocks5UdpPacket(wrapped);
  assert.deepEqual(unwrapped, packet);
});

test('verifySocks5Udp succeeds end-to-end with authenticated RFC 1928 UDP relay', async () => {
  const server = await startMockSocks5Server({ requireAuth: { user: 'demo', pass: 'secret123' } });
  try {
    const res = await verifySocks5Udp(
      { protocol: 'socks5', host: '127.0.0.1', port: server.port, username: 'demo', password: 'secret123' },
      { timeoutMs: 3000 },
    );
    assert.equal(res.status, 'UDP_SUPPORTED');
    assert.equal(typeof res.rttMs, 'number');
    assert.ok(res.relayAddress?.startsWith('127.0.0.1:'));
  } finally {
    await server.close();
  }
});

test('verifySocks5Udp reports UDP_REJECTED when proxy disables CMD=0x03', async () => {
  const server = await startMockSocks5Server({ rejectUdpWithCode: 0x07 });
  try {
    const res = await verifySocks5Udp(
      { protocol: 'socks5', host: '127.0.0.1', port: server.port },
      { timeoutMs: 3000 },
    );
    assert.equal(res.status, 'UDP_REJECTED');
    assert.equal(res.replyCode, 0x07);
  } finally {
    await server.close();
  }
});

test('verifySocks5Udp reports UDP_AUTH_FAILED on wrong password', async () => {
  const server = await startMockSocks5Server({ requireAuth: { user: 'demo', pass: 'correct' } });
  try {
    const res = await verifySocks5Udp(
      { protocol: 'socks5', host: '127.0.0.1', port: server.port, username: 'demo', password: 'wrong' },
      { timeoutMs: 3000 },
    );
    assert.equal(res.status, 'UDP_AUTH_FAILED');
  } finally {
    await server.close();
  }
});

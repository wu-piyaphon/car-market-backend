import { BadRequestException } from '@nestjs/common';
import { lookup as dnsLookup } from 'dns';
import { lookup } from 'dns/promises';
import { BlockList, isIP, LookupFunction } from 'net';
import { Agent } from 'undici';

const privateRanges = new BlockList();
privateRanges.addSubnet('0.0.0.0', 8);
privateRanges.addSubnet('10.0.0.0', 8);
privateRanges.addSubnet('100.64.0.0', 10);
privateRanges.addSubnet('127.0.0.0', 8);
privateRanges.addSubnet('169.254.0.0', 16);
privateRanges.addSubnet('172.16.0.0', 12);
privateRanges.addSubnet('192.0.0.0', 24);
privateRanges.addSubnet('192.0.2.0', 24);
privateRanges.addSubnet('192.168.0.0', 16);
privateRanges.addSubnet('198.18.0.0', 15);
privateRanges.addSubnet('198.51.100.0', 24);
privateRanges.addSubnet('203.0.113.0', 24);
privateRanges.addSubnet('224.0.0.0', 3);
privateRanges.addAddress('::', 'ipv6');
privateRanges.addAddress('::1', 'ipv6');
// NAT64 and 6to4 embed an IPv4 address the IPv4 rules never see
privateRanges.addSubnet('64:ff9b::', 96, 'ipv6');
privateRanges.addSubnet('2002::', 16, 'ipv6');
privateRanges.addSubnet('fc00::', 7, 'ipv6');
privateRanges.addSubnet('fe80::', 10, 'ipv6');
privateRanges.addSubnet('ff00::', 8, 'ipv6');

const isPrivateAddress = (address: string, family: number) =>
  privateRanges.check(address, family === 6 ? 'ipv6' : 'ipv4');

/**
 * DNS lookup for outgoing connections that refuses private addresses. It runs
 * when the socket connects, so a host cannot pass assertPublicHttpsUrl and
 * then resolve to an internal address for the real request.
 */
export const publicOnlyLookup: LookupFunction = (
  hostname,
  options,
  callback,
) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) {
      return callback(error, '', 0);
    }
    if (
      addresses.some(({ address, family }) => isPrivateAddress(address, family))
    ) {
      return callback(
        new Error(`${hostname} resolves to a private address`),
        '',
        0,
      );
    }
    if (options.all) {
      return callback(null, addresses as any, 0);
    }
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** Pass as `dispatcher` to undici's fetch when the URL comes from a caller. */
export const publicOnlyAgent = new Agent({
  connect: { lookup: publicOnlyLookup },
});

/**
 * Rejects URLs the server must not fetch on a caller's behalf: anything that
 * is not https, and any host that resolves to a private or loopback address.
 */
export async function assertPublicHttpsUrl(url: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new BadRequestException('Invalid URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new BadRequestException('URL must use https');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await lookup(host, { all: true }).catch(() => {
        throw new BadRequestException('URL host could not be resolved');
      });

  for (const { address, family } of addresses) {
    if (isPrivateAddress(address, family)) {
      throw new BadRequestException('URL must point to a public host');
    }
  }
}

/**
 * Reads a response body, giving up as soon as it passes maxBytes so an
 * oversized download is never held in memory.
 */
export async function readBodyWithLimit(
  response: Pick<Response, 'headers' | 'body'>,
  maxBytes: number,
): Promise<Buffer> {
  const tooLarge = new BadRequestException(
    `Response is larger than ${maxBytes} bytes`,
  );
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw tooLarge;
  }

  const chunks: Uint8Array[] = [];
  let received = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return Buffer.concat(chunks);
    }
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      throw tooLarge;
    }
    chunks.push(value);
  }
}

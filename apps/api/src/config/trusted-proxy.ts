import { BlockList, isIP } from 'node:net';

export function trustedProxyAddresses(value?: string): string[] {
  if (!value?.trim()) return [];
  const addresses = value.split(',').map((address) => address.trim());
  if (addresses.some((address) => !isIP(address)))
    throw new Error('Invalid TRUSTED_PROXY_IPS: use exact frontend IP addresses only');
  return addresses;
}

export function frontendProxyTrust(value?: string) {
  const addresses = trustedProxyAddresses(value);
  if (!addresses.length) return false;
  const allowed = new BlockList();
  for (const address of addresses)
    allowed.addAddress(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
  // The frontend overwrites forwarding headers from its socket; never trust a longer caller-supplied chain.
  return (address: string, hop: number) =>
    hop === 0 && allowed.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

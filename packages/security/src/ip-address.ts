import ipaddr from "ipaddr.js";

export function isPublicIp(address: string): boolean {
  try {
    const parsed = ipaddr.parse(address);

    const normalized =
      parsed.kind() === "ipv6" && (parsed as ipaddr.IPv6).isIPv4MappedAddress()
        ? (parsed as ipaddr.IPv6).toIPv4Address()
        : parsed;

    return normalized.range() === "unicast";
  } catch {
    return false;
  }
}

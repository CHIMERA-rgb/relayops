import { describe, expect, it } from "vitest";
import { isPublicIp } from "./ip-address.js";

describe("isPublicIp", () => {
  it.each([
    ["public IPv4", "8.8.8.8", true],
    ["IPv6 multicast", "ff00::1", false],
    ["IPv4-mapped private address", "::ffff:10.0.0.1", false],
    ["public IPv4", "1.1.1.1", true],
    ["private 10/8", "10.0.0.1", false],
    ["private 172.16/12", "172.16.0.1", false],
    ["private 192.168/16", "192.168.1.1", false],
    ["loopback IPv4", "127.0.0.1", false],
    ["link-local IPv4", "169.254.169.254", false],
    ["carrier-grade NAT", "100.64.0.1", false],
    ["multicast IPv4", "224.0.0.1", false],
    ["unspecified IPv4", "0.0.0.0", false],
    ["IPv4 documentation range", "192.0.2.1", false],
    ["IPv6 loopback", "::1", false],
    ["IPv6 unspecified", "::", false],
    ["IPv6 unique local", "fc00::1", false],
    ["IPv6 link-local", "fe80::1", false],
    ["IPv6 documentation range", "2001:db8::1", false],
    ["IPv4-mapped loopback", "::ffff:127.0.0.1", false],
    ["IPv4-mapped public address", "::ffff:8.8.8.8", true],
  ])("classifies %s (%s)", (_description, address, expected) => {
    expect(isPublicIp(address)).toBe(expected);
  });

  it.each(["", "not-an-ip", "999.999.999.999", "example.com"])(
    "rejects invalid IP input: %s",
    (address) => {
      expect(isPublicIp(address)).toBe(false);
    },
  );
});

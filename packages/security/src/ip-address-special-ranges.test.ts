import { describe, expect, it } from "vitest";
import { isPublicIp } from "./ip-address.js";

describe("isPublicIp special-purpose ranges", () => {
  it.each([
    ["benchmarking IPv4", "198.18.0.1", false],
    ["reserved IPv4 special-purpose address", "192.0.0.9", false],
    ["reserved IPv4 range", "240.0.0.1", false],
    ["IPv6 benchmarking", "2001:2::1", false],
    ["Teredo IPv6", "2001:0::1", false],
    ["6to4 IPv6", "2002::1", false],
    ["NAT64 well-known prefix", "64:ff9b::808:808", false],
    ["public IPv6", "2606:4700:4700::1111", true],
  ] as const)("%s (%s)", (_description, address, expected) => {
    expect(isPublicIp(address)).toBe(expected);
  });
});

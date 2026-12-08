import type { AdvertisedEndpoint } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  isServerNetworkAccessible,
  resolveCurrentOriginPairingUrl,
  resolveMcpServerUrl,
  selectQrEndpointOption,
  togglePairingScopeSelection,
} from "./ConnectionsSettings.logic";

describe("togglePairingScopeSelection", () => {
  it.each([
    {
      label: "adds terminal:read when terminal:operate is selected",
      current: ["orchestration:read"],
      scope: "terminal:operate",
      checked: true,
      expected: ["orchestration:read", "terminal:operate", "terminal:read"],
    },
    {
      label: "drops terminal:operate when terminal:read is cleared",
      current: ["terminal:read", "terminal:operate", "relay:read"],
      scope: "terminal:read",
      checked: false,
      expected: ["relay:read"],
    },
    {
      label: "toggles unrelated scopes on their own",
      current: ["terminal:read"],
      scope: "filesystem:read",
      checked: true,
      expected: ["terminal:read", "filesystem:read"],
    },
  ] as const)("$label", ({ current, scope, checked, expected }) => {
    expect(togglePairingScopeSelection(current, scope, checked)).toEqual(expected);
  });
});

describe("resolveCurrentOriginPairingUrl", () => {
  it.each([
    ["vetra://app/settings/connections", null],
    ["http://127.0.0.1:3774/settings", null],
    ["https://host.example.ts.net/settings", "https://host.example.ts.net/pair#token=abc"],
  ])("from %s", (href, expected) => {
    expect(resolveCurrentOriginPairingUrl("abc", href)).toBe(expected);
  });
});

describe("selectQrEndpointOption", () => {
  const options = [
    {
      id: "desktop-loopback:4780",
      preferenceKey: "desktop-core:loopback:http",
      qrShareable: false,
    },
    {
      id: "tailscale-ip:http://100.84.12.7:4780",
      preferenceKey: "tailscale:ip:http",
      qrShareable: true,
    },
    {
      id: "tailscale-ip:http://100.84.12.8:4780",
      preferenceKey: "tailscale:ip:http",
      qrShareable: true,
    },
    {
      id: "desktop-lan:http://192.168.1.42:4780",
      preferenceKey: "desktop-core:lan:http",
      qrShareable: true,
    },
  ];

  it("skips non-QR-shareable options in the fallback so the panel never opens on loopback", () => {
    expect(selectQrEndpointOption(options, "tailscale-ip:gone", "nope")?.id).toBe(
      "tailscale-ip:http://100.84.12.7:4780",
    );
  });
});

describe("resolveMcpServerUrl", () => {
  const endpoint = (
    input: Pick<AdvertisedEndpoint, "id" | "httpBaseUrl" | "reachability"> &
      Partial<AdvertisedEndpoint>,
  ): AdvertisedEndpoint => ({
    label: input.id,
    provider: { id: "desktop-core", label: "Desktop", kind: "core", isAddon: false },
    wsBaseUrl: input.httpBaseUrl.replace(/^http/u, "ws"),
    compatibility: { hostedHttpsApp: "unknown", desktopApp: "compatible" },
    source: "desktop-core",
    status: "available",
    ...input,
  });
  const loopback = endpoint({
    id: "desktop-loopback:3773",
    httpBaseUrl: "http://127.0.0.1:3773",
    reachability: "loopback",
  });
  const lan = endpoint({
    id: "desktop-lan:192.168.1.20",
    httpBaseUrl: "http://192.168.1.20:3773",
    reachability: "lan",
  });
  const tailscale = endpoint({
    id: "tailscale-magicdns:box.example.ts.net",
    httpBaseUrl: "https://box.example.ts.net/",
    reachability: "private-network",
  });
  const local = { endpointUrl: null, environmentBaseUrl: "http://localhost:6733/" };

  it("prefers a reachable advertised address over loopback", () => {
    expect(
      resolveMcpServerUrl({ ...local, endpoints: [loopback, lan], defaultEndpointKey: null }),
    ).toBe("http://192.168.1.20:3773/mcp");
  });

  it("uses the address chosen as the default for pairing links", () => {
    expect(
      resolveMcpServerUrl({
        ...local,
        endpoints: [lan, tailscale],
        defaultEndpointKey: "tailscale:magicdns:https",
      }),
    ).toBe("https://box.example.ts.net/mcp");
  });

  it("falls back to the exposed endpoint, then this environment's own origin", () => {
    const unavailable = { ...tailscale, status: "unavailable" as const };
    expect(
      resolveMcpServerUrl({
        ...local,
        endpoints: [unavailable],
        defaultEndpointKey: null,
        endpointUrl: "http://192.168.1.20:3773",
      }),
    ).toBe("http://192.168.1.20:3773/mcp");
    expect(
      resolveMcpServerUrl({ ...local, endpoints: [unavailable], defaultEndpointKey: null }),
    ).toBe("http://localhost:6733/mcp");
  });
});

describe("isServerNetworkAccessible", () => {
  const served = [{ kind: "tailnet", httpBaseUrl: "https://host.example.ts.net:8443/" }] as const;
  it.each([
    { authPolicy: "remote-reachable", directEndpoints: undefined, expected: true },
    { authPolicy: "loopback-browser", directEndpoints: undefined, expected: false },
    { authPolicy: "loopback-browser", directEndpoints: served, expected: true },
  ] as const)("$authPolicy with $directEndpoints.length endpoints", (row) => {
    expect(isServerNetworkAccessible(row)).toBe(row.expected);
  });
});

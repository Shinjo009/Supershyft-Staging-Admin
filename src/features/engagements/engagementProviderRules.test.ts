import { describe, expect, it } from "vitest";
import type { DiagnosticPackageBootstrapOption } from "../../lib/api";
import {
  getOfferingsFieldVisibility,
  isCampCollectionProviderBlocked,
  normalizeDiagnosticProvider,
  resolveDiagnosticProviders,
} from "./engagementProviderRules";

describe("engagementProviderRules", () => {
  const bootstrap = new Map<number, DiagnosticPackageBootstrapOption>([
    [
      1,
      {
        diagnostic_package_id: 1,
        package_name: "H",
        diagnostic_provider: "healthians",
      },
    ],
    [
      2,
      {
        diagnostic_package_id: 2,
        package_name: "O",
        diagnostic_provider: "orange_health",
      },
    ],
  ]);

  it("normalizes provider keys", () => {
    expect(normalizeDiagnosticProvider("Healthians")).toBe("healthians");
    expect(normalizeDiagnosticProvider("orange_health")).toBe("orange_health");
  });

  it("allows camp only when all packages are Healthians", () => {
    const single = resolveDiagnosticProviders("single", { single: 1 }, bootstrap);
    expect(single.campCollectionAllowed).toBe(true);
    expect(isCampCollectionProviderBlocked("camp_collection", single)).toBe(false);

    const orange = resolveDiagnosticProviders("single", { single: 2 }, bootstrap);
    expect(orange.campCollectionAllowed).toBe(false);
    expect(isCampCollectionProviderBlocked("camp_collection", orange)).toBe(true);
  });

  it("hides Healthians-specific fields for Orange Health", () => {
    const vis = getOfferingsFieldVisibility(true, "home_collection", "orange_health");
    expect(vis.clearHealthiansFields).toBe(true);
    expect(vis.showHealthiansZoneStatus).toBe(false);
    expect(vis.showSlotDuration).toBe(false);
  });

  it("keeps but does not show the zone for Healthians home collection", () => {
    const vis = getOfferingsFieldVisibility(true, "home_collection", "healthians");
    expect(vis.showHealthiansZoneStatus).toBe(false);
    expect(vis.keepHealthiansZoneId).toBe(true);
    expect(vis.showSlotDuration).toBe(false);
  });

  it("shows slot duration for Healthians camp", () => {
    const vis = getOfferingsFieldVisibility(true, "camp_collection", "healthians");
    expect(vis.showSlotDuration).toBe(true);
    expect(vis.showHealthiansCampId).toBe(true);
  });
});
import { describe, expect, it } from "vitest";
import type { DiagnosticPackageGroupListItem } from "../../lib/api";
import type { DiagnosticPackageBootstrapOption } from "../../lib/api";
import {
  defaultProviderForGroup,
  findGroupAndProviderForPackageId,
  groupRowKey,
  hasExternalPackageCode,
  isEngagementLabProviderSelectable,
  mergeGroupRows,
  resolvePackageId,
} from "./diagnosticPackageGroupPicker";

function pg(packageId: number) {
  return { package_id: packageId };
}

function row(
  partial: Partial<DiagnosticPackageGroupListItem> & Pick<DiagnosticPackageGroupListItem, "diagnostic_package_id" | "package_name">
): DiagnosticPackageGroupListItem {
  return {
    package_group: {},
    ...partial,
  };
}

describe("mergeGroupRows", () => {
  it("dedupes by group id and keeps row with more providers", () => {
    const camp = row({
      diagnostic_package_id: 1,
      package_group_id: 10,
      package_name: "Core",
      package_group: { healthians: pg(1) },
    });
    const pub = row({
      diagnostic_package_id: 2,
      package_group_id: 10,
      package_name: "Core",
      package_group: { healthians: pg(1), orange_health: pg(2) },
    });
    const merged = mergeGroupRows([camp, pub]);
    expect(merged).toHaveLength(1);
    expect(Object.keys(merged[0].package_group ?? {})).toHaveLength(2);
  });
});

describe("resolvePackageId", () => {
  it("maps provider key to package id", () => {
    const g = row({
      diagnostic_package_id: 5,
      package_name: "X",
      package_group: { healthians: pg(5), orange_health: pg(9) },
    });
    expect(resolvePackageId(g, "orange_health")).toBe(9);
  });
});

describe("defaultProviderForGroup", () => {
  it("prefers row.diagnostic_provider when it resolves", () => {
    const g = row({
      diagnostic_package_id: 5,
      package_name: "Core",
      diagnostic_provider: "healthians",
      package_group: { healthians: pg(5), orange_health: pg(9) },
    });
    expect(defaultProviderForGroup(g)).toBe("healthians");
  });

  it("falls back to provider matching diagnostic_package_id", () => {
    const g = row({
      diagnostic_package_id: 9,
      package_name: "Core",
      diagnostic_provider: null,
      package_group: { healthians: pg(5), orange_health: pg(9) },
    });
    expect(defaultProviderForGroup(g)).toBe("orange_health");
  });

  it("falls back to first provider key", () => {
    const g = row({
      diagnostic_package_id: 1,
      package_name: "Solo",
      package_group: { redcliffe: pg(1) },
    });
    expect(defaultProviderForGroup(g)).toBe("redcliffe");
  });
});

describe("isEngagementLabProviderSelectable", () => {
  const bootstrap = (rows: DiagnosticPackageBootstrapOption[]) =>
    new Map(rows.map((r) => [r.diagnostic_package_id, r]));

  it("requires external code for public packages", () => {
    const map = bootstrap([
      {
        diagnostic_package_id: 1,
        package_name: "Public",
        external_package_code: null,
        diagnostic_provider: "orange_health",
        created_by_user_id: null,
      },
    ]);
    expect(hasExternalPackageCode(1, map)).toBe(false);
    expect(isEngagementLabProviderSelectable(1, "orange_health", map)).toBe(false);
  });

  it("allows Orange Health custom without package code", () => {
    const map = bootstrap([
      {
        diagnostic_package_id: 2,
        package_name: "Custom Lipid",
        external_package_code: null,
        diagnostic_provider: "orange_health",
        created_by_user_id: 99,
      },
    ]);
    expect(isEngagementLabProviderSelectable(2, "orange_health", map)).toBe(true);
  });

  it("allows Healthians custom without package code", () => {
    const map = bootstrap([
      {
        diagnostic_package_id: 3,
        package_name: "Custom",
        external_package_code: "",
        created_by_user_id: 1,
      },
    ]);
    expect(isEngagementLabProviderSelectable(3, "Healthians", map)).toBe(true);
  });

  it("blocks redcliffe custom without package code", () => {
    const map = bootstrap([
      {
        diagnostic_package_id: 4,
        package_name: "Custom RC",
        external_package_code: null,
        created_by_user_id: 1,
      },
    ]);
    expect(isEngagementLabProviderSelectable(4, "redcliffe", map)).toBe(false);
  });
});

describe("findGroupAndProviderForPackageId", () => {
  it("reverse lookup from stored diagnostic_package_id", () => {
    const groups = [
      row({
        diagnostic_package_id: 1,
        package_group_id: 99,
        package_name: "Core",
        package_group: { healthians: pg(1), orange_health: pg(2) },
      }),
    ];
    const match = findGroupAndProviderForPackageId(groups, 2);
    expect(match).toEqual({ groupKey: groupRowKey(groups[0]), providerKey: "orange_health" });
  });
});

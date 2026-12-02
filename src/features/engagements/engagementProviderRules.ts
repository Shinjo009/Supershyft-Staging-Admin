import type { DiagnosticPackageBootstrapOption } from "../../lib/api";

export type DiagnosticProviderKey = "healthians" | "orange_health" | "redcliffe" | "other";

export const CAMP_COLLECTION_HEALTHIANS_ONLY_MESSAGE =
  "Camp collection is only available with Healthians. Choose Healthians or switch to Home collection.";

export function normalizeDiagnosticProvider(
  value: string | null | undefined
): DiagnosticProviderKey {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "healthians") return "healthians";
  if (v === "orange_health") return "orange_health";
  if (v === "redcliffe") return "redcliffe";
  return "other";
}

export function diagnosticProviderDisplayName(key: DiagnosticProviderKey): string {
  switch (key) {
    case "healthians":
      return "Healthians";
    case "orange_health":
      return "Orange Health";
    case "redcliffe":
      return "Redcliffe";
    default:
      return "Diagnostic partner";
  }
}

export function providerFromPackageId(
  packageId: number | null | undefined,
  bootstrapById: Map<number, DiagnosticPackageBootstrapOption>
): DiagnosticProviderKey {
  if (!packageId || packageId <= 0) return "other";
  const row = bootstrapById.get(packageId);
  return normalizeDiagnosticProvider(row?.diagnostic_provider);
}

export type ResolvedDiagnosticProviders = {
  primary: DiagnosticProviderKey;
  male: DiagnosticProviderKey;
  female: DiagnosticProviderKey;
  providersDiffer: boolean;
  /** Camp collection allowed only when every selected package is Healthians */
  campCollectionAllowed: boolean;
};

export function resolveDiagnosticProviders(
  mode: "single" | "split",
  ids: {
    single?: number | null;
    male?: number | null;
    female?: number | null;
  },
  bootstrapById: Map<number, DiagnosticPackageBootstrapOption>
): ResolvedDiagnosticProviders {
  const male = providerFromPackageId(ids.male, bootstrapById);
  const female = providerFromPackageId(ids.female, bootstrapById);
  const single = providerFromPackageId(ids.single, bootstrapById);

  if (mode === "split") {
    const providersDiffer = male !== "other" && female !== "other" && male !== female;
    const campCollectionAllowed = male === "healthians" && female === "healthians";
    const primary = female !== "other" ? female : male;
    return {
      primary,
      male,
      female,
      providersDiffer,
      campCollectionAllowed,
    };
  }

  const campCollectionAllowed = single === "healthians";
  return {
    primary: single,
    male,
    female,
    providersDiffer: false,
    campCollectionAllowed,
  };
}

export type OfferingsFieldVisibility = {
  showHealthiansCampId: boolean;
  showHealthiansZoneStatus: boolean;
  showSlotDuration: boolean;
  clearHealthiansFields: boolean;
};

export function getOfferingsFieldVisibility(
  needsBloodCollection: boolean,
  bloodMode: string | null | undefined,
  provider: DiagnosticProviderKey
): OfferingsFieldVisibility {
  if (!needsBloodCollection) {
    return {
      showHealthiansCampId: false,
      showHealthiansZoneStatus: false,
      showSlotDuration: false,
      clearHealthiansFields: true,
    };
  }

  const isHealthians = provider === "healthians";
  const isCamp = bloodMode === "camp_collection";
  const isHome = bloodMode === "home_collection";

  return {
    showHealthiansCampId: isHealthians && isCamp,
    showHealthiansZoneStatus: isHealthians && (isHome || isCamp),
    showSlotDuration: isHealthians && isCamp,
    clearHealthiansFields: !isHealthians,
  };
}

export function isCampCollectionProviderBlocked(
  bloodMode: string | null | undefined,
  resolved: ResolvedDiagnosticProviders
): boolean {
  return bloodMode === "camp_collection" && !resolved.campCollectionAllowed;
}
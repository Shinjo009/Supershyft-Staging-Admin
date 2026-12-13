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
  /** Show the "is this area serviceable" box. Only camp collection uses the engagement's own address. */
  showHealthiansZoneStatus: boolean;
  /** Keep the resolved Healthians zone in the payload (still used by single-participant B2C home bookings). */
  keepHealthiansZoneId: boolean;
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
      keepHealthiansZoneId: false,
      showSlotDuration: false,
      clearHealthiansFields: true,
    };
  }

  const isHealthians = provider === "healthians";
  const isCamp = bloodMode === "camp_collection";
  const isHome = bloodMode === "home_collection";

  return {
    showHealthiansCampId: isHealthians && isCamp,
    showHealthiansZoneStatus: isHealthians && isCamp,
    keepHealthiansZoneId: isHealthians && (isHome || isCamp),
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

export type ProviderGuide = {
  /** Plain one-liner shown under the package / collection choice. */
  summary: string;
  /** What the admin must still provide for this combination. */
  needs: string[];
  /** Handled automatically, so the admin does not worry about it. */
  automatic: string[];
};

/**
 * What each lab partner + collection mode needs from the admin, in plain words.
 * Mirrors backend rules: camp barcode booking is Healthians-only and needs the Healthians camp ID
 * and the engagement's map location; home collection uses each participant's own address.
 */
export function getProviderGuide(
  provider: DiagnosticProviderKey,
  bloodMode: string | null | undefined,
): ProviderGuide | null {
  const name = diagnosticProviderDisplayName(provider);
  if (provider === "other") return null;
  if (bloodMode === "camp_collection") {
    if (provider !== "healthians") {
      return { summary: CAMP_COLLECTION_HEALTHIANS_ONLY_MESSAGE, needs: [], automatic: [] };
    }
    return {
      summary: "Healthians phlebotomists collect samples at the camp venue.",
      needs: [
        "Healthians camp ID (Healthians shares this for each camp)",
        "Exact venue address picked from map suggestions",
        "Camp dates with at least one blood-test cabin",
      ],
      automatic: ["Area serviceability check", "Barcode bookings on camp day"],
    };
  }
  if (bloodMode === "home_collection") {
    return {
      summary: `${name} visits each participant at home. Each person picks their own slot and address.`,
      needs: [],
      automatic: [
        `Serviceability is checked for each participant's address`,
        `Bookings are made with ${name}${provider === "healthians" ? "" : ""} when a slot is chosen`,
      ],
    };
  }
  return { summary: `Lab partner: ${name}.`, needs: [], automatic: [] };
}

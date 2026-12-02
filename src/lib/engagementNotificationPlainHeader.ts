import {
  diagnosticProviderDisplayName,
  normalizeDiagnosticProvider,
  type DiagnosticProviderKey,
} from "../features/engagements/engagementProviderRules";

type HeaderInput = {
  bloodCollectionType?: string | null;
  consultationMode?: string | null;
  paymentType?: string | null;
  diagnosticProvider?: string | null;
  autoBooking?: boolean;
  needsBlood?: boolean;
  needsConsultation?: boolean;
};

function paymentLabel(paymentType: string | null | undefined): string {
  if (paymentType === "paid_by_patient") return "paid by patient";
  return "paid by organisation";
}

export function buildEngagementNotificationPlainHeader(input: HeaderInput): string {
  const parts: string[] = [];

  if (input.needsBlood && input.bloodCollectionType === "home_collection") {
    const provider: DiagnosticProviderKey = normalizeDiagnosticProvider(input.diagnosticProvider);
  const name = diagnosticProviderDisplayName(provider);
    parts.push(`blood test at home with ${name}`);
  } else if (input.needsBlood && input.bloodCollectionType === "camp_collection") {
    parts.push("on-site blood test camp");
  }

  if (input.needsConsultation) {
    if (input.consultationMode === "online") {
      parts.push("online consultation");
    } else if (input.consultationMode === "offline") {
      parts.push("on-site consultation");
    }
  }

  parts.push(paymentLabel(input.paymentType));

  if (input.autoBooking) {
    parts.push("auto booking on");
  }

  if (parts.length === 0) {
    return "These messages are sent automatically for this engagement.";
  }

  return `These messages are sent automatically for this engagement: ${parts.join(", ")}.`;
}
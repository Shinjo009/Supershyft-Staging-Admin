import { useEffect, useMemo, useState } from "react";
import { Bell, CalendarDays, ClipboardCheck, FileText, FlaskConical, MapPin, Users, Hash } from "lucide-react";
import {
  engagementNotificationsApi,
  onboardingAssistantsApi,
  organizationsApi,
  type DiagnosticPackageBootstrapOption,
  type Engagement,
  type EngagementTypeItem,
} from "../../lib/api";
import { NextSteps, type NextStep } from "../../shared/ui/feedback";
import { getTypeConfig, summarizeSlotDetail } from "./engagementTypeConfig";
import { diagnosticProviderDisplayName, resolveDiagnosticProviders } from "./engagementProviderRules";
import { CampReportLinkModal } from "./CampReportLinkModal";

type Props = {
  engagement: Engagement & { readiness?: { done: number; total: number } | null };
  engagementTypes: EngagementTypeItem[];
  diagnosticPackages: DiagnosticPackageBootstrapOption[];
  /** Opens a tab on this page. */
  onOpenTab: (tab: "notifications" | "assistants") => void;
  onManageChecklists?: () => void;
  /** Reload the engagement after something here changed it (e.g. joined another camp). */
  onEngagementChanged?: () => void;
};

/**
 * "Get this engagement ready" list. Works out what is still missing for this
 * engagement's type, lab partner and collection mode, and links straight to the fix.
 */
export function EngagementSetupChecklist({
  engagement,
  engagementTypes,
  diagnosticPackages,
  onOpenTab,
  onManageChecklists,
  onEngagementChanged,
}: Props) {
  const [crewCount, setCrewCount] = useState<number | null>(null);
  const [messages, setMessages] = useState<{ on: number; total: number } | null>(null);
  const [hidden, setHidden] = useState(false);
  const [campReportReady, setCampReportReady] = useState<boolean | null>(null);
  const [campReportOpen, setCampReportOpen] = useState(false);
  const [campReportCheck, setCampReportCheck] = useState(0);
  const id = engagement.engagement_id;
  const campNo = engagement.organization_id ? (engagement.camp_no ?? null) : null;

  useEffect(() => {
    if (campNo == null) return;
    let cancelled = false;
    organizationsApi
      .getCamp(campNo)
      .then((r) => !cancelled && setCampReportReady(Boolean(r.data.data.report_initialized)))
      .catch(() => !cancelled && setCampReportReady(null));
    return () => {
      cancelled = true;
    };
  }, [campNo, campReportCheck]);

  useEffect(() => {
    let cancelled = false;
    onboardingAssistantsApi
      .list(id)
      .then((r) => !cancelled && setCrewCount((r.data.data ?? []).length))
      .catch(() => !cancelled && setCrewCount(null));
    engagementNotificationsApi
      .getSetup({ engagement_id: id })
      .then((r) => {
        if (cancelled) return;
        const rows = (r.data.data.events ?? []).filter((e) => e.is_applicable);
        setMessages({ on: rows.filter((e) => e.engagement_bindings.length > 0).length, total: rows.length });
      })
      .catch(() => !cancelled && setMessages(null));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const steps = useMemo<NextStep[]>(() => {
    const typeRow = engagementTypes.find((t) => t.id === Number(engagement.engagement_type));
    const cfg = getTypeConfig(typeRow?.code ?? null);
    const code = encodeURIComponent(engagement.engagement_code ?? "");
    const edit = (step: string) => `/engagements/${code}/edit?step=${step}`;
    const byId = new Map(diagnosticPackages.map((p) => [p.diagnostic_package_id, p]));
    const split = Boolean(engagement.diagnostic_package_id_male || engagement.diagnostic_package_id_female);
    const providers = resolveDiagnosticProviders(
      split ? "split" : "single",
      {
        single: engagement.diagnostic_package_id,
        male: engagement.diagnostic_package_id_male,
        female: engagement.diagnostic_package_id_female,
      },
      byId,
    );
    const isCamp = engagement.blood_collection_type === "camp_collection";
    const offlineConsult = cfg.needsConsultation && engagement.consultation_mode === "offline";
    const slots = summarizeSlotDetail(engagement.slot_detail);
    const out: NextStep[] = [];

    if (cfg.needsDiagnostic) {
      const hasPackage = Boolean(
        engagement.diagnostic_package_id ||
          (engagement.diagnostic_package_id_male && engagement.diagnostic_package_id_female),
      );
      out.push({
        label: "Choose the lab test package",
        description: hasPackage
          ? `Lab partner: ${diagnosticProviderDisplayName(providers.primary)}`
          : "Decides which lab partner does the blood tests.",
        to: edit("offerings"),
        icon: FlaskConical,
        done: hasPackage,
      });
    }
    if (cfg.needsBloodCollection) {
      out.push({
        label: "Choose how blood is collected",
        description: "At home (lab visits each person) or at the camp venue.",
        to: edit("offerings"),
        icon: FlaskConical,
        done: Boolean(engagement.blood_collection_type),
      });
    }
    if (isCamp) {
      out.push({
        label: "Pin the exact venue location",
        description: "The lab needs the map location to send staff to the camp.",
        to: edit("location"),
        icon: MapPin,
        done: engagement.latitude != null && engagement.longitude != null,
      });
      if (providers.primary === "healthians") {
        out.push({
          label: "Add the Healthians camp ID",
          description: "Healthians shares it per camp. Camp-day bookings fail without it.",
          to: edit("offerings"),
          icon: Hash,
          done: Boolean(engagement.external_camp_id),
        });
      }
    }
    if (isCamp || offlineConsult) {
      const needed = [isCamp ? "blood-test" : null, offlineConsult ? "consultation" : null].filter(Boolean).join(" and ");
      const done = (!isCamp || slots.bloodCabins > 0) && (!offlineConsult || slots.consultCabins > 0);
      out.push({
        label: "Set camp days and cabins",
        description: done
          ? "Schedule is set."
          : `Add dates and ${needed} cabins so people can book slots. Tick “Set up … days now” in Offerings.`,
        to: edit(done ? "schedule" : "offerings"),
        icon: CalendarDays,
        done,
      });
    }
    out.push({
      label: "Assign the camp crew",
      description:
        crewCount == null
          ? "Phlebotomists, experts and staff who run the camp."
          : crewCount > 0
            ? `${crewCount} assigned`
            : "Nobody assigned yet. Add phlebotomists, experts or staff.",
      onClick: () => onOpenTab("assistants"),
      icon: Users,
      done: (crewCount ?? 0) > 0,
    });
    if (campNo != null && campReportReady != null) {
      out.push({
        label: "Set up the camp report",
        description: campReportReady
          ? "Camp report is set up."
          : "Join an existing camp of this organisation, or start a new report.",
        onClick: () => setCampReportOpen(true),
        icon: FileText,
        done: campReportReady,
      });
    }
    if (messages) {
      out.push({
        label: "Turn on automatic messages",
        description:
          messages.on > 0
            ? `${messages.on} of ${messages.total} messages are on.`
            : "No messages are on, so participants get no reminders or reports by WhatsApp/email.",
        onClick: () => onOpenTab("notifications"),
        icon: Bell,
        done: messages.on > 0,
      });
    }
    if (onManageChecklists) {
      out.push({
        label: "Apply a team checklist",
        description: engagement.readiness
          ? `${engagement.readiness.done} of ${engagement.readiness.total} tasks done`
          : "Optional: a task list the team follows for this camp.",
        onClick: onManageChecklists,
        icon: ClipboardCheck,
        done: Boolean(engagement.readiness && engagement.readiness.total > 0),
      });
    }
    return out;
  }, [
    engagement,
    engagementTypes,
    diagnosticPackages,
    crewCount,
    messages,
    onOpenTab,
    onManageChecklists,
    campNo,
    campReportReady,
  ]);

  const status = String(engagement.status ?? "").toLowerCase();
  if (status === "completed" || status === "cancelled" || hidden) return null;
  if (steps.every((s) => s.done)) return null;

  return (
    <>
      <NextSteps
        title="Get this engagement ready"
        steps={steps}
        showProgress
        onDismiss={() => setHidden(true)}
        className="mb-4"
      />
      <CampReportLinkModal
        open={campReportOpen}
        onClose={() => setCampReportOpen(false)}
        engagement={engagement}
        ownReportReady={Boolean(campReportReady)}
        onChanged={() => {
          setCampReportCheck((n) => n + 1);
          onEngagementChanged?.();
        }}
      />
    </>
  );
}

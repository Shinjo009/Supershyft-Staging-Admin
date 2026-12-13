import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { Callout, FieldLabel } from "../../shared/ui/feedback";
import { Check, ChevronDown, ChevronRight, Info } from "lucide-react";
import { Modal } from "../../shared/ui/Modal";
import {
  type AssessmentPackage,
  type DiagnosticPackageBootstrapOption,
  type DiagnosticPackageGroupListItem,
  type EngagementCreate,
  type EngagementKind,
  type EngagementTypeItem,
  type ExpertTypeItem,
  type GeocodeSuggestion,
  type NotificationServiceItem,
  type OrganizationListItem,
  type SlotDetail,
  engagementsApi,
  engagementTypesApi,
  expertTypesApi,
  getApiError,
  questionnaireCategoriesApi,
  type QuestionnaireCategory,
} from "../../lib/api";
import {
  applyLinkedLoadPrevCategoryKeys,
  DEFAULT_LOAD_PREV_QUESTIONNAIRE_CATEGORY_KEYS,
  effectiveLoadPrevCategoryKeys,
} from "./loadPrevQuestionnaireDefaults";
import { DiagnosticPackageGroupProviderSelect } from "../diagnostics/DiagnosticPackageGroupProviderSelect";
import { EngagementNotificationSetupPanel } from "./EngagementNotificationSetupPanel";
import { AddressAutocomplete } from "./AddressAutocomplete";
import { EngagementScheduleStep } from "./EngagementScheduleStep";
import {
  canConfigureBloodSchedule,
  canConfigureConsultSchedule,
  datesAfterPrune,
  getScheduleStepLabel,
  getTypeConfig,
  getTypeHint,
  hasOfferingsFields,
  needsScheduleStep,
  pruneSlotDetailForType,
  scheduleIntentFromSlotDetail,
  summarizeSlotDetail,
  type ScheduleIntent,
} from "./engagementTypeConfig";
import {
  collectDates,
  normalizeSlotDetail,
  slotDetailForSubmit,
} from "./slotDetailUtils";
import {
  METSIGHTS_PRO_PACKAGE_CODE,
  useMetsightsProGateState,
} from "./metsightsProGate";
import { useFormDirtyGuard, confirmDiscardUnsavedChanges, scrollElementIntoView } from "../../shared/hooks/useFormDirtyGuard";
import { BooleanSwitch } from "../../shared/ui/BooleanSwitch";
import { EngagementWizardReviewStep } from "./EngagementWizardReviewStep";
import {
  CAMP_COLLECTION_HEALTHIANS_ONLY_MESSAGE,
  getProviderGuide,
  diagnosticProviderDisplayName,
  getOfferingsFieldVisibility,
  isCampCollectionProviderBlocked,
  resolveDiagnosticProviders,
} from "./engagementProviderRules";

const BLOOD_COLLECTION_TYPE_OPTIONS = [
  { value: "", label: "Select mode" },
  { value: "home_collection", label: "Home Collection" },
  { value: "camp_collection", label: "Camp Collection" },
] as const;

const CONSULTATION_MODE_OPTIONS = [
  { value: "", label: "Select mode" },
  { value: "offline", label: "Offline (on-site cabins)" },
  { value: "online", label: "Online (expert calendar)" },
] as const;

const PAYMENT_TYPE_OPTIONS = [
  { value: "paid_by_group", label: "Paid by group (organisation)" },
  { value: "paid_by_patient", label: "Paid by patient" },
] as const;

export type EngagementFormStepKey =
  | "basics"
  | "location"
  | "offerings"
  | "schedule"
  | "notifications"
  | "review";

type StepKey = EngagementFormStepKey;

function shouldIncludeSlotDetailInSave(step: StepKey): boolean {
  return step === "schedule" || step === "notifications";
}

const inputClass =
  "w-full px-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900";

function toNumberOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function buildSteps(
  kind: EngagementKind | null,
  bloodMode: string | null | undefined,
  consultationMode: string | null | undefined,
  scheduleIntent: ScheduleIntent
): { key: StepKey; label: string }[] {
  const steps: { key: StepKey; label: string }[] = [
    { key: "basics", label: "Type & basics" },
    { key: "location", label: "Location" },
    { key: "offerings", label: "Offerings" },
  ];
  if (needsScheduleStep(kind, bloodMode, consultationMode, scheduleIntent)) {
    steps.push({
      key: "schedule",
      label: getScheduleStepLabel(kind, bloodMode, consultationMode),
    });
  }
  steps.push({ key: "notifications", label: "Notifications" });
  steps.push({ key: "review", label: "Review" });
  return steps;
}

export type EngagementFormWizardProps = {
  variant?: "modal" | "page";
  initialStepKey?: StepKey;
  open: boolean;
  mode: "add" | "edit";
  engagementId?: number | null;
  initialData: EngagementCreate;
  organizations: OrganizationListItem[];
  assessmentPackages: AssessmentPackage[];
  diagnosticPackages: DiagnosticPackageBootstrapOption[];
  diagnosticPackageGroups: DiagnosticPackageGroupListItem[];
  notificationServices: NotificationServiceItem[];
  submitting: boolean;
  onClose: () => void;
  onSubmit?: (data: EngagementCreate) => void;
  /** Review Finish — wizard data already saved per step */
  onFinish?: () => void;
  onSaveAndContinue?: (
    data: EngagementCreate,
    helpers: { onDeferredSuccess: () => void; step: EngagementFormStepKey },
  ) => Promise<boolean>;
  /** When false (legacy engagements), Metsights Pro is not gated in the UI. Defaults to mode === "add". */
  enforceMetsightsProGate?: boolean;
};

type Props = EngagementFormWizardProps;

export function EngagementFormWizard({
  variant = "modal",
  initialStepKey,
  open,
  mode,
  engagementId,
  initialData,
  organizations,
  assessmentPackages,
  diagnosticPackages,
  diagnosticPackageGroups,
  notificationServices: _notificationServices,
  submitting,
  onClose,
  onSubmit,
  onFinish,
  onSaveAndContinue,
  enforceMetsightsProGate,
}: Props) {
  void _notificationServices;
  const applyMetsightsProGate = enforceMetsightsProGate ?? mode === "add";
  const [stepIndex, setStepIndex] = useState(0);
  const [formData, setFormData] = useState<EngagementCreate>(initialData);
  const [slotDetail, setSlotDetail] = useState<SlotDetail>(() =>
    normalizeSlotDetail(initialData.slot_detail)
  );
  const [collectionDates, setCollectionDates] = useState<string[]>(() =>
    collectDates(normalizeSlotDetail(initialData.slot_detail))
  );
  const [scheduleIntent, setScheduleIntent] = useState<ScheduleIntent>(() =>
    scheduleIntentFromSlotDetail(initialData.slot_detail)
  );
  const [stepError, setStepError] = useState<string | null>(null);
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [expertTypes, setExpertTypes] = useState<ExpertTypeItem[]>([]);

  const [zoneLoading, setZoneLoading] = useState(false);
  const [zoneMessage, setZoneMessage] = useState<string | null>(null);
  const [zoneMessageTone, setZoneMessageTone] = useState<"info" | "success" | "error">("info");
  const [packageMode, setPackageMode] = useState<"single" | "split">("single");
  const [locationMoreOpen, setLocationMoreOpen] = useState(() =>
    Boolean(initialData.sub_locality?.trim() || initialData.landmark?.trim())
  );
  const [integrationsCardOpen, setIntegrationsCardOpen] = useState(false);
  const [geocodeIncomplete, setGeocodeIncomplete] = useState(false);
  const [notificationSummary, setNotificationSummary] = useState<{ on: number; total: number } | null>(
    null
  );

  const diagnosticBootstrapById = useMemo(
    () => new Map(diagnosticPackages.map((p) => [p.diagnostic_package_id, p])),
    [diagnosticPackages]
  );

  const resolvedProviders = useMemo(
    () =>
      resolveDiagnosticProviders(
        packageMode,
        {
          single: formData.diagnostic_package_id,
          male: formData.diagnostic_package_id_male,
          female: formData.diagnostic_package_id_female,
        },
        diagnosticBootstrapById
      ),
    [
      packageMode,
      formData.diagnostic_package_id,
      formData.diagnostic_package_id_male,
      formData.diagnostic_package_id_female,
      diagnosticBootstrapById,
    ]
  );

  const [engagementTypes, setEngagementTypes] = useState<EngagementTypeItem[]>([]);
  const [questionnaireCategories, setQuestionnaireCategories] = useState<QuestionnaireCategory[]>([]);
  const stepErrorRef = useRef<HTMLParagraphElement | null>(null);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const splitPackages =
      (initialData.diagnostic_package_id_male ?? 0) > 0 &&
      (initialData.diagnostic_package_id_female ?? 0) > 0;
    setPackageMode(splitPackages ? "split" : "single");
    setFormData(initialData);
    const normalized = normalizeSlotDetail(initialData.slot_detail);
    setSlotDetail(normalized);
    setCollectionDates(collectDates(normalized));
    setScheduleIntent(scheduleIntentFromSlotDetail(normalized));
    setStepIndex(0);
    setStepError(null);
    setSidePanelOpen(false);
    setZoneMessage(null);
    setZoneMessageTone("info");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    expertTypesApi.list().then((res) => setExpertTypes(res.data.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    questionnaireCategoriesApi
      .list({ status: "active", limit: 100 })
      .then((res) => setQuestionnaireCategories(res.data.data ?? []))
      .catch(() => setQuestionnaireCategories([]));
  }, [open]);

  const selectedLoadPrevCategoryKeys = useMemo(
    () => effectiveLoadPrevCategoryKeys(formData.load_prev_questionnaire_category_keys),
    [formData.load_prev_questionnaire_category_keys]
  );

  const loadPrevCategoriesByGroup = useMemo(() => {
    const metsights: QuestionnaireCategory[] = [];
    const supershyft: QuestionnaireCategory[] = [];
    for (const row of questionnaireCategories) {
      if ((row.category_of ?? "supershyft").toLowerCase() === "metsights") {
        metsights.push(row);
      } else {
        supershyft.push(row);
      }
    }
    return { metsights, supershyft };
  }, [questionnaireCategories]);

  const toggleLoadPrevCategoryKey = (categoryKey: string) => {
    const wasChecked = selectedLoadPrevCategoryKeys.includes(categoryKey);
    const nowChecked = !wasChecked;
    const next = new Set(selectedLoadPrevCategoryKeys);
    if (nowChecked) {
      next.add(categoryKey);
    } else {
      next.delete(categoryKey);
    }
    const linked = applyLinkedLoadPrevCategoryKeys(next, categoryKey, nowChecked);
    setFormData({
      ...formData,
      load_prev_questionnaire_category_keys: linked,
    });
  };

  useEffect(() => {
    if (!open) return;
    engagementTypesApi
      .list()
      .then((res) => setEngagementTypes(res.data.data ?? []))
      .catch(() => setEngagementTypes([]));
  }, [open]);

  const checkZoneId = useCallback(
    async (
      pkgId: number | undefined,
      lat: number | null | undefined,
      lng: number | null | undefined,
      pincode: string | null | undefined
    ) => {
      if (!pkgId || pkgId <= 0) {
        setZoneMessage(null);
        setFormData((prev) => ({ ...prev, healthians_zone_id: undefined }));
        return;
      }

      const pkg = diagnosticPackages.find((p) => p.diagnostic_package_id === pkgId);
      if (!pkg || (pkg.diagnostic_provider || "").toLowerCase() !== "healthians") {
        setZoneMessage(null);
        setFormData((prev) => ({ ...prev, healthians_zone_id: undefined }));
        return;
      }

      if (lat == null || lng == null) {
        setZoneMessage("Add address and pincode in Location to check availability");
        setZoneMessageTone("info");
        return;
      }

      const normalizedPincode = (pincode ?? "").trim();
      if (!normalizedPincode) {
        setZoneMessage("Add address and pincode in Location to check availability");
        setZoneMessageTone("info");
        return;
      }

      setZoneLoading(true);
      setZoneMessage(null);
      try {
        const res = await engagementsApi.resolveHealthiansZone({
          diagnostic_package_id: pkgId,
          latitude: lat,
          longitude: lng,
          pincode: normalizedPincode,
        });
        const result = res.data.data;
        if (result.serviceable && result.zone_id) {
          setFormData((prev) => ({ ...prev, healthians_zone_id: String(result.zone_id) }));
          setZoneMessage("Serviceable in this area");
          setZoneMessageTone("success");
        } else {
          setZoneMessage(result.message || "Not serviceable in this area");
          setZoneMessageTone("error");
        }
      } catch (err) {
        setZoneMessage(getApiError(err));
        setZoneMessageTone("error");
      } finally {
        setZoneLoading(false);
      }
    },
    [diagnosticPackages]
  );

  useEffect(() => {
    if (!open || mode !== "edit") return;
    const splitPackages =
      (initialData.diagnostic_package_id_male ?? 0) > 0 &&
      (initialData.diagnostic_package_id_female ?? 0) > 0;
    const zonePackageId = splitPackages
      ? initialData.diagnostic_package_id_male
      : initialData.diagnostic_package_id;
    if (!zonePackageId || initialData.healthians_zone_id?.trim()) return;
    void checkZoneId(
      zonePackageId,
      initialData.latitude,
      initialData.longitude,
      initialData.pincode
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const applySuggestion = (suggestion: GeocodeSuggestion) => {
    const missingCoords = suggestion.latitude == null || suggestion.longitude == null;
    setGeocodeIncomplete(missingCoords);
    setFormData((prev) => {
      const next = {
        ...prev,
        address: suggestion.address || suggestion.display_name || "",
        sub_locality: suggestion.sub_locality || "",
        landmark: suggestion.landmark || "",
        city: suggestion.city || "",
        pincode: suggestion.pincode || "",
        state: suggestion.state || "",
        country: suggestion.country || "",
        latitude: suggestion.latitude ?? null,
        longitude: suggestion.longitude ?? null,
      };
      const zonePackageId =
        packageMode === "split" ? next.diagnostic_package_id_male : next.diagnostic_package_id;
      if (zonePackageId) {
        void checkZoneId(
          zonePackageId,
          next.latitude,
          next.longitude,
          next.pincode
        );
      }
      return next;
    });
  };

  const applyDiagPkgConsultationDefaults = useCallback(
    (pkgId: number | undefined) => {
      if (!pkgId || pkgId <= 0) return;
      const pkg = diagnosticPackages.find((p) => p.diagnostic_package_id === pkgId);
      if (pkg?.complementary_consultation) {
        setFormData((prev) => ({
          ...prev,
          consultations: { ...(prev.consultations ?? {}), ...pkg.complementary_consultation },
        }));
      }
    },
    [diagnosticPackages]
  );

  const onDiagnosticPackageResolved = useCallback(
    (
      packageId: number | null,
      target: "single" | "male" | "female",
    ) => {
      const nextId = packageId != null && packageId > 0 ? packageId : undefined;
      setFormData((prev) => {
        const base =
          target === "single"
            ? {
                ...prev,
                diagnostic_package_id: nextId,
                diagnostic_package_id_male: undefined,
                diagnostic_package_id_female: undefined,
              }
            : target === "male"
              ? {
                  ...prev,
                  diagnostic_package_id: undefined,
                  diagnostic_package_id_male: nextId,
                }
              : {
                  ...prev,
                  diagnostic_package_id: undefined,
                  diagnostic_package_id_female: nextId,
                };
        const modeAfter = target === "single" ? "single" : "split";
        const resolved = resolveDiagnosticProviders(
          modeAfter,
          {
            single: base.diagnostic_package_id,
            male: base.diagnostic_package_id_male,
            female: base.diagnostic_package_id_female,
          },
          diagnosticBootstrapById
        );
        if (
          !resolved.campCollectionAllowed &&
          base.blood_collection_type === "camp_collection"
        ) {
          setStepError(CAMP_COLLECTION_HEALTHIANS_ONLY_MESSAGE);
        } else {
          setStepError(null);
        }
        const typeMatch = engagementTypes.find((t) => t.id === base.engagement_type);
        const kindCode = (typeMatch?.code as EngagementKind | undefined) ?? null;
        const visibility = getOfferingsFieldVisibility(
          getTypeConfig(kindCode).needsBloodCollection,
          base.blood_collection_type,
          resolved.primary
        );
        if (visibility.clearHealthiansFields) {
          setZoneMessage(null);
          return {
            ...base,
            healthians_zone_id: undefined,
            external_camp_id: undefined,
          };
        }
        if (target !== "female" && nextId) {
          void checkZoneId(nextId, base.latitude, base.longitude, base.pincode);
        }
        return base;
      });
      if (nextId) {
        applyDiagPkgConsultationDefaults(nextId);
      }
    },
    [
      applyDiagPkgConsultationDefaults,
      checkZoneId,
      diagnosticBootstrapById,
      engagementTypes,
    ]
  );

  const selectedTypeId = useMemo((): number | null => {
    const val = formData.engagement_type;
    if (typeof val === "number" && val > 0) return val;
    if (typeof val === "string") {
      const match = engagementTypes.find((t) => t.code === val);
      return match?.id ?? null;
    }
    return null;
  }, [formData.engagement_type, engagementTypes]);

  const selectedTypeCode = useMemo((): EngagementKind | null => {
    if (typeof formData.engagement_type === "string") {
      return formData.engagement_type as EngagementKind;
    }
    const match = engagementTypes.find((t) => t.id === formData.engagement_type);
    return (match?.code as EngagementKind) ?? null;
  }, [formData.engagement_type, engagementTypes]);

  const typeConfig = useMemo(
    () => getTypeConfig(selectedTypeCode),
    [selectedTypeCode]
  );

  const offeringsVisibility = useMemo(
    () =>
      getOfferingsFieldVisibility(
        typeConfig.needsBloodCollection,
        formData.blood_collection_type,
        resolvedProviders.primary
      ),
    [typeConfig.needsBloodCollection, formData.blood_collection_type, resolvedProviders.primary]
  );

  const metsightsProPackageId = useMemo(() => {
    const row = assessmentPackages.find(
      (p) => (p.package_code ?? "").trim() === METSIGHTS_PRO_PACKAGE_CODE
    );
    return row?.package_id ?? null;
  }, [assessmentPackages]);

  const {
    proGatePackageId,
    proGateLoading,
    proGateResolved,
    metsightsProAllowed,
    metsightsProMissingLabels,
  } = useMetsightsProGateState({
    enabled: open && typeConfig.needsAssessment && applyMetsightsProGate,
    packageMode,
    diagnosticPackageId: formData.diagnostic_package_id,
    diagnosticPackageIdFemale: formData.diagnostic_package_id_female,
  });

  const formDirty = useMemo(() => {
    try {
      const baseChanged = JSON.stringify(formData) !== JSON.stringify(initialData);
      const initialSlot = normalizeSlotDetail(initialData.slot_detail);
      const slotChanged = JSON.stringify(slotDetail) !== JSON.stringify(initialSlot);
      return baseChanged || slotChanged;
    } catch {
      return true;
    }
  }, [formData, initialData, slotDetail]);

  useFormDirtyGuard(formDirty && open);

  const steps = useMemo(
    () =>
      buildSteps(
        selectedTypeCode,
        formData.blood_collection_type,
        formData.consultation_mode,
        scheduleIntent
      ),
    [selectedTypeCode, formData.blood_collection_type, formData.consultation_mode, scheduleIntent]
  );

  useEffect(() => {
    if (stepIndex >= steps.length) {
      setStepIndex(Math.max(0, steps.length - 1));
    }
  }, [stepIndex, steps.length]);

  const currentStep = steps[stepIndex];
  const currentStepKey = currentStep?.key ?? "basics";
  const isLastStep = stepIndex >= steps.length - 1;

  useEffect(() => {
    if (!initialStepKey) return;
    const idx = steps.findIndex((s) => s.key === initialStepKey);
    if (idx >= 0) setStepIndex(idx);
  }, [initialStepKey, steps]);

  useEffect(() => {
    if (currentStepKey !== "schedule") setSidePanelOpen(false);
  }, [currentStepKey]);

  const applySlotDetailPrune = useCallback(
    (
      kind: EngagementKind | null,
      bloodMode: string | null | undefined,
      consultationMode: string | null | undefined
    ) => {
      setSlotDetail((prev) => {
        const pruned = pruneSlotDetailForType(prev, kind, bloodMode, consultationMode);
        setCollectionDates(datesAfterPrune(pruned));
        return pruned;
      });
    },
    []
  );

  const sectionHasCabins = useCallback(
    (section: "blood_collection" | "consultation") => {
      const data = slotDetail[section];
      if (!data) return false;
      return Object.entries(data).some(([key, entry]) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
        if (!entry || typeof entry !== "object" || !("cabins" in entry)) return false;
        const dateEntry = entry as { cabins: { length: number }; is_enable?: boolean };
        return dateEntry.cabins.length > 0 || dateEntry.is_enable === false;
      });
    },
    [slotDetail]
  );

  const confirmDiscardSection = useCallback(
    (sectionLabel: string) => {
      return window.confirm(
        `Changing this setting will remove existing ${sectionLabel} schedule data. Continue?`
      );
    },
    []
  );

  const showBloodScheduleOption = canConfigureBloodSchedule(
    selectedTypeCode,
    formData.blood_collection_type
  );
  const showConsultScheduleOption = canConfigureConsultSchedule(
    selectedTypeCode,
    formData.consultation_mode
  );
  const showOnlineConsultInfo =
    typeConfig.needsConsultation && formData.consultation_mode === "online";

  const slotSummary = useMemo(() => summarizeSlotDetail(slotDetail), [slotDetail]);

  const pruneScheduleSection = useCallback((section: "blood_collection" | "consultation") => {
    setSlotDetail((prev) => {
      const next = { ...prev };
      delete next[section];
      setCollectionDates(datesAfterPrune(next));
      return next;
    });
  }, []);

  const handleScheduleIntentChange = useCallback(
    (key: keyof ScheduleIntent, next: boolean) => {
      const section = key === "configureBlood" ? "blood_collection" : "consultation";
      const sectionLabel = key === "configureBlood" ? "blood test" : "consultation";
      if (!next && sectionHasCabins(section)) {
        if (!confirmDiscardSection(sectionLabel)) return;
        pruneScheduleSection(section);
      }
      setScheduleIntent((prev) => ({ ...prev, [key]: next }));
    },
    [confirmDiscardSection, pruneScheduleSection, sectionHasCabins]
  );

  useEffect(() => {
    if (currentStepKey !== "schedule") return;
    if (!needsScheduleStep(
      selectedTypeCode,
      formData.blood_collection_type,
      formData.consultation_mode,
      scheduleIntent
    )) {
      const notificationsIndex = steps.findIndex((s) => s.key === "notifications");
      if (notificationsIndex >= 0) {
        setStepIndex(notificationsIndex);
      }
    }
  }, [
    currentStepKey,
    formData.blood_collection_type,
    formData.consultation_mode,
    scheduleIntent,
    selectedTypeCode,
    steps,
  ]);

  const handleTypeChange = (typeId: number) => {
    const match = engagementTypes.find((t) => t.id === typeId);
    const newCode = (match?.code as EngagementKind) ?? null;
    const config = getTypeConfig(newCode);

    setFormData((prev) => ({
      ...prev,
      engagement_type: typeId,
      assessment_package_id: config.needsAssessment ? prev.assessment_package_id : undefined,
      diagnostic_package_id: config.needsDiagnostic ? prev.diagnostic_package_id : undefined,
      diagnostic_package_id_male: config.needsDiagnostic ? prev.diagnostic_package_id_male : undefined,
      diagnostic_package_id_female: config.needsDiagnostic ? prev.diagnostic_package_id_female : undefined,
      consultations: config.needsConsultation ? prev.consultations : undefined,
      consultation_mode: config.needsConsultation
        ? prev.consultation_mode ?? "offline"
        : undefined,
      blood_collection_type: config.needsBloodCollection ? prev.blood_collection_type : undefined,
      external_camp_id:
        config.needsBloodCollection && prev.blood_collection_type === "camp_collection"
          ? prev.external_camp_id
          : undefined,
      healthians_zone_id: config.needsHealthiansZone ? prev.healthians_zone_id : undefined,
      metsights_engagement_id: config.needsMetsights ? prev.metsights_engagement_id : undefined,
      create_profile_on_metsights: config.needsMetsights
        ? Boolean(prev.create_profile_on_metsights)
        : false,
      enroll_for_fitprint_full: config.needsFitPrint
        ? Boolean(prev.enroll_for_fitprint_full)
        : false,
      load_prev_assessment_questionnaires: config.needsAssessment
        ? Boolean(prev.load_prev_assessment_questionnaires)
        : false,
    }));

    applySlotDetailPrune(newCode, formData.blood_collection_type, formData.consultation_mode);
    const newConfig = getTypeConfig(newCode);
    setScheduleIntent((prev) => ({
      configureBlood:
        prev.configureBlood &&
        newConfig.needsBloodCabins &&
        formData.blood_collection_type === "camp_collection",
      configureConsult:
        prev.configureConsult &&
        newConfig.needsConsultationCabins &&
        (formData.consultation_mode ?? "offline") === "offline",
    }));
  };

  const handleBloodModeChange = (next: string | undefined) => {
    const leavingCamp =
      formData.blood_collection_type === "camp_collection" && next !== "camp_collection";
    if (leavingCamp && sectionHasCabins("blood_collection")) {
      if (!confirmDiscardSection("blood test")) return;
    }
    setFormData((prev) => ({
      ...prev,
      blood_collection_type: next,
      external_camp_id: next === "camp_collection" ? prev.external_camp_id : undefined,
      auto_booking: next === "camp_collection" ? false : prev.auto_booking,
    }));
    if (next !== "camp_collection") {
      setScheduleIntent((prev) => ({ ...prev, configureBlood: false }));
    }
    applySlotDetailPrune(selectedTypeCode, next ?? null, formData.consultation_mode);
  };

  const handleConsultationModeChange = (next: string | undefined) => {
    const leavingOffline =
      formData.consultation_mode === "offline" && next !== "offline";
    if (leavingOffline && sectionHasCabins("consultation")) {
      if (!confirmDiscardSection("consultation")) return;
    }
    setFormData((prev) => ({
      ...prev,
      consultation_mode: next,
    }));
    if (next !== "offline") {
      setScheduleIntent((prev) => ({ ...prev, configureConsult: false }));
    }
    applySlotDetailPrune(selectedTypeCode, formData.blood_collection_type, next ?? null);
  };

  const validateBasics = () => {
    const missingOrg = mode === "add" && !(formData.organization_id && formData.organization_id > 0);
    const missingDates = !formData.start_date || !formData.end_date;
    const missingType = !selectedTypeId;
    if (missingOrg || missingDates || missingType) {
      const parts: string[] = [];
      if (missingType) parts.push("engagement type");
      if (missingOrg) parts.push("organisation");
      if (missingDates) parts.push("start and end dates");
      setStepError(`Please fill required fields: ${parts.join(", ")}`);
      return false;
    }
    setStepError(null);
    return true;
  };

  const validateOfferings = () => {
    if (!selectedTypeId) {
      setStepError("Please select an engagement type");
      return false;
    }

    if (typeConfig.needsDiagnostic) {
      if (packageMode === "split") {
        const hasMale = !!(formData.diagnostic_package_id_male && formData.diagnostic_package_id_male > 0);
        const hasFemale = !!(formData.diagnostic_package_id_female && formData.diagnostic_package_id_female > 0);
        if (!hasMale || !hasFemale) {
          setStepError("Select both a male and a female diagnostic package");
          return false;
        }
      } else if (!(formData.diagnostic_package_id && formData.diagnostic_package_id > 0)) {
        setStepError("Select a diagnostic package");
        return false;
      }
    }

    if (typeConfig.needsAssessment && !(formData.assessment_package_id && formData.assessment_package_id > 0)) {
      setStepError("Select an assessment package");
      return false;
    }

    if (
      applyMetsightsProGate &&
      metsightsProPackageId &&
      formData.assessment_package_id === metsightsProPackageId &&
      !metsightsProAllowed
    ) {
      const scope =
        packageMode === "split" ? "the female diagnostic package" : "the diagnostic package";
      const missing =
        metsightsProMissingLabels.length > 0
          ? metsightsProMissingLabels.join(", ")
          : "LH, FSH, total testosterone";
      setStepError(
        `Metsights Pro requires ${missing} on ${scope}. Choose a different assessment or diagnostic package.`
      );
      return false;
    }

    if (typeConfig.needsBloodCollection && !formData.blood_collection_type) {
      setStepError("Select a blood collection mode (Home or Camp)");
      return false;
    }

    if (
      typeConfig.needsConsultation &&
      expertTypes.length > 0
    ) {
      const selected = expertTypes.some(
        (et) => !!(formData.consultations ?? {})[et.type_key]
      );
      if (!selected) {
        setStepError("Select at least 1 expert type");
        return false;
      }
    }

    if (typeConfig.needsConsultation && !formData.consultation_mode) {
      setStepError("Select a consultation mode (Online or Offline)");
      return false;
    }

    if (isCampCollectionProviderBlocked(formData.blood_collection_type, resolvedProviders)) {
      setStepError(CAMP_COLLECTION_HEALTHIANS_ONLY_MESSAGE);
      return false;
    }

    setStepError(null);
    return true;
  };

  const reviewBlockingErrors = useMemo(() => {
    const errors: string[] = [];
    if (isCampCollectionProviderBlocked(formData.blood_collection_type, resolvedProviders)) {
      errors.push(CAMP_COLLECTION_HEALTHIANS_ONLY_MESSAGE);
    }
    const missingOrg = mode === "add" && !(formData.organization_id && formData.organization_id > 0);
    const missingDates = !formData.start_date || !formData.end_date;
    const missingType = !selectedTypeId;
    if (missingOrg || missingDates || missingType) {
      errors.push("Complete required fields on Type & basics.");
    }
    return errors;
  }, [
    formData.blood_collection_type,
    formData.organization_id,
    formData.start_date,
    formData.end_date,
    mode,
    resolvedProviders,
    selectedTypeId,
  ]);

  const validateCurrentStep = () => {
    const ok =
      currentStepKey === "basics"
        ? validateBasics()
        : currentStepKey === "offerings"
          ? validateOfferings()
          : true;
    if (!ok) {
      scrollElementIntoView(stepErrorRef.current);
    }
    return ok;
  };

  const goToStep = (index: number) => {
    if (index < 0 || index >= steps.length) return;
    setStepError(null);
    setStepIndex(index);
  };

  const goNext = () => {
    if (!validateCurrentStep()) return;
    const nextIndex = Math.min(steps.length - 1, stepIndex + 1);
    setStepIndex(nextIndex);
    if (steps[nextIndex]?.key === "offerings" && formData.diagnostic_package_id) {
      void checkZoneId(
        formData.diagnostic_package_id,
        formData.latitude,
        formData.longitude,
        formData.pincode
      );
    }
  };

  const handleNotificationSetupLoaded = useCallback((setup: import("../../lib/api").EngagementNotificationSetup) => {
    const on = setup.events.filter((ev) => {
      const hasEngagement = ev.engagement_bindings.length > 0;
      const hasGlobal = ev.global_bindings.length > 0;
      return hasEngagement || hasGlobal;
    }).length;
    setNotificationSummary({ on, total: setup.events.length });
  }, []);

  const notificationProfileParams = useMemo(() => {
    if (!selectedTypeCode) return null;
    return {
      engagement_kind: selectedTypeCode,
      payment_type: formData.payment_type ?? "paid_by_group",
      blood_collection_type: typeConfig.needsBloodCollection
        ? formData.blood_collection_type ?? null
        : null,
      consultation_mode: typeConfig.needsConsultation ? formData.consultation_mode ?? null : null,
      auto_booking:
        typeConfig.needsBloodCollection &&
        formData.blood_collection_type !== "camp_collection" &&
        Boolean(formData.auto_booking),
    };
  }, [
    selectedTypeCode,
    formData.payment_type,
    formData.blood_collection_type,
    formData.consultation_mode,
    formData.auto_booking,
    typeConfig.needsBloodCollection,
    typeConfig.needsConsultation,
  ]);

  const notificationsReturnTo = useMemo(() => {
    const code = formData.engagement_code?.trim();
    if (mode === "edit" && code) {
      return `/engagements/${encodeURIComponent(code)}/edit?step=notifications`;
    }
    return "/engagements";
  }, [formData.engagement_code, mode]);

  const findStepIndex = (key: StepKey) => steps.findIndex((s) => s.key === key);

  const validateNotificationsStep = () => {
    setStepError(null);
    return true;
  };

  const validateForFinalSubmit = () => {
    if (!validateBasics()) {
      goToStep(findStepIndex("basics"));
      return false;
    }
    if (!validateOfferings()) {
      goToStep(findStepIndex("offerings"));
      return false;
    }
    if (!validateNotificationsStep()) {
      goToStep(findStepIndex("notifications"));
      return false;
    }
    return true;
  };

  const buildWizardPayload = (options?: { forStep?: StepKey }): EngagementCreate => {
    const saveStep = options?.forStep ?? currentStepKey;

    let consultations = formData.consultations ?? null;
    if (selectedTypeCode && !typeConfig.needsConsultation) {
      consultations = null;
    } else if (selectedTypeCode && expertTypes.length > 0) {
      consultations = Object.fromEntries(
        expertTypes.map((et) => [et.type_key, !!(formData.consultations ?? {})[et.type_key]]),
      );
    }

    const kind = selectedTypeCode;
    const prunedSlotDetail = slotDetailForSubmit(
      pruneSlotDetailForType(
        slotDetail,
        kind,
        formData.blood_collection_type,
        formData.consultation_mode,
      ),
    );

    const { notifications: _formNotifications, slot_detail: _formSlotDetail, ...formRest } =
      formData;

    return {
      ...formRest,
      consultations,
      ...(shouldIncludeSlotDetailInSave(saveStep) ? { slot_detail: prunedSlotDetail } : {}),
      assessment_package_id:
        kind && typeConfig.needsAssessment ? formData.assessment_package_id ?? null : null,
      diagnostic_package_id:
        kind && typeConfig.needsDiagnostic && packageMode === "single"
          ? formData.diagnostic_package_id ?? null
          : null,
      diagnostic_package_id_male:
        kind && typeConfig.needsDiagnostic && packageMode === "split"
          ? formData.diagnostic_package_id_male ?? null
          : null,
      diagnostic_package_id_female:
        kind && typeConfig.needsDiagnostic && packageMode === "split"
          ? formData.diagnostic_package_id_female ?? null
          : null,
      blood_collection_type: typeConfig.needsBloodCollection
        ? formData.blood_collection_type || null
        : null,
      consultation_mode: typeConfig.needsConsultation
        ? formData.consultation_mode || null
        : null,
      external_camp_id: offeringsVisibility.showHealthiansCampId
        ? formData.external_camp_id ?? null
        : null,
      healthians_zone_id: offeringsVisibility.clearHealthiansFields
        ? null
        : offeringsVisibility.keepHealthiansZoneId
          ? formData.healthians_zone_id ?? null
          : null,
      slot_duration: offeringsVisibility.showSlotDuration
        ? formData.slot_duration
        : formData.slot_duration > 0
          ? formData.slot_duration
          : 60,
      metsights_engagement_id: typeConfig.needsMetsights
        ? formData.metsights_engagement_id ?? null
        : null,
      create_profile_on_metsights: typeConfig.needsMetsights
        ? Boolean(formData.create_profile_on_metsights)
        : false,
      enroll_for_fitprint_full: typeConfig.needsFitPrint
        ? Boolean(formData.enroll_for_fitprint_full)
        : false,
      load_prev_assessment_questionnaires: typeConfig.needsAssessment
        ? Boolean(formData.load_prev_assessment_questionnaires)
        : false,
      load_prev_questionnaire_category_keys:
        typeConfig.needsAssessment && formData.load_prev_assessment_questionnaires
          ? selectedLoadPrevCategoryKeys
          : null,
      payment_type: formData.payment_type ?? "paid_by_group",
      auto_booking:
        typeConfig.needsBloodCollection &&
        formData.blood_collection_type !== "camp_collection" &&
        Boolean(formData.auto_booking),
    };
  };

  const handleFinalSubmit = () => {
    if (!validateForFinalSubmit()) return;
    onSubmit?.(buildWizardPayload({ forStep: "notifications" }));
  };

  const scheduleHasData = useMemo(() => {
    const pruned = slotDetailForSubmit(slotDetail);
    return pruned != null;
  }, [slotDetail]);

  const handleSaveAndNext = async () => {
    if (submitting) return;
    setSaveSuccessMessage(null);

    if (
      currentStepKey === "schedule" &&
      !scheduleHasData &&
      collectionDates.length === 0 &&
      !isLastStep
    ) {
      goNext();
      return;
    }

    if (!validateCurrentStep()) return;
    if (currentStepKey === "notifications" && !validateNotificationsStep()) {
      scrollElementIntoView(stepErrorRef.current);
      return;
    }

    if (isLastStep) {
      if (currentStepKey === "review") {
        if (reviewBlockingErrors.length > 0) {
          setStepError(reviewBlockingErrors.join(" "));
          scrollElementIntoView(stepErrorRef.current);
          return;
        }
        setStepError(null);
        onFinish?.();
        if (!onFinish && onSubmit) {
          onSubmit(buildWizardPayload({ forStep: "notifications" }));
        }
        return;
      }
      handleFinalSubmit();
      return;
    }

    const payload = buildWizardPayload({ forStep: currentStepKey });
    if (onSaveAndContinue) {
      const advanced = await onSaveAndContinue(payload, {
        onDeferredSuccess: goNext,
        step: currentStepKey,
      });
      if (advanced) {
        setSaveSuccessMessage("Saved");
        window.setTimeout(() => setSaveSuccessMessage(null), 2500);
        goNext();
      }
      return;
    }
    goNext();
  };

  const handleCancel = () => {
    if (formDirty && !confirmDiscardUnsavedChanges()) return;
    onClose();
  };

  const typeHint = getTypeHint(selectedTypeCode);
  const showOfferingsEmpty = selectedTypeCode && !hasOfferingsFields(selectedTypeCode);

  const saveAndNextLabel = (() => {
    if (submitting) return "Saving...";
    if (
      currentStepKey === "schedule" &&
      !scheduleHasData &&
      collectionDates.length === 0 &&
      !isLastStep
    ) {
      return "Skip";
    }
    if (currentStepKey === "review") return "Finish";
    return "Save and continue";
  })();

  if (variant === "modal" && !open) return null;

  const isPage = variant === "page";
  const shellClass = isPage
    ? "flex flex-col flex-1 min-h-0 min-w-0"
    : `flex flex-col min-h-0 min-w-0 ${sidePanelOpen ? "max-h-[calc(90vh-4.5rem)]" : "max-h-[calc(90vh-4.5rem)]"}`;
  const scrollClass = "flex-1 min-h-0 overflow-y-auto min-w-0";
  const footerClass =
    "shrink-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-3 border-t border-zinc-200 bg-white py-3";

  const formShell = (
    <div className={shellClass}>
      <div className={scrollClass}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
        }}
        className="space-y-6 min-w-0 pb-2"
      >
        <div className="flex items-center gap-2 min-w-0 overflow-x-auto pb-1 [&::-webkit-scrollbar]:h-1">
          {steps.map((item, index) => {
            const active = stepIndex === index;
            const done = stepIndex > index;
            return (
              <div key={item.key} className="flex items-center gap-2 flex-1 min-w-[5.5rem] shrink-0 sm:shrink sm:min-w-0">
                <button
                  type="button"
                  disabled={!done && !active}
                  onClick={() => done && goToStep(index)}
                  title={item.label}
                  className={`flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold shrink-0 transition-colors ${
                    active
                      ? "bg-zinc-900 text-white"
                      : done
                        ? "bg-zinc-200 text-zinc-800 hover:bg-zinc-300 cursor-pointer"
                        : "bg-zinc-100 text-zinc-400 cursor-default"
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5" aria-hidden /> : index + 1}
                </button>
                <span
                  title={item.label}
                  className={`text-xs font-medium truncate ${
                    active ? "text-zinc-900" : done ? "text-zinc-700" : "text-zinc-500"
                  }`}
                >
                  {item.label}
                </span>
                {index < steps.length - 1 && (
                  <div className="hidden sm:block flex-1 h-px bg-zinc-200" />
                )}
              </div>
            );
          })}
        </div>

        {stepError && (
          <p ref={stepErrorRef} className="text-sm text-red-600">
            {stepError}
          </p>
        )}
        {saveSuccessMessage ? (
          <p className="text-sm text-emerald-700">{saveSuccessMessage}</p>
        ) : null}

        {currentStepKey === "basics" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-zinc-700 mb-1">Engagement Type *</label>
              <select
                value={selectedTypeId ?? ""}
                onChange={(e) => handleTypeChange(Number(e.target.value))}
                className={inputClass}
                required
              >
                <option value="" disabled>
                  Select type
                </option>
                {engagementTypes
                  .filter((t) => t.is_active)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.display_name}
                    </option>
                  ))}
              </select>
              {typeHint && (
                <p className="text-xs text-zinc-500 mt-1">{typeHint}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">Name</label>
              <input
                type="text"
                value={formData.engagement_name ?? ""}
                onChange={(e) => setFormData({ ...formData, engagement_name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">Engagement Code</label>
              <input
                type="text"
                value={formData.engagement_code ?? ""}
                onChange={(e) => setFormData({ ...formData, engagement_code: e.target.value })}
                className={inputClass}
                placeholder="Auto-generated if left empty"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">
                Organisation{mode === "add" ? " *" : ""}
              </label>
              <select
                value={formData.organization_id ?? 0}
                onChange={(e) => setFormData({ ...formData, organization_id: Number(e.target.value) })}
                className={inputClass}
                required={mode === "add"}
              >
                <option value={0}>
                  {mode === "edit" ? "None (B2C / public)" : "Select organisation"}
                </option>
                {organizations.map((o) => (
                  <option key={o.organization_id} value={o.organization_id}>
                    {o.name ?? o.organization_id}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">Start date *</label>
              <input
                type="date"
                value={formData.start_date}
                onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                className={inputClass}
                required
              />
              <p className="text-xs text-zinc-500 mt-1">
                Same start date as other engagements from this organisation groups them into one camp.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">End date *</label>
              <input
                type="date"
                value={formData.end_date}
                onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                className={inputClass}
                required
              />
            </div>
          </div>
        )}

        {currentStepKey === "location" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-zinc-700 mb-1">Address</label>
              <AddressAutocomplete
                value={formData.address ?? ""}
                onChange={(address) => setFormData({ ...formData, address })}
                onSelect={applySuggestion}
                inputClassName={inputClass}
              />
            </div>
            {geocodeIncomplete ? (
              <p className="md:col-span-2 text-xs text-amber-700" data-testid="location-geocode-hint">
                We could not find the exact map location. Pick an address from the suggestions.
              </p>
            ) : null}
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">City</label>
              <input
                type="text"
                value={formData.city ?? ""}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">Pincode</label>
              <input
                type="text"
                value={formData.pincode ?? ""}
                onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">State</label>
              <input
                type="text"
                value={formData.state ?? ""}
                onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">Country</label>
              <input
                type="text"
                value={formData.country ?? ""}
                onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="button"
                onClick={() => setLocationMoreOpen((v) => !v)}
                className="flex items-center gap-2 text-sm font-medium text-zinc-800"
                data-testid="location-more-address-toggle"
              >
                {locationMoreOpen ? (
                  <ChevronDown className="w-4 h-4" aria-hidden />
                ) : (
                  <ChevronRight className="w-4 h-4" aria-hidden />
                )}
                More address details
              </button>
              {locationMoreOpen ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Sub locality</label>
                    <input
                      type="text"
                      value={formData.sub_locality ?? ""}
                      onChange={(e) => setFormData({ ...formData, sub_locality: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Landmark</label>
                    <input
                      type="text"
                      value={formData.landmark ?? ""}
                      onChange={(e) => setFormData({ ...formData, landmark: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {currentStepKey === "offerings" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-zinc-200 p-4 space-y-4">
              <h3 className="text-sm font-semibold text-zinc-900">Tests &amp; packages</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {showOfferingsEmpty && (
              <p className="md:col-span-2 text-sm text-zinc-500">
                No type-specific offerings for this engagement type.
                {!needsScheduleStep(
                  selectedTypeCode,
                  formData.blood_collection_type,
                  formData.consultation_mode,
                  scheduleIntent
                ) && (
                  <span> On-site scheduling is not used — continue to notifications.</span>
                )}
              </p>
            )}

            {typeConfig.needsDiagnostic && (
              <div className="md:col-span-2 space-y-3">
                <div>
                  <p className="block text-sm font-medium text-zinc-700 mb-2">Diagnostic package *</p>
                  <div className="flex flex-wrap gap-4 text-sm text-zinc-700">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="radio"
                        name="diagnostic-package-mode"
                        checked={packageMode === "single"}
                        onChange={() => {
                          setPackageMode("single");
                          setFormData((prev) => ({
                            ...prev,
                            diagnostic_package_id_male: undefined,
                            diagnostic_package_id_female: undefined,
                          }));
                        }}
                      />
                      One package
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="radio"
                        name="diagnostic-package-mode"
                        checked={packageMode === "split"}
                        onChange={() => {
                          setPackageMode("split");
                          setFormData((prev) => ({
                            ...prev,
                            diagnostic_package_id: undefined,
                          }));
                        }}
                      />
                      Male and female packages
                    </label>
                  </div>
                </div>
                {packageMode === "single" ? (
                  <DiagnosticPackageGroupProviderSelect
                    groups={diagnosticPackageGroups}
                    value={formData.diagnostic_package_id ?? null}
                    onChange={(id) => onDiagnosticPackageResolved(id, "single")}
                    bootstrapById={diagnosticBootstrapById}
                    groupLabel="Package"
                    emptyGroupLabel="Select package"
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <DiagnosticPackageGroupProviderSelect
                      groups={diagnosticPackageGroups}
                      value={formData.diagnostic_package_id_male ?? null}
                      onChange={(id) => onDiagnosticPackageResolved(id, "male")}
                      bootstrapById={diagnosticBootstrapById}
                      genderFilter="male"
                      groupLabel="Male package"
                      emptyGroupLabel="Select male package"
                    />
                    <DiagnosticPackageGroupProviderSelect
                      groups={diagnosticPackageGroups}
                      value={formData.diagnostic_package_id_female ?? null}
                      onChange={(id) => onDiagnosticPackageResolved(id, "female")}
                      bootstrapById={diagnosticBootstrapById}
                      genderFilter="female"
                      groupLabel="Female package"
                      emptyGroupLabel="Select female package"
                    />
                  </div>
                )}
              </div>
            )}

            {typeConfig.needsAssessment && (
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-zinc-700 mb-1">
                  Assessment package *
                </label>
                <select
                  value={formData.assessment_package_id ?? 0}
                  onChange={(e) =>
                    setFormData({ ...formData, assessment_package_id: Number(e.target.value) })
                  }
                  className={inputClass}
                >
                  <option value={0}>Select package</option>
                  {assessmentPackages.map((p) => {
                    const isPro =
                      (p.package_code ?? "").trim() === METSIGHTS_PRO_PACKAGE_CODE;
                    const disabled =
                      applyMetsightsProGate && isPro && proGateResolved && !metsightsProAllowed;
                    const label = p.display_name ?? p.package_code ?? String(p.package_id);
                    return (
                      <option key={p.package_id} value={p.package_id} disabled={disabled}>
                        {label}
                        {disabled
                          ? " (needs LH, FSH, total testosterone on diagnostic package)"
                          : ""}
                      </option>
                    );
                  })}
                </select>
                {applyMetsightsProGate &&
                  typeConfig.needsDiagnostic &&
                  metsightsProPackageId != null && (
                  <p className="text-xs text-zinc-500 mt-1">
                    {proGateLoading
                      ? "Checking diagnostic package for Metsights Pro hormones…"
                      : !proGatePackageId
                        ? packageMode === "split"
                          ? "Select the female diagnostic package before choosing Metsights Pro."
                          : "Select a diagnostic package before choosing Metsights Pro."
                        : metsightsProMissingLabels.length > 0
                          ? `Metsights Pro needs LH, FSH, and total testosterone on ${
                              packageMode === "split"
                                ? "the female diagnostic package"
                                : "this diagnostic package"
                            }. Missing: ${metsightsProMissingLabels.join(", ")}.`
                          : "This diagnostic package includes the hormones required for Metsights Pro."}
                  </p>
                )}
              </div>
            )}

            {typeConfig.needsAssessment && (
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-zinc-700 mb-1">
                  Load previous assessment questionnaires
                </label>
                <div className="flex gap-5 py-2">
                  <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
                    <input
                      type="radio"
                      name="load_prev_assessment_questionnaires"
                      checked={Boolean(formData.load_prev_assessment_questionnaires)}
                      onChange={() =>
                        setFormData({
                          ...formData,
                          load_prev_assessment_questionnaires: true,
                          load_prev_questionnaire_category_keys:
                            formData.load_prev_questionnaire_category_keys?.length
                              ? formData.load_prev_questionnaire_category_keys
                              : [...DEFAULT_LOAD_PREV_QUESTIONNAIRE_CATEGORY_KEYS],
                        })
                      }
                    />
                    Yes
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
                    <input
                      type="radio"
                      name="load_prev_assessment_questionnaires"
                      checked={!formData.load_prev_assessment_questionnaires}
                      onChange={() =>
                        setFormData({ ...formData, load_prev_assessment_questionnaires: false })
                      }
                    />
                    No
                  </label>
                </div>
                <p className="text-xs text-zinc-500 mt-1">
                  On onboard, copy questionnaire answers from the user&apos;s latest prior Metsights
                  Basic or Pro assessment into the new assessment instance. Vitals and blood-parameter
                  answers are not copied.
                </p>
                {Boolean(formData.load_prev_assessment_questionnaires) && (
                  <div className="mt-3 space-y-3 rounded-lg border border-zinc-200 p-3">
                    <p className="text-xs font-medium text-zinc-700">
                      Categories to copy from previous engagement
                    </p>
                    {(["metsights", "supershyft"] as const).map((group) => {
                      const rows =
                        group === "metsights"
                          ? loadPrevCategoriesByGroup.metsights
                          : loadPrevCategoriesByGroup.supershyft;
                      if (rows.length === 0) return null;
                      return (
                        <div key={group}>
                          <p className="text-xs text-zinc-500 mb-1 capitalize">{group}</p>
                          <div className="flex flex-wrap gap-x-4 gap-y-2">
                            {rows.map((cat) => (
                              <label
                                key={cat.category_id}
                                className="inline-flex items-center gap-2 text-sm text-zinc-700"
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedLoadPrevCategoryKeys.includes(cat.category_key)}
                                  onChange={() => toggleLoadPrevCategoryKey(cat.category_key)}
                                />
                                {cat.display_name || cat.category_key}
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {typeConfig.needsConsultation && expertTypes.length > 0 && (
              <div className="md:col-span-2 space-y-2">
                <label className="block text-sm font-medium text-zinc-700">Expert consultations *</label>
                <p className="text-xs text-zinc-500">Select at least 1 expert type</p>
                <div className="flex flex-wrap gap-3">
                  {expertTypes.map((et) => (
                    <label
                      key={et.type_key}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-zinc-300 bg-zinc-50 text-sm cursor-pointer hover:bg-zinc-100 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={!!(formData.consultations ?? {})[et.type_key]}
                        onChange={(e) =>
                          setFormData((prev) => ({
                            ...prev,
                            consultations: {
                              ...(prev.consultations ?? {}),
                              [et.type_key]: e.target.checked,
                            },
                          }))
                        }
                        className="w-4 h-4"
                      />
                      {et.type}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {typeConfig.needsConsultation && (
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-zinc-700 mb-1">
                  Consultation mode *
                </label>
                <select
                  value={formData.consultation_mode ?? ""}
                  onChange={(e) => handleConsultationModeChange(e.target.value || undefined)}
                  className={inputClass}
                >
                  {CONSULTATION_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-zinc-500 mt-1">
                  Offline uses on-site consultation cabins. Online uses each expert&apos;s calendar.
                </p>
              </div>
            )}

            {typeConfig.needsBloodCollection && (
              <div className="md:col-span-2">
                <FieldLabel
                  required
                  help="Home: the lab visits each person at home and they pick their own slot. Camp: lab staff collect samples at the venue on camp days."
                >
                  How will blood be collected?
                </FieldLabel>
                <select
                  value={formData.blood_collection_type ?? ""}
                  onChange={(e) => handleBloodModeChange(e.target.value || undefined)}
                  className={inputClass}
                  data-testid="blood-collection-mode"
                >
                  {BLOOD_COLLECTION_TYPE_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      disabled={
                        opt.value === "camp_collection" && !resolvedProviders.campCollectionAllowed
                      }
                    >
                      {opt.label}
                      {opt.value === "camp_collection" && !resolvedProviders.campCollectionAllowed
                        ? " (Healthians packages only)"
                        : ""}
                    </option>
                  ))}
                </select>
                {(() => {
                  const guide = formData.blood_collection_type
                    ? getProviderGuide(resolvedProviders.primary, formData.blood_collection_type)
                    : null;
                  if (!formData.blood_collection_type) {
                    return (
                      <p className="text-xs text-zinc-500 mt-1">
                        {resolvedProviders.primary === "other"
                          ? "Pick a diagnostic package first: it decides which lab partner and collection options are available."
                          : `Lab partner: ${diagnosticProviderDisplayName(resolvedProviders.primary)}.${
                              resolvedProviders.campCollectionAllowed ? "" : " Camp collection needs a Healthians package."
                            }`}
                      </p>
                    );
                  }
                  if (!guide || isCampCollectionProviderBlocked(formData.blood_collection_type, resolvedProviders)) return null;
                  return (
                    <Callout tone="info" className="mt-2" title={guide.summary}>
                      {guide.needs.length ? (
                        <>
                          <span className="font-medium">You will need:</span>
                          <ul className="mt-0.5 list-disc pl-4">
                            {guide.needs.map((n) => (
                              <li key={n}>{n}</li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                      {guide.automatic.length ? (
                        <p className={guide.needs.length ? "mt-1" : ""}>
                          <span className="font-medium">Handled automatically:</span> {guide.automatic.join("; ")}.
                        </p>
                      ) : null}
                    </Callout>
                  );
                })()}
                {resolvedProviders.providersDiffer ? (
                  <p className="text-xs text-amber-700 mt-1">
                    Male and female packages use different providers. Camp collection requires both to
                    be Healthians.
                  </p>
                ) : null}
                {isCampCollectionProviderBlocked(formData.blood_collection_type, resolvedProviders) ? (
                  <p className="text-xs text-red-600 mt-1" data-testid="camp-provider-error">
                    {CAMP_COLLECTION_HEALTHIANS_ONLY_MESSAGE}
                  </p>
                ) : null}
              </div>
            )}

            {offeringsVisibility.showHealthiansCampId ? (
              <div className="md:col-span-2">
                <FieldLabel
                  help="Healthians creates a camp on their side and shares its ID. Camp-day barcode bookings fail without it. You can save now and add it later."
                >
                  Healthians camp ID <span className="text-xs font-normal text-amber-700">(needed before camp day)</span>
                </FieldLabel>
                <input
                  type="number"
                  value={formData.external_camp_id ?? ""}
                  onChange={(e) =>
                    setFormData({ ...formData, external_camp_id: toNumberOrNull(e.target.value) })
                  }
                  className={inputClass}
                  placeholder="e.g. 48213"
                  data-testid="healthians-camp-id"
                />
                {formData.external_camp_id == null ? (
                  <p className="mt-1 text-xs text-amber-700">
                    Not added yet. Ask Healthians for the camp ID and add it before the first camp day.
                  </p>
                ) : null}
              </div>
            ) : null}

            {offeringsVisibility.showHealthiansZoneStatus ? (
              <div className="md:col-span-2" data-testid="healthians-zone-status">
                <FieldLabel help="Checks with Healthians that they can send staff to the camp venue address from the Location step.">
                  Can Healthians reach the venue?
                </FieldLabel>
                {zoneLoading ? (
                  <p className="text-xs text-zinc-500 mt-1">Checking serviceability…</p>
                ) : zoneMessage ? (
                  <p
                    className={`mt-1 text-xs ${
                      zoneMessageTone === "success"
                        ? "text-green-700"
                        : zoneMessageTone === "error"
                          ? "text-red-600"
                          : "text-amber-700"
                    }`}
                  >
                    {zoneMessage}
                  </p>
                ) : (
                  <p className="text-xs text-amber-700 mt-1">
                    Add the venue address and pincode in the Location step to check this.
                  </p>
                )}
              </div>
            ) : null}

              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 p-4 space-y-4">
              <h3 className="text-sm font-semibold text-zinc-900">Who pays and how</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <FieldLabel
                required
                help="Organisation: the company pays, participants are not charged. Patient: each participant pays in the app before booking."
              >
                Who pays?
              </FieldLabel>
              <select
                value={formData.payment_type ?? "paid_by_group"}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    payment_type: e.target.value as EngagementCreate["payment_type"],
                  })
                }
                className={inputClass}
              >
                {PAYMENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {offeringsVisibility.showSlotDuration ? (
              <div className="md:col-span-2">
                <FieldLabel help="Used when a participant's slot end time cannot be found from a cabin. Each cabin sets its own slot length in the Schedule step.">
                  Fallback slot length (minutes)
                </FieldLabel>
                <input
                  type="number"
                  min={1}
                  max={480}
                  value={formData.slot_duration}
                  onChange={(e) => setFormData({ ...formData, slot_duration: Number(e.target.value) })}
                  className={inputClass}
                  data-testid="engagement-slot-duration"
                />
                <p className="text-xs text-zinc-500 mt-1">
                  Cabins set their own slot length in the Schedule step; this is only a fallback.
                </p>
              </div>
            ) : null}

            {typeConfig.needsBloodCollection ? (
              <div className="md:col-span-2">
                <div className="flex items-center justify-between gap-3">
                  <label className="text-sm font-medium text-zinc-700" htmlFor="auto-booking-switch">
                    Auto booking
                  </label>
                  <BooleanSwitch
                    id="auto-booking-switch"
                    data-testid="auto-booking-switch"
                    checked={Boolean(formData.auto_booking)}
                    disabled={formData.blood_collection_type === "camp_collection"}
                    onChange={(next) => setFormData({ ...formData, auto_booking: next })}
                  />
                </div>
                <p className="text-xs text-zinc-500 mt-1">
                  {formData.blood_collection_type === "camp_collection"
                    ? "Not used for camp collection: samples are booked by barcode on camp day."
                    : "On: the lab booking is made as soon as the person is onboarded (or pays). Off: the team books each test."}
                </p>
              </div>
            ) : null}
              </div>
            </div>

            {(showBloodScheduleOption || showConsultScheduleOption || showOnlineConsultInfo) && (
              <div className="rounded-xl border border-zinc-200 p-4 space-y-3" data-testid="onsite-schedule-card">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900">Camp days &amp; cabins</h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Tick to add a schedule step where you pick camp dates, cabins and time slots. You can
                    also skip it now and add or copy a schedule later.
                  </p>
                </div>

                {mode === "edit" && (slotSummary.bloodCabins > 0 || slotSummary.consultCabins > 0) && (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
                    This engagement has{" "}
                    {[
                      slotSummary.bloodCabins > 0
                        ? `${slotSummary.bloodDates} blood date${slotSummary.bloodDates === 1 ? "" : "s"}, ${slotSummary.bloodCabins} cabin${slotSummary.bloodCabins === 1 ? "" : "s"}`
                        : null,
                      slotSummary.consultCabins > 0
                        ? `${slotSummary.consultDates} consultation date${slotSummary.consultDates === 1 ? "" : "s"}, ${slotSummary.consultCabins} cabin${slotSummary.consultCabins === 1 ? "" : "s"}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    {" "}configured.
                  </div>
                )}

                {showOnlineConsultInfo && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 flex gap-2">
                    <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <p className="text-xs text-blue-800">
                      Online consultations use each expert&apos;s calendar — no on-site consultation
                      cabins are needed.
                    </p>
                  </div>
                )}

                {showBloodScheduleOption && (
                  <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3 cursor-pointer hover:bg-zinc-50">
                    <input
                      type="checkbox"
                      checked={scheduleIntent.configureBlood}
                      onChange={(e) =>
                        handleScheduleIntentChange("configureBlood", e.target.checked)
                      }
                      className="w-4 h-4 mt-0.5"
                    />
                    <div>
                      <p className="text-sm font-medium text-zinc-900">Set up blood-test camp days now</p>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Dates, cabins and time slots where lab staff collect samples.
                      </p>
                    </div>
                  </label>
                )}

                {showConsultScheduleOption && (
                  <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3 cursor-pointer hover:bg-zinc-50">
                    <input
                      type="checkbox"
                      checked={scheduleIntent.configureConsult}
                      onChange={(e) =>
                        handleScheduleIntentChange("configureConsult", e.target.checked)
                      }
                      className="w-4 h-4 mt-0.5"
                    />
                    <div>
                      <p className="text-sm font-medium text-zinc-900">Set up consultation days now</p>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Dates, cabins and time slots where experts meet participants on site.
                      </p>
                    </div>
                  </label>
                )}
              </div>
            )}

            {(typeConfig.needsMetsights || typeConfig.needsFitPrint) && (
            <div className="rounded-xl border border-zinc-200 p-4">
              <button
                type="button"
                onClick={() => setIntegrationsCardOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-sm font-semibold text-zinc-900"
                data-testid="integrations-card-toggle"
              >
                <span className="flex items-center gap-1.5">
                  Partner app settings
                  <span className="text-xs font-normal text-zinc-500">(Metsights, FitPrint)</span>
                </span>
                {integrationsCardOpen ? (
                  <ChevronDown className="w-4 h-4" aria-hidden />
                ) : (
                  <ChevronRight className="w-4 h-4" aria-hidden />
                )}
              </button>
              {(integrationsCardOpen || typeConfig.needsMetsights || typeConfig.needsFitPrint) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            {typeConfig.needsMetsights && (
              <>
                <div>
                  <FieldLabel optional help="If this camp also exists in Metsights, paste its engagement ID so participants are registered there automatically.">
                    Metsights engagement ID
                  </FieldLabel>
                  <input
                    type="text"
                    value={formData.metsights_engagement_id ?? ""}
                    onChange={(e) =>
                      setFormData({ ...formData, metsights_engagement_id: e.target.value })
                    }
                    className={inputClass}
                    placeholder="Leave empty if not using a Metsights engagement"
                  />
                </div>
                <div>
                  <FieldLabel help="Yes: each participant gets a Metsights profile when they are onboarded, so their questionnaire and reports sync.">
                    Create Metsights profile for each participant?
                  </FieldLabel>
                  <div className="flex gap-5 py-2">
                    <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
                      <input
                        type="radio"
                        name="create_profile_on_metsights"
                        checked={Boolean(formData.create_profile_on_metsights)}
                        onChange={() => setFormData({ ...formData, create_profile_on_metsights: true })}
                      />
                      Yes
                    </label>
                    <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
                      <input
                        type="radio"
                        name="create_profile_on_metsights"
                        checked={!formData.create_profile_on_metsights}
                        onChange={() => setFormData({ ...formData, create_profile_on_metsights: false })}
                      />
                      No
                    </label>
                  </div>
                  {Boolean(formData.create_profile_on_metsights) && (
                    <p className="text-xs text-zinc-500 mt-1">
                      {(formData.metsights_engagement_id ?? "").trim()
                        ? "Users will be registered to the Metsights engagement on onboarding."
                        : "A standalone Metsights profile will be created for each user on onboarding (no engagement registration)."}
                    </p>
                  )}
                </div>
              </>
            )}

            {typeConfig.needsFitPrint && (
              <div>
                <FieldLabel help="Yes: participants are enrolled in the full FitPrint programme and get a FitPrint report.">
                  Enrol participants in FitPrint Full?
                </FieldLabel>
                <div className="flex gap-5 py-2">
                  <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
                    <input
                      type="radio"
                      name="enroll_for_fitprint_full"
                      checked={Boolean(formData.enroll_for_fitprint_full)}
                      onChange={() => setFormData({ ...formData, enroll_for_fitprint_full: true })}
                    />
                    Yes
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
                    <input
                      type="radio"
                      name="enroll_for_fitprint_full"
                      checked={!formData.enroll_for_fitprint_full}
                      onChange={() => setFormData({ ...formData, enroll_for_fitprint_full: false })}
                    />
                    No
                  </label>
                </div>
              </div>
            )}

              </div>
              )}
            </div>
            )}
          </div>
        )}

        {currentStepKey === "schedule" && (
          <EngagementScheduleStep
            kind={selectedTypeCode}
            bloodCollectionType={formData.blood_collection_type}
            consultationMode={formData.consultation_mode}
            scheduleIntent={scheduleIntent}
            startDate={formData.start_date}
            endDate={formData.end_date}
            organizationId={formData.organization_id}
            currentEngagementId={mode === "edit" ? engagementId ?? null : null}
            slotDetail={slotDetail}
            dates={collectionDates}
            onDatesChange={setCollectionDates}
            onSlotDetailChange={setSlotDetail}
            expertTypes={expertTypes}
            onSidePanelChange={setSidePanelOpen}
          />
        )}

        {currentStepKey === "notifications" && (
          <EngagementNotificationSetupPanel
            engagementId={mode === "edit" ? engagementId ?? null : null}
            profileParams={notificationProfileParams}
            returnTo={notificationsReturnTo}
            diagnosticProvider={diagnosticProviderDisplayName(resolvedProviders.primary)}
            needsBlood={typeConfig.needsBloodCollection}
            needsConsultation={typeConfig.needsConsultation}
            paymentType={formData.payment_type}
            autoBooking={Boolean(formData.auto_booking)}
            onSetupLoaded={handleNotificationSetupLoaded}
          />
        )}

        {currentStepKey === "review" && (
          <EngagementWizardReviewStep
            formData={{ ...formData, slot_detail: slotDetailForSubmit(slotDetail) }}
            organizationName={
              organizations.find((o) => o.organization_id === formData.organization_id)?.name ?? null
            }
            needsBlood={typeConfig.needsBloodCollection}
            selectedTypeLabel={
              engagementTypes.find((t) => t.id === selectedTypeId)?.display_name ?? null
            }
            packageLabels={{
              single:
                packageMode === "single" && formData.diagnostic_package_id
                  ? diagnosticBootstrapById.get(formData.diagnostic_package_id)?.package_name ??
                    `Package #${formData.diagnostic_package_id}`
                  : undefined,
              male:
                formData.diagnostic_package_id_male
                  ? diagnosticBootstrapById.get(formData.diagnostic_package_id_male)?.package_name ??
                    `Package #${formData.diagnostic_package_id_male}`
                  : undefined,
              female:
                formData.diagnostic_package_id_female
                  ? diagnosticBootstrapById.get(formData.diagnostic_package_id_female)?.package_name ??
                    `Package #${formData.diagnostic_package_id_female}`
                  : undefined,
            }}
            providers={resolvedProviders}
            scheduleIntent={scheduleIntent}
            selectedTypeCode={selectedTypeCode}
            notificationSummary={notificationSummary}
            blockingErrors={reviewBlockingErrors}
            steps={steps}
            onEditStep={(key) => goToStep(findStepIndex(key))}
          />
        )}

      </form>
      </div>
      <div className={footerClass}>
        <div className="flex gap-2 w-full sm:w-auto">
          {stepIndex > 0 ? (
            <button
              type="button"
              onClick={() => goToStep(stepIndex - 1)}
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
              data-testid="engagement-wizard-back"
            >
              Back
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleCancel}
            disabled={submitting}
            className="w-full sm:w-auto px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
        <button
          type="button"
          onClick={() => void handleSaveAndNext()}
          disabled={
            submitting || (currentStepKey === "review" && reviewBlockingErrors.length > 0)
          }
          className="w-full sm:w-auto px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
          data-testid="engagement-wizard-primary"
        >
          {saveAndNextLabel}
        </button>
      </div>
    </div>
  );

  if (isPage) {
    return (
      <div className="flex flex-col min-h-[calc(100vh-10rem)] max-w-3xl mx-auto w-full min-w-0 overflow-x-hidden">
        {formShell}
      </div>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "add" ? "Add Engagement" : "Edit Engagement"}
      maxWidthClassName="max-w-3xl"
      lockBodyScroll={sidePanelOpen}
    >
      {formShell}
    </Modal>
  );
}

export function EngagementFormModal(props: EngagementFormWizardProps) {
  return <EngagementFormWizard variant="modal" {...props} />;
}

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { EntityLink, entityPath } from "./links";
import { Search, Loader2, Users, Download, Trash2, AlertTriangle, Bell, X, Pencil, TestTubes, Brain, Send, Clock, ChevronDown, FileX, MousePointerClick } from "lucide-react";
import { Modal } from "./Modal";
import { describeChunkFailures, runChunked } from "../../lib/chunkedBulk";
import { ParticipantBloodCollectionsDrawer } from "./ParticipantBloodCollectionsDrawer";
import {
  applyParticipantBookingId,
  applyParticipantCollectedAt,
  formatCollectedAtDisplay,
  formatCollectedAtForDatetimeLocal,
  parseDatetimeLocalToIso,
  pickCurrentBloodBooking,
  summarizeBloodCollections,
} from "../../lib/bloodCollectionsSummary";
import {
  ExportSelectedParticipantsDialog,
  logThenDownloadParticipantsExport,
} from "./ExportSelectedParticipantsDialog";
import { usePermissions } from "../../contexts/PermissionContext";
import { useAuth } from "../../contexts/AuthContext";
import { UserDetailsModal } from "./UserDetailsModal";
import {
  participantsApi,
  engagementsApi,
  organizationsApi,
  expertTypesApi,
  exportLogsApi,
  type ExportSourceKind,
  type Participant,
  type Engagement,
  type OrganizationDepartment,
  type ExpertTypeItem,
  type ConsultationPreference,
  type PublicSlotDetail,
  type EngagementParticipantStats,
  type EngagementDataCompletenessResponse,
  type RosterColumnPreset,
  type RosterQuestionnaireColumn,
  type ParticipantListQueryParams,
  type LoadBloodReportsResult,
  type LoadBioaiReportsResult,
  type RemoveReportsResult,
  engagementAssessmentPackagesApi,
  type EngagementAssessmentPackageSummary,
  getApiError,
  getApiErrorDetails,
} from "../../lib/api";
import { EngagementNotificationModal } from "../../features/engagements/EngagementNotificationModal";
import {
  estimatePushSeconds,
  formatPushEstimatedTime,
  isPushableAssessmentPackage,
  pushCategoriesForTypeCode,
} from "../../features/engagements/engagementOperationsUtils";
import {
  fetchInstancesForPush,
  formatSkipReasons,
  runPushQuestionnairesBatch,
} from "../../features/engagements/pushQuestionnairesBatch";
import {
  getAvailableCabins,
  getAvailableDates,
  getAvailableSlots,
  hasConfiguredBloodCollectionSchedule,
  isScheduleCombinationAvailable,
  normalizeSlotToHhmm,
} from "../../features/engagements/bloodCollectionScheduleUtils";
import { CompletenessSummaryCard } from "../../features/engagements/engagementCompletenessUi";
import { ParticipantClinicalDrawer } from "../../features/engagements/ParticipantClinicalDrawer";
import {
  ParticipantRosterExpandRow,
  QuestionnaireCategoryCell,
  RosterBioAiCells,
  RosterBloodCells,
  RosterFitprintCells,
  RosterExpandToggle,
} from "../../features/engagements/participantRosterUi";
import {
  isParticipantUnpaid,
  partitionEligibleParticipants,
  paymentSkipSummaryLine,
  PARTICIPANT_UNPAID_TOOLTIP,
} from "../../lib/participantPaid";
import { ParticipantUnpaidBadge } from "./ParticipantUnpaidBadge";

function parsePublicSlotDetail(raw: unknown): PublicSlotDetail | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as PublicSlotDetail;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object") {
    return raw as PublicSlotDetail;
  }
  return null;
}

type ParticipantsBootstrapResponse = Awaited<
  ReturnType<typeof participantsApi.bootstrap>
>;

/** When the combined bootstrap route fails (timeout, missing deploy), load the same data via legacy endpoints. */
async function fetchEngagementParticipantsBootstrap(
  engagementId: number,
  options: { limit: number; includeExpertTypes: boolean; page?: number }
): Promise<ParticipantsBootstrapResponse> {
  const page = options.page ?? 1;
  try {
    return await participantsApi.bootstrap(engagementId, {
      page,
      limit: options.limit,
      include_expert_types: options.includeExpertTypes,
      include_roster_progress: true,
      include_questionnaire_maps: page === 1,
    });
  } catch (bootstrapErr) {
    const listRes = await participantsApi.byEngagementId(engagementId, {
      page,
      limit: options.limit,
    });
    const chunk = listRes.data.data ?? [];
    const listMeta = listRes.data.meta;
    if (page > 1) {
      return {
        data: {
          data: {
            participants: chunk,
          },
          meta: {
            page: listMeta?.page ?? page,
            limit: listMeta?.limit ?? options.limit,
            total: listMeta?.total ?? chunk.length,
          },
        },
      } as unknown as ParticipantsBootstrapResponse;
    }
    try {
      const [filterRes, bookingRes, engRes] = await Promise.all([
        participantsApi.filterOptions(engagementId),
        participantsApi.bookingDates(engagementId),
        engagementsApi.get(engagementId),
      ]);
      const eng = engRes.data.data;
      let organization: Record<string, unknown> | null = null;
      const orgId = eng.organization_id ?? null;
      if (orgId != null) {
        try {
          const orgRes = await organizationsApi.get(orgId);
          organization = orgRes.data.data as unknown as Record<string, unknown>;
        } catch {
          /* org details optional for list view */
        }
      }
      let expert_types: ExpertTypeItem[] | undefined;
      if (options.includeExpertTypes) {
        try {
          const typesRes = await expertTypesApi.list();
          expert_types = typesRes.data.data;
        } catch {
          /* expert types optional */
        }
      }
      return {
        data: {
          data: {
            engagement: {
              engagement_id: eng.engagement_id,
              engagement_name: eng.engagement_name,
              engagement_code: eng.engagement_code,
              organization_id: orgId,
              consultations: eng.consultations,
              public_slot_detail: eng.public_slot_detail,
              blood_collection_type: eng.blood_collection_type,
              payment_type: eng.payment_type,
            },
            organization,
            booking_dates: bookingRes.data.data,
            filter_options: filterRes.data.data,
            participants: chunk,
            expert_types,
          },
          meta: {
            page: listMeta?.page ?? 1,
            limit: listMeta?.limit ?? options.limit,
            total: listMeta?.total ?? chunk.length,
          },
        },
      } as unknown as ParticipantsBootstrapResponse;
    } catch {
      throw bootstrapErr;
    }
  }
}

type ScheduleDraft = {
  engagement_date: string;
  blood_collection_cabin: string;
  slot_start_time: string;
};

// ─── Types ────────────────────────────────────────────────────────────────────

type Source =
  | { kind: "engagement-id"; engagementId: number; name?: string }
  | { kind: "engagement-code"; code: string; name?: string }
  | { kind: "public" }
  | { kind: "organization"; orgId: number; orgName?: string }
  | { kind: "camp"; campNo: number; campName?: string; organizationId: number };

interface ParticipantsModalProps {
  open: boolean;
  onClose: () => void;
  source: Source;
  variant?: "modal" | "page";
}

type BoolFilter = "all" | "yes" | "no";
type ReportsReadyFilter = "all" | "bio_ai" | "blood" | "both" | "missing";

interface ColumnFilters {
  engagementDate: string;
  bookingDate: string;
  department: string;
  bookingId: BoolFilter;
  reportsReady: ReportsReadyFilter;
  consultationFilters: Record<string, BoolFilter>;
}

const DEFAULT_COLUMN_FILTERS: ColumnFilters = {
  engagementDate: "",
  bookingDate: "",
  department: "",
  bookingId: "all",
  reportsReady: "all",
  consultationFilters: {},
};

function columnFiltersAreDefault(filters: ColumnFilters): boolean {
  return (
    !filters.engagementDate &&
    !filters.bookingDate &&
    !filters.department &&
    filters.bookingId === "all" &&
    filters.reportsReady === "all" &&
    Object.keys(filters.consultationFilters).length === 0
  );
}

const PARTICIPANTS_PAGE_SIZE = 50;
/** Chunk size for load blood/BioAI requests — small enough for visible progress. */
const LOAD_REPORTS_CHUNK_SIZE = 10;

function chunkIds(ids: number[], size: number): number[][] {
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

function mergeLoadReportsResults(
  results: LoadBloodReportsResult[]
): LoadBloodReportsResult | null {
  if (results.length === 0) return null;
  const first = results[0];
  return {
    as_of: first.as_of,
    engagement_id: first.engagement_id,
    matched: results.reduce((sum, r) => sum + r.matched, 0),
    loaded: results.reduce((sum, r) => sum + r.loaded, 0),
    notified: results.reduce((sum, r) => sum + r.notified, 0),
    skipped: results.reduce((sum, r) => sum + r.skipped, 0),
    failed: results.reduce((sum, r) => sum + r.failed, 0),
    dry_run: results.some((r) => r.dry_run),
    details: results.flatMap((r) => r.details ?? []),
  };
}

function mergeRemoveReportsResults(
  results: RemoveReportsResult[]
): RemoveReportsResult | null {
  if (results.length === 0) return null;
  return {
    removed: results.reduce((sum, r) => sum + r.removed, 0),
    users_processed: results.reduce((sum, r) => sum + r.users_processed, 0),
    users_with_no_reports: results.reduce((sum, r) => sum + r.users_with_no_reports, 0),
  };
}

function buildParticipantQueryParams(
  page: number,
  search: string,
  columnFilters: ColumnFilters
): ParticipantListQueryParams {
  const params: ParticipantListQueryParams = {
    page,
    limit: PARTICIPANTS_PAGE_SIZE,
  };
  const trimmedSearch = search.trim();
  if (trimmedSearch) params.search = trimmedSearch;
  if (columnFilters.engagementDate) params.engagement_date = columnFilters.engagementDate;
  if (columnFilters.bookingDate) params.booking_date = columnFilters.bookingDate;
  if (columnFilters.department) params.department = columnFilters.department;
  if (columnFilters.bookingId !== "all") params.has_booking_id = columnFilters.bookingId;
  if (columnFilters.reportsReady !== "all") params.reports_ready = columnFilters.reportsReady;
  for (const [key, filter] of Object.entries(columnFilters.consultationFilters)) {
    if (filter !== "all") params[`consultation_${key}`] = filter;
  }
  return params;
}

function buildParticipantStatsParams(
  search: string,
  columnFilters: ColumnFilters
): Omit<ParticipantListQueryParams, "page" | "limit"> {
  const params = buildParticipantQueryParams(
    1,
    search,
    columnFilters
  );
  return Object.fromEntries(
    Object.entries(params).filter(([key]) => key !== "page" && key !== "limit")
  ) as Omit<ParticipantListQueryParams, "page" | "limit">;
}

async function resolveSelectedParticipants(
  engagementId: number,
  selectedUserIds: Set<number>,
  loadedParticipants: Participant[],
  filterParams: Omit<ParticipantListQueryParams, "page" | "limit">
): Promise<Participant[]> {
  const found = new Map<number, Participant>();
  for (const participant of loadedParticipants) {
    if (selectedUserIds.has(participant.user_id)) {
      found.set(participant.user_id, participant);
    }
  }
  if (found.size >= selectedUserIds.size) {
    return Array.from(selectedUserIds)
      .map((id) => found.get(id))
      .filter((participant): participant is Participant => participant != null);
  }

  let page = 1;
  let listTotal = Infinity;
  while (found.size < selectedUserIds.size && (page - 1) * PARTICIPANTS_PAGE_SIZE < listTotal) {
    const response = await participantsApi.byEngagementId(engagementId, {
      ...filterParams,
      page,
      limit: PARTICIPANTS_PAGE_SIZE,
    });
    const chunk = response.data.data ?? [];
    listTotal = Number(response.data.meta?.total ?? chunk.length);
    for (const participant of chunk) {
      if (selectedUserIds.has(participant.user_id)) {
        found.set(participant.user_id, participant);
      }
    }
    if (chunk.length === 0) break;
    page += 1;
  }

  return Array.from(selectedUserIds)
    .map((id) => found.get(id))
    .filter((participant): participant is Participant => participant != null);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fullName(p: Participant): string {
  return [p.first_name, p.last_name].filter(Boolean).join(" ") || "—";
}

function modalTitle(source: Source): string {
  switch (source.kind) {
    case "engagement-id":
      return `Participants — ${source.name || `Engagement #${source.engagementId}`}`;
    case "engagement-code":
      return `Participants — ${source.name || source.code}`;
    case "public":
      return "Participants — Public (B2C)";
    case "organization":
      return `Participants — ${source.orgName || `Org #${source.orgId}`}`;
    case "camp":
      return `Participants — ${source.campName || `Camp #${source.campNo}`}`;
  }
}

function formatBool(value: boolean | null | undefined): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "—";
}

type ConsultationField = string;

const BOOL_SELECT_OPTIONS: { value: string; label: string; bool: boolean | null }[] = [
  { value: "yes", label: "Yes", bool: true },
  { value: "no", label: "No", bool: false },
  { value: "unset", label: "—", bool: null },
];

const PAID_SELECT_OPTIONS = BOOL_SELECT_OPTIONS.filter((opt) => opt.value !== "unset");

function boolToSelectValue(value: boolean | null | undefined): string {
  if (value === true) return "yes";
  if (value === false) return "no";
  return "unset";
}

function selectValueToBool(value: string): boolean | null {
  const match = BOOL_SELECT_OPTIONS.find((opt) => opt.value === value);
  return match?.bool ?? null;
}

function normalizeBool(value: boolean | null | undefined): boolean | null {
  return value === undefined ? null : value;
}

function EditableColumnHeader({
  label,
  editable,
  isEditing,
  onToggleEdit,
  editTitle,
}: {
  label: string;
  editable: boolean;
  isEditing: boolean;
  onToggleEdit: () => void;
  editTitle: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {label}
      {editable && (
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            onToggleEdit();
          }}
          className={`inline-flex items-center justify-center p-0.5 rounded hover:bg-zinc-200 ${
            isEditing ? "text-zinc-900" : "text-zinc-500"
          }`}
          title={isEditing ? `Done editing ${editTitle}` : `Edit ${editTitle}`}
          aria-label={isEditing ? `Done editing ${editTitle}` : `Edit ${editTitle}`}
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
      )}
    </span>
  );
}

function resolveDepartmentDisplay(
  slug: string | null | undefined,
  departments: OrganizationDepartment[]
): string {
  const value = (slug ?? "").trim();
  if (!value) return "—";
  const match = departments.find((d) => d.slug === value);
  return match?.department ?? value;
}

function matchesBoolFilter(value: boolean | null | undefined, filter: BoolFilter): boolean {
  if (filter === "all") return true;
  if (filter === "yes") return value === true;
  return value === false;
}

function normalizeConsultationPref(
  value: ConsultationPreference | boolean | null | undefined
): ConsultationPreference {
  if (value == null) {
    return { want: false, date: null, cabin: null, slot: null, expert_id: null, done: false };
  }
  if (typeof value === "boolean") {
    return { want: value, date: null, cabin: null, slot: null, expert_id: null, done: false };
  }
  return {
    want: Boolean(value.want),
    date: value.date ?? null,
    cabin: value.cabin ?? null,
    slot: value.slot ?? null,
    expert_id: value.expert_id ?? null,
    done: Boolean(value.done),
  };
}

function consultationWant(value: ConsultationPreference | boolean | null | undefined): boolean | null {
  if (value == null) return null;
  if (typeof value === "boolean") return value;
  return Boolean(value.want);
}

function consultationFieldValue(
  participant: Participant,
  field: ConsultationField
): ConsultationPreference | boolean | null {
  const consultations = participant.consultations;
  if (consultations == null) return null;
  if (typeof consultations === "boolean") return consultations;
  return consultations[field] ?? null;
}

function participantConsultationsRecord(
  participant: Participant
): Record<string, ConsultationPreference | boolean | null> {
  const consultations = participant.consultations;
  if (consultations == null || typeof consultations === "boolean") return {};
  return consultations;
}

function enabledConsultationKeys(
  consultations: Record<string, boolean> | null | undefined
): Set<string> {
  return new Set(
    Object.entries(consultations ?? {})
      .filter(([, enabled]) => enabled === true)
      .map(([key]) => key)
  );
}

function formatConsultationCell(value: ConsultationPreference | boolean | null | undefined): string {
  const pref = normalizeConsultationPref(value);
  if (!pref.want) return "No";
  if (pref.done) {
    const when = pref.date && pref.slot ? ` · ${pref.date} ${pref.slot}` : "";
    return `Done${when}`;
  }
  if (pref.expert_id != null) {
    const when = pref.date && pref.slot ? ` · ${pref.date} ${pref.slot}` : "";
    return `Assigned (#${pref.expert_id})${when}`;
  }
  if (pref.date && pref.slot) return `Slot held · ${pref.date} ${pref.slot}`;
  return "Requested";
}

function isParticipantBooked(p: Participant): boolean {
  return Boolean(p.booking_id?.trim());
}

function isBloodTestComplete(p: Participant): boolean {
  return p.blood_test_complete === true;
}

const BLOOD_TEST_TOOLTIP_NAME_LIMIT = 80;

function BloodTestCompleteCount({
  complete,
  total,
  notReadyParticipants,
  notReadyNames,
}: {
  complete: number;
  total: number;
  notReadyParticipants?: Participant[];
  notReadyNames?: string[];
}) {
  const resolvedNames =
    notReadyNames ?? notReadyParticipants?.map((participant) => fullName(participant)) ?? [];
  const shownNames = resolvedNames.slice(0, BLOOD_TEST_TOOLTIP_NAME_LIMIT);
  const remainingCount = resolvedNames.length - shownNames.length;

  return (
    <span className="inline-flex items-baseline">
      <span className="relative group inline-flex">
        <span className="font-medium text-zinc-700 underline decoration-dotted decoration-zinc-400 cursor-help">
          {complete}
        </span>
        {resolvedNames.length > 0 && (
          <span
            role="tooltip"
            className="pointer-events-none absolute left-0 top-full z-50 mt-1 hidden w-64 max-h-48 overflow-y-auto rounded-md border border-zinc-200 bg-white p-2 text-left text-xs font-normal text-zinc-700 shadow-lg group-hover:block"
          >
            <span className="mb-1 block font-medium text-zinc-500">Not ready</span>
            {shownNames.map((name, index) => (
              <span key={`${name}-${index}`} className="block truncate">
                {name}
              </span>
            ))}
            {remainingCount > 0 && (
              <span className="block text-zinc-500">+{remainingCount} more</span>
            )}
          </span>
        )}
      </span>
      <span>
        {" / "}
        {total} complete blood test
      </span>
    </span>
  );
}

function applyColumnFilters(
  rows: Participant[],
  filters: ColumnFilters,
  bookingDateUserIds: Set<number> | null
): Participant[] {
  return rows.filter((p) => {
    if (filters.bookingDate) {
      if (!bookingDateUserIds?.has(p.user_id)) {
        return false;
      }
    }
    if (filters.engagementDate && (p.engagement_date ?? "") !== filters.engagementDate) {
      return false;
    }
    if (filters.department && (p.participant_department ?? "") !== filters.department) {
      return false;
    }
    if (filters.bookingId !== "all") {
      const booked = isParticipantBooked(p);
      if (!matchesBoolFilter(booked, filters.bookingId)) return false;
    }
    for (const [key, filter] of Object.entries(filters.consultationFilters)) {
      if (filter !== "all") {
        const val = consultationWant(consultationFieldValue(p, key));
        if (!matchesBoolFilter(val, filter)) return false;
      }
    }
    return true;
  });
}

function applySearch(rows: Participant[], search: string): Participant[] {
  const q = search.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter(
    (p) =>
      fullName(p).toLowerCase().includes(q) ||
      (p.phone ?? "").includes(q) ||
      (p.email ?? "").toLowerCase().includes(q) ||
      (p.engagement_name ?? "").toLowerCase().includes(q) ||
      (p.engagement_code ?? "").toLowerCase().includes(q) ||
      (p.city ?? "").toLowerCase().includes(q) ||
      (p.booking_id ?? "").toLowerCase().includes(q)
  );
}

type ExportFormat = "csv" | "excel";

function cellToText(value: unknown): string {
  if (value == null) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function toCsvCell(value: unknown): string {
  const text = cellToText(value);
  const needsQuotes =
    text.includes(",") ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r");
  if (!needsQuotes) return text;
  const escaped = text.replace(/"/g, '""');
  return `"${escaped}"`;
}

function consultationWantToYesNo(
  participant: Participant,
  field: ConsultationField
): string {
  return consultationWant(consultationFieldValue(participant, field)) === true ? "Yes" : "No";
}

function consultationSlotDetail(
  participant: Participant,
  field: ConsultationField
): string {
  const pref = normalizeConsultationPref(consultationFieldValue(participant, field));
  if (!pref.date || !pref.slot) return "";
  return `${pref.date} ${pref.slot}`;
}

function consultationCabin(
  participant: Participant,
  field: ConsultationField
): string {
  return normalizeConsultationPref(consultationFieldValue(participant, field)).cabin ?? "";
}

type ExportColumn = {
  header: string;
  value: (participant: Participant) => unknown;
};

const EXPORT_CONSULTATION_COLUMNS: Array<{
  key: ConsultationField;
  header: string;
}> = [
  { key: "doctor", header: "Doctor Consultation" },
  { key: "nutritionist", header: "Nutritionist Consultation" },
  { key: "eye", header: "Eye Consultation" },
];

const ALL_EXPORT_CONSULTATION_KEYS = new Set(
  EXPORT_CONSULTATION_COLUMNS.map((column) => column.key)
);

function buildExportColumns(options: {
  offeredKeys: Set<string> | null;
  withAddress: boolean;
}): ExportColumn[] {
  const columns: ExportColumn[] = [
    { header: "blood_test_date", value: (p) => p.engagement_date },
    { header: "slot_start_time", value: (p) => p.slot_start_time },
    { header: "blood_collection_cabin", value: (p) => p.blood_collection_cabin },
    { header: "first_name", value: (p) => p.first_name },
    { header: "last_name", value: (p) => p.last_name },
    { header: "phone", value: (p) => p.phone },
    { header: "email", value: (p) => p.email },
    { header: "participants_employee_id", value: (p) => p.participants_employee_id },
    { header: "booking_id", value: (p) => p.booking_id },
  ];

  if (options.withAddress) {
    columns.push(
      { header: "address", value: (p) => p.address },
      { header: "pin_code", value: (p) => p.pin_code },
      { header: "city", value: (p) => p.city },
      { header: "state", value: (p) => p.state },
      { header: "country", value: (p) => p.country }
    );
  }

  columns.push(
    { header: "participant_department", value: (p) => p.participant_department },
    { header: "participant_blood_group", value: (p) => p.participant_blood_group }
  );

  const consultationKeys = options.offeredKeys ?? ALL_EXPORT_CONSULTATION_KEYS;
  for (const column of EXPORT_CONSULTATION_COLUMNS) {
    if (consultationKeys.has(column.key)) {
      columns.push({
        header: column.header,
        value: (p) => consultationWantToYesNo(p, column.key),
      });
      columns.push({
        header: `${column.key}_consultation_slot_detail`,
        value: (p) => consultationSlotDetail(p, column.key),
      });
      columns.push({
        header: `${column.key}_consultation_cabin`,
        value: (p) => consultationCabin(p, column.key),
      });
    }
  }

  columns.push({ header: "age", value: (p) => p.age });
  return columns;
}

function buildExportTable(
  rows: Participant[],
  exportColumns: ExportColumn[]
): { columns: string[]; matrix: string[][] } {
  const columns = exportColumns.map((column) => column.header);
  const matrix = rows.map((participant) =>
    exportColumns.map((column) => cellToText(column.value(participant)))
  );
  return { columns, matrix };
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function exportFilename(filenamePrefix: string, extension: "csv" | "xlsx"): string {
  const datePart = new Date().toISOString().slice(0, 10);
  return `${filenamePrefix}-${datePart}.${extension}`;
}

function exportSourceMeta(source: Source): {
  sourceKind: ExportSourceKind;
  sourceId: string | null;
  sourceName: string | null;
} {
  if (source.kind === "engagement-id") {
    return {
      sourceKind: "engagement",
      sourceId: String(source.engagementId),
      sourceName: source.name?.trim() || `Engagement #${source.engagementId}`,
    };
  }
  if (source.kind === "engagement-code") {
    return {
      sourceKind: "engagement",
      sourceId: source.code,
      sourceName: source.name?.trim() || source.code,
    };
  }
  if (source.kind === "camp") {
    return {
      sourceKind: "camp",
      sourceId: String(source.campNo),
      sourceName: source.campName?.trim() || `Camp #${source.campNo}`,
    };
  }
  if (source.kind === "organization") {
    return {
      sourceKind: "organization",
      sourceId: String(source.orgId),
      sourceName: source.orgName?.trim() || `Organization #${source.orgId}`,
    };
  }
  return { sourceKind: "system", sourceId: null, sourceName: "Public (B2C)" };
}

function exportParticipantsToCsv(
  rows: Participant[],
  filenamePrefix: string,
  exportColumns: ExportColumn[]
) {
  if (rows.length === 0) return;

  const { columns, matrix } = buildExportTable(rows, exportColumns);
  const lines = [
    columns.map((key) => toCsvCell(key)).join(","),
    ...matrix.map((cells) => cells.map((cell) => toCsvCell(cell)).join(",")),
  ];

  const csv = lines.join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  triggerBlobDownload(blob, exportFilename(filenamePrefix, "csv"));
}

async function exportParticipantsToExcel(
  rows: Participant[],
  filenamePrefix: string,
  exportColumns: ExportColumn[]
) {
  if (rows.length === 0) return;
  // Loaded only when someone exports, keeping the spreadsheet library out of the page load.
  const XLSX = await import("xlsx");

  const { columns, matrix } = buildExportTable(rows, exportColumns);
  const sheetData = [columns, ...matrix];
  const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Participants");

  const arrayBuffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  const blob = new Blob([arrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerBlobDownload(blob, exportFilename(filenamePrefix, "xlsx"));
}

const filterSelectClass =
  "px-2 py-1.5 rounded-lg border border-zinc-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900 min-w-0 max-w-full";

// ─── Component ────────────────────────────────────────────────────────────────

/** Merge a fetched page into the list: refresh rows already shown, append the rest. */
function mergeParticipantChunk(prev: Participant[], chunk: Participant[]): Participant[] {
  if (prev.length === 0) return chunk;
  // A user can be in several engagements (org / camp views), so key by enrolment when we have it.
  const rowKey = (row: Participant) =>
    row.engagement_participant_id != null
      ? `ep:${row.engagement_participant_id}`
      : `u:${row.user_id}:${row.engagement_id ?? ""}`;
  const incoming = new Map(chunk.map((row) => [rowKey(row), row]));
  const merged = prev.map((row) => incoming.get(rowKey(row)) ?? row);
  const seen = new Set(prev.map(rowKey));
  for (const row of chunk) {
    if (!seen.has(rowKey(row))) merged.push(row);
  }
  return merged;
}

export function ParticipantsModal({
  open,
  onClose,
  source: sourceProp,
  variant = "modal",
}: ParticipantsModalProps) {
  // Callers often pass `source` as an inline object. Keep one stable object per distinct value so
  // parent re-renders do not refetch the roster or wipe the table.
  const sourceKey = JSON.stringify(sourceProp);
  const [stableSource, setStableSource] = useState(() => ({ key: sourceKey, value: sourceProp }));
  if (stableSource.key !== sourceKey) {
    setStableSource({ key: sourceKey, value: sourceProp });
  }
  const source = stableSource.key === sourceKey ? stableSource.value : sourceProp;
  const fetchSeqRef = useRef(0);
  const isPage = variant === "page";
  const isActive = open || isPage;
  const { canEditTask, canView } = usePermissions();
  const { employeeRole } = useAuth();
  const canClearClinicalData = employeeRole === "admin";
  const mayEditEngagements = canEditTask("engagements", "participants");
  const mayEditNotifications = canEditTask("notifications", "messages");
  const mayEditReports = canEditTask("reports", "participant_reports");
  const mayEditAssessments = canEditTask("engagements", "integrations");
  const mayViewExperts = canView("experts");
  const useServerPagination = source.kind === "engagement-id";
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [showAllColumns, setShowAllColumns] = useState(false);
  const [rosterColumnPreset, setRosterColumnPreset] = useState<RosterColumnPreset>("scheduling");
  const [questionnaireColumns, setQuestionnaireColumns] = useState<{
    metsights: RosterQuestionnaireColumn[];
    supershyft: RosterQuestionnaireColumn[];
  }>({ metsights: [], supershyft: [] });
  const [expandedRosterUserIds, setExpandedRosterUserIds] = useState<Set<number>>(new Set());
  const [clinicalDrawerParticipant, setClinicalDrawerParticipant] = useState<Participant | null>(null);
  const [rosterSummary, setRosterSummary] = useState<
    EngagementDataCompletenessResponse["summary"] | null
  >(null);
  const compactRoster = isPage && !showAllColumns;
  const showReportsInCompact =
    compactRoster &&
    (rosterColumnPreset === "scheduling" ||
      rosterColumnPreset === "reports" ||
      rosterColumnPreset === "all");
  const showQuestionnairesInCompact =
    compactRoster &&
    (rosterColumnPreset === "questionnaires" || rosterColumnPreset === "all");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [participantStats, setParticipantStats] = useState<EngagementParticipantStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(DEFAULT_COLUMN_FILTERS);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<number>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [detailsUserId, setDetailsUserId] = useState<number | null>(null);
  const [exportFormatOpen, setExportFormatOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("csv");
  const [exportWithAddress, setExportWithAddress] = useState(false);
  const [exportReason, setExportReason] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSubmitting, setExportSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Participant | null>(null);
  const [deleteSelectedOpen, setDeleteSelectedOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /** Set after the API refuses because the participant holds a lab booking; next confirm forces. */
  const [deleteNeedsForce, setDeleteNeedsForce] = useState(false);
  const [deleteProgress, setDeleteProgress] = useState<{ done: number; total: number } | null>(null);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [loadBloodOpen, setLoadBloodOpen] = useState(false);
  const [loadingBloodReports, setLoadingBloodReports] = useState(false);
  const [loadBloodResult, setLoadBloodResult] = useState<LoadBloodReportsResult | null>(null);
  const [loadBloodError, setLoadBloodError] = useState<string | null>(null);
  const [loadBloodProgress, setLoadBloodProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [loadBioaiOpen, setLoadBioaiOpen] = useState(false);
  const [loadingBioaiReports, setLoadingBioaiReports] = useState(false);
  const [loadBioaiResult, setLoadBioaiResult] = useState<LoadBioaiReportsResult | null>(null);
  const [loadBioaiError, setLoadBioaiError] = useState<string | null>(null);
  const [loadBioaiProgress, setLoadBioaiProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [removeReportsOpen, setRemoveReportsOpen] = useState(false);
  const [removingReports, setRemovingReports] = useState(false);
  const [removeReportsResult, setRemoveReportsResult] = useState<RemoveReportsResult | null>(null);
  const [removeReportsError, setRemoveReportsError] = useState<string | null>(null);
  const [removeReportsProgress, setRemoveReportsProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [pushAnswersOpen, setPushAnswersOpen] = useState(false);
  const [pushPackages, setPushPackages] = useState<EngagementAssessmentPackageSummary[]>([]);
  const [pushPackagesLoading, setPushPackagesLoading] = useState(false);
  const [pushSelectedPackage, setPushSelectedPackage] =
    useState<EngagementAssessmentPackageSummary | null>(null);
  const [pushSelectedCategories, setPushSelectedCategories] = useState<string[]>([]);
  const [pushingAnswers, setPushingAnswers] = useState(false);
  const [pushProgress, setPushProgress] = useState<{ current: number; total: number } | null>(null);
  const [pushResult, setPushResult] = useState<{ pushed: number; skipped: number; errors: number; messages?: string[]; skipReasons?: Record<string, number> } | null>(
    null
  );
  const [pushError, setPushError] = useState<string | null>(null);
  const [selectAllLoading, setSelectAllLoading] = useState(false);
  const [selectAllError, setSelectAllError] = useState<string | null>(null);
  const [bulkActionsOpen, setBulkActionsOpen] = useState(false);
  const [resolvingSelection, setResolvingSelection] = useState(false);
  const [notifyRecipients, setNotifyRecipients] = useState<Participant[]>([]);
  const [notifyPaymentSkippedCount, setNotifyPaymentSkippedCount] = useState(0);
  const [loadBloodPaymentSkipped, setLoadBloodPaymentSkipped] = useState(0);
  const [loadBioaiPaymentSkipped, setLoadBioaiPaymentSkipped] = useState(0);
  const [removeReportsPaymentSkipped, setRemoveReportsPaymentSkipped] = useState(0);
  const [pushPaymentSkipped, setPushPaymentSkipped] = useState(0);
  const [exportParticipants, setExportParticipants] = useState<Participant[]>([]);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const bulkActionsRef = useRef<HTMLDivElement>(null);
  const [orgDepartments, setOrgDepartments] = useState<OrganizationDepartment[]>([]);
  const [organizationId, setOrganizationId] = useState<number | null>(null);
  const [organizationName, setOrganizationName] = useState<string | null>(null);
  const [departmentEditMode, setDepartmentEditMode] = useState(false);
  const [departmentConfirm, setDepartmentConfirm] = useState<{
    participant: Participant;
    slug: string;
    label: string;
  } | null>(null);
  const [departmentUpdateLoading, setDepartmentUpdateLoading] = useState(false);
  const [departmentUpdateError, setDepartmentUpdateError] = useState<string | null>(null);
  const [consultationEditMode, setConsultationEditMode] = useState<Set<ConsultationField>>(
    () => new Set()
  );
  const [expertTypes, setExpertTypes] = useState<ExpertTypeItem[]>([]);
  const [consultationUpdateLoading, setConsultationUpdateLoading] = useState<string | null>(null);
  const [consultationUpdateError, setConsultationUpdateError] = useState<string | null>(null);
  const [collectionsDrawerParticipant, setCollectionsDrawerParticipant] = useState<Participant | null>(
    null
  );
  const [bookingIdEditMode, setBookingIdEditMode] = useState(false);
  const [bookingIdUpdateLoading, setBookingIdUpdateLoading] = useState<number | null>(null);
  const [bookingIdUpdateError, setBookingIdUpdateError] = useState<string | null>(null);
  const [collectedAtEditMode, setCollectedAtEditMode] = useState(false);
  const [collectedAtUpdateLoading, setCollectedAtUpdateLoading] = useState<number | null>(null);
  const [collectedAtUpdateError, setCollectedAtUpdateError] = useState<string | null>(null);
  const [paidEditMode, setPaidEditMode] = useState(false);
  const [paidUpdateLoading, setPaidUpdateLoading] = useState<number | null>(null);
  const [paidUpdateError, setPaidUpdateError] = useState<string | null>(null);
  const [engagementDateEditMode, setEngagementDateEditMode] = useState(false);
  const [slotStartTimeEditMode, setSlotStartTimeEditMode] = useState(false);
  const [bloodCollectionCabinEditMode, setBloodCollectionCabinEditMode] = useState(false);
  const [scheduleUpdateLoading, setScheduleUpdateLoading] = useState<number | null>(null);
  const [scheduleUpdateError, setScheduleUpdateError] = useState<string | null>(null);
  const [scheduleDrafts, setScheduleDrafts] = useState<Record<number, ScheduleDraft>>({});
  const [engagementPublicSlotDetail, setEngagementPublicSlotDetail] = useState<PublicSlotDetail | null>(
    null
  );
  const [engagementBloodCollectionType, setEngagementBloodCollectionType] = useState<string | null>(null);
  const [engagementPaymentType, setEngagementPaymentType] = useState<string | null>(null);
  const showPaidColumn = engagementPaymentType === "paid_by_patient";
  const [engagementConsultations, setEngagementConsultations] = useState<Record<string, boolean> | null>(
    null
  );
  const [consultationConfigLoaded, setConsultationConfigLoaded] = useState(false);
  const [bookingDateOptions, setBookingDateOptions] = useState<string[]>([]);
  const [bookingDateUserIdsByDate, setBookingDateUserIdsByDate] = useState<Record<string, number[]>>(
    {}
  );
  const [bookingDatesLoading, setBookingDatesLoading] = useState(false);
  const [engagementDateOptions, setEngagementDateOptions] = useState<string[]>([]);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const loadingMoreRef = useRef(false);

  const buildListParams = useCallback(
    () => buildParticipantQueryParams(page, debouncedSearch, columnFilters),
    [page, debouncedSearch, columnFilters]
  );

  const fetchParticipants = useCallback(async () => {
    const requestId = ++fetchSeqRef.current;
    const isStale = () => requestId !== fetchSeqRef.current;
    const append = page > 1;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      if (source.kind === "organization") {
        const res = await participantsApi.byOrganization(source.orgId, {
          page,
          limit: PARTICIPANTS_PAGE_SIZE,
        });
        const chunk = res.data.data ?? [];
        if (isStale()) return;
          setParticipants((prev) => (append ? mergeParticipantChunk(prev, chunk) : chunk));
        setTotal(Number(res.data.meta?.total ?? chunk.length));
      } else if (source.kind === "camp") {
        const res = await participantsApi.byCamp(source.campNo, {
          page,
          limit: PARTICIPANTS_PAGE_SIZE,
        });
        const chunk = res.data.data ?? [];
        if (isStale()) return;
          setParticipants((prev) => (append ? mergeParticipantChunk(prev, chunk) : chunk));
        setTotal(Number(res.data.meta?.total ?? chunk.length));
      } else if (source.kind === "engagement-id") {
        const useBootstrap =
          !debouncedSearch && columnFiltersAreDefault(columnFilters);

        if (useBootstrap) {
          if (page === 1) {
            setBookingDatesLoading(true);
          }
          const res = await fetchEngagementParticipantsBootstrap(source.engagementId, {
            page,
            limit: PARTICIPANTS_PAGE_SIZE,
            includeExpertTypes: page === 1 && mayViewExperts,
          });
          const payload = res.data.data;
          if (isStale()) return;
          if (page === 1) {
            const eng = payload.engagement as Record<string, unknown> | undefined;
            if (eng) {
              setEngagementConsultations((eng.consultations as typeof engagementConsultations) ?? null);
              setEngagementPublicSlotDetail(parsePublicSlotDetail(eng.public_slot_detail));
              setEngagementBloodCollectionType((eng.blood_collection_type as string | null) ?? null);
              setEngagementPaymentType((eng.payment_type as string | null) ?? null);
              const orgId = (eng.organization_id as number | null) ?? null;
              setOrganizationId(orgId);
            }
            const org = payload.organization as { name?: string; departments?: typeof orgDepartments } | null;
            setOrganizationName(org?.name?.trim() || null);
            setOrgDepartments(org?.departments ?? []);
            const booking = payload.booking_dates as {
              dates?: string[];
              user_ids_by_date?: Record<string, number[]>;
            };
            setBookingDateOptions(booking?.dates ?? []);
            setBookingDateUserIdsByDate(booking?.user_ids_by_date ?? {});
            setEngagementDateOptions(payload.filter_options?.engagement_dates ?? []);
            if (payload.expert_types) {
              setExpertTypes(payload.expert_types);
            }
            setBookingDatesLoading(false);
            setRosterSummary(
              (payload.roster_summary as EngagementDataCompletenessResponse["summary"] | undefined) ??
                null
            );
            if (payload.questionnaire_columns) {
              setQuestionnaireColumns(payload.questionnaire_columns);
            }
          }
          const chunk = payload.participants ?? [];
          if (isStale()) return;
          setParticipants((prev) => (append ? mergeParticipantChunk(prev, chunk) : chunk));
          setTotal(Number(res.data.meta?.total ?? chunk.length));
        } else {
          const res = await participantsApi.byEngagementId(
            source.engagementId,
            buildListParams()
          );
          const chunk = res.data.data ?? [];
          if (isStale()) return;
          setParticipants((prev) => (append ? mergeParticipantChunk(prev, chunk) : chunk));
          setTotal(Number(res.data.meta?.total ?? chunk.length));
        }
      } else {
        const res =
          source.kind === "engagement-code"
            ? await participantsApi.byEngagementCode(source.code, {
                page,
                limit: PARTICIPANTS_PAGE_SIZE,
              })
            : await participantsApi.public({ page, limit: PARTICIPANTS_PAGE_SIZE });
        const chunk = res.data.data ?? [];
        if (isStale()) return;
          setParticipants((prev) => (append ? mergeParticipantChunk(prev, chunk) : chunk));
        setTotal(Number(res.data.meta?.total ?? chunk.length));
      }
    } catch (err) {
      if (isStale()) return;
      setBookingDatesLoading(false);
      if (!append) {
        setParticipants([]);
        setTotal(0);
      }
      setError(getApiError(err));
    } finally {
      if (append) {
        setLoadingMore(false);
      } else if (!isStale()) {
        setLoading(false);
      }
    }
  }, [source, page, buildListParams, debouncedSearch, columnFilters, mayViewExperts]);

  const fetchParticipantStats = useCallback(async () => {
    if (source.kind !== "engagement-id") {
      setParticipantStats(null);
      return;
    }

    setStatsLoading(true);
    try {
      const res = await participantsApi.stats(
        source.engagementId,
        buildParticipantStatsParams(debouncedSearch, columnFilters)
      );
      setParticipantStats(res.data.data);
    } catch {
      setParticipantStats(null);
    } finally {
      setStatsLoading(false);
    }
  }, [source, debouncedSearch, columnFilters]);

  const fetchOrganizationDepartments = useCallback(async () => {
    if (source.kind === "organization") {
      setOrganizationId(source.orgId);
      setOrganizationName(source.orgName?.trim() || null);
      setOrgDepartments([]);
      setEngagementConsultations(null);
      setEngagementPublicSlotDetail(null);
      setEngagementBloodCollectionType(null);
      setConsultationConfigLoaded(true);
      return;
    }

    if (source.kind === "camp") {
      try {
        const orgRes = await organizationsApi.get(source.organizationId);
        setOrganizationId(source.organizationId);
        setOrganizationName(orgRes.data.data.name?.trim() || null);
        setOrgDepartments(orgRes.data.data.departments ?? []);
      } catch {
        setOrgDepartments([]);
        setOrganizationId(source.organizationId);
        setOrganizationName(null);
      }
      return;
    }

    if (source.kind !== "engagement-id") {
      setOrgDepartments([]);
      setOrganizationId(null);
      setOrganizationName(null);
      setEngagementConsultations(null);
      setEngagementPublicSlotDetail(null);
      setEngagementBloodCollectionType(null);
      setConsultationConfigLoaded(true);
      return;
    }
    setConsultationConfigLoaded(true);
  }, [source]);

  const fetchBookingDates = useCallback(async () => {
    if (source.kind !== "engagement-id") {
      setBookingDateOptions([]);
      setBookingDateUserIdsByDate({});
      setEngagementDateOptions([]);
      return;
    }
    // Populated via participants bootstrap on first page load.
  }, [source]);

  useEffect(() => {
    if (!mayViewExperts || source.kind === "engagement-id") {
      if (source.kind !== "engagement-id") setExpertTypes([]);
      return;
    }
    expertTypesApi.list().then((res) => setExpertTypes(res.data.data)).catch(() => {});
  }, [mayViewExperts, source.kind]);

  useEffect(() => {
    const userId = collectionsDrawerParticipant?.user_id;
    if (userId == null) return;
    const fresh = participants.find((p) => p.user_id === userId);
    if (!fresh) return;
    setCollectionsDrawerParticipant(fresh);
  }, [participants, collectionsDrawerParticipant?.user_id]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!isActive) return;
    setPage(1);
    setParticipants([]);
    setTotal(0);
    setSelectedUserIds(new Set());
    setSelectAllError(null);
    setParticipantStats(null);
  }, [debouncedSearch, columnFilters, open]);

  useEffect(() => {
    if (!bulkActionsOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (bulkActionsRef.current && !bulkActionsRef.current.contains(event.target as Node)) {
        setBulkActionsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [bulkActionsOpen]);

  useEffect(() => {
    if (open) {
      setSearch("");
      setDebouncedSearch("");
      setColumnFilters(DEFAULT_COLUMN_FILTERS);
      setSelectedUserIds(new Set());
      setSelectionMode(false);
      setDetailsUserId(null);
      setDeleteSelectedOpen(false);
      setDeleteError(null);
      setDeleteProgress(null);
      setDepartmentEditMode(false);
      setDepartmentConfirm(null);
      setDepartmentUpdateError(null);
      setConsultationEditMode(new Set());
      setConsultationUpdateLoading(null);
      setConsultationUpdateError(null);
      setBookingIdEditMode(false);
      setBookingIdUpdateLoading(null);
      setBookingIdUpdateError(null);
      setEngagementDateEditMode(false);
      setSlotStartTimeEditMode(false);
      setBloodCollectionCabinEditMode(false);
      setScheduleUpdateLoading(null);
      setScheduleUpdateError(null);
      setScheduleDrafts({});
      setEngagementPublicSlotDetail(null);
      setEngagementBloodCollectionType(null);
      setEngagementConsultations(null);
      setConsultationConfigLoaded(source.kind !== "engagement-id");
      setBookingDateOptions([]);
      setBookingDateUserIdsByDate({});
      setEngagementDateOptions([]);
      setParticipantStats(null);
      setParticipants([]);
      setPage(1);
      setTotal(0);
      void fetchOrganizationDepartments();
      void fetchBookingDates();
    }
  }, [open, fetchOrganizationDepartments, fetchBookingDates, source]);

  useEffect(() => {
    if (!isActive) return;
    void fetchParticipants();
  }, [isActive, fetchParticipants]);

  useEffect(() => {
    loadingMoreRef.current = loadingMore;
  }, [loadingMore]);

  const hasMore = participants.length < total;

  useEffect(() => {
    if (!isActive || loading || loadingMore || !hasMore || error) return;
    const sentinel = loadMoreRef.current;
    if (!sentinel) return;
    // Page variant scrolls the document; modal variant scrolls the table container.
    const root = isPage ? null : scrollContainerRef.current;

    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0]?.isIntersecting &&
          !loadingMoreRef.current &&
          participants.length < total
        ) {
          setPage((current) => current + 1);
        }
      },
      { root, rootMargin: "240px", threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isActive, isPage, loading, loadingMore, hasMore, error, participants.length, total]);

  useEffect(() => {
    setSelectedUserIds(new Set());
  }, [debouncedSearch, columnFilters]);

  const hasEngagementFields = useMemo(
    () =>
      participants.some(
        (p) =>
          p.engagement_date != null ||
          p.participant_department != null ||
          p.consultations != null
      ),
    [participants]
  );

  const dateOptions = useMemo(() => {
    if (useServerPagination) return engagementDateOptions;
    const dates = new Set<string>();
    for (const p of participants) {
      if (p.engagement_date) dates.add(p.engagement_date);
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [useServerPagination, engagementDateOptions, participants]);

  const departmentOptions = useMemo(() => {
    if (orgDepartments.length > 0) {
      return orgDepartments.map((d) => ({ slug: d.slug, label: d.department }));
    }
    const deps = new Set<string>();
    for (const p of participants) {
      if (p.participant_department?.trim()) deps.add(p.participant_department.trim());
    }
    return Array.from(deps)
      .sort((a, b) => a.localeCompare(b))
      .map((slug) => ({ slug, label: slug }));
  }, [participants, orgDepartments]);

  const canEditDepartment =
    mayEditEngagements &&
    source.kind === "engagement-id" &&
    organizationId != null &&
    orgDepartments.length > 0;

  const canEditConsultation = mayEditEngagements && source.kind === "engagement-id";
  const canEditBookingId = mayEditEngagements && source.kind === "engagement-id";
  const canEditCollectedAt = canEditBookingId;
  const canEditPaid = mayEditEngagements && source.kind === "engagement-id" && showPaidColumn;
  const canEditSchedule =
    mayEditEngagements &&
    source.kind === "engagement-id" &&
    engagementBloodCollectionType !== "home_collection" &&
    hasConfiguredBloodCollectionSchedule(engagementPublicSlotDetail);
  const visibleExpertTypes = useMemo(() => {
    if (source.kind !== "engagement-id" || !consultationConfigLoaded) return expertTypes;
    const enabledKeys = enabledConsultationKeys(engagementConsultations);
    return expertTypes.filter((et) => enabledKeys.has(et.type_key));
  }, [consultationConfigLoaded, engagementConsultations, expertTypes, source.kind]);

  const bookingDateUserIds = useMemo(() => {
    if (!columnFilters.bookingDate) return null;
    return new Set(bookingDateUserIdsByDate[columnFilters.bookingDate] ?? []);
  }, [columnFilters.bookingDate, bookingDateUserIdsByDate]);

  const afterColumnFilters = useMemo(() => {
    if (useServerPagination) return participants;
    return applyColumnFilters(participants, columnFilters, bookingDateUserIds);
  }, [useServerPagination, participants, columnFilters, bookingDateUserIds]);

  const visibleRows = useMemo(() => {
    if (useServerPagination) return afterColumnFilters;
    return applySearch(afterColumnFilters, search);
  }, [useServerPagination, afterColumnFilters, search]);

  const selectedCount = selectedUserIds.size;
  const matchingTotal = useServerPagination ? total : visibleRows.length;

  const visibleUserIds = useMemo(
    () => visibleRows.map((p) => p.user_id).filter((id) => id != null),
    [visibleRows]
  );

  const allMatchingSelected = matchingTotal > 0 && selectedCount === matchingTotal;
  const someSelected = selectedCount > 0;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allMatchingSelected;
    }
  }, [someSelected, allMatchingSelected]);

  const selectedParticipants = useMemo(
    () => participants.filter((p) => selectedUserIds.has(p.user_id)),
    [participants, selectedUserIds]
  );

  const selectedServicePartition = useMemo(
    () => partitionEligibleParticipants(engagementPaymentType, selectedParticipants),
    [engagementPaymentType, selectedParticipants]
  );

  const allSelectedServiceBlocked =
    showPaidColumn &&
    selectedCount > 0 &&
    selectedServicePartition.eligible.length === 0;

  const participantFilterParams = useMemo(
    () => buildParticipantStatsParams(debouncedSearch, columnFilters),
    [debouncedSearch, columnFilters]
  );

  const canDeleteRows =
    mayEditEngagements &&
    (source.kind === "engagement-code" || source.kind === "engagement-id");
  const canNotify = mayEditNotifications && source.kind === "engagement-id";
  const canLoadBloodReports = mayEditReports && source.kind === "engagement-id";
  const canLoadBioaiReports = mayEditReports && source.kind === "engagement-id";
  const canPushAnswers = mayEditAssessments && source.kind === "engagement-id";
  const canRemoveReports = mayEditReports && source.kind === "engagement-id";
  const pushEstimatedSeconds = useMemo(
    () => estimatePushSeconds(selectedCount, pushSelectedCategories.length),
    [selectedCount, pushSelectedCategories.length]
  );
  const bulkActionBusy =
    deleteLoading ||
    loadingBloodReports ||
    loadingBioaiReports ||
    pushingAnswers ||
    removingReports;

  const engagementIdForDepartment =
    source.kind === "engagement-id" ? source.engagementId : undefined;

  const handleConfirmDepartmentUpdate = async () => {
    if (!departmentConfirm || !engagementIdForDepartment) return;
    const { participant, slug } = departmentConfirm;
    if (!participant.user_id) return;

    try {
      setDepartmentUpdateLoading(true);
      setDepartmentUpdateError(null);
      await participantsApi.updateDepartment(engagementIdForDepartment, participant.user_id, slug);
      setParticipants((prev) =>
        prev.map((row) =>
          row.user_id === participant.user_id ? { ...row, participant_department: slug } : row
        )
      );
      setDepartmentConfirm(null);
    } catch (err) {
      setDepartmentUpdateError(getApiError(err));
    } finally {
      setDepartmentUpdateLoading(false);
    }
  };

  const toggleConsultationEditMode = (field: ConsultationField) => {
    setConsultationEditMode((prev) => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  };

  const handleConsultationUpdate = async (
    participant: Participant,
    field: ConsultationField,
    value: boolean | null
  ) => {
    if (!engagementIdForDepartment || !participant.user_id) return;

    const loadingKey = `${participant.user_id}:${field}`;
    try {
      setConsultationUpdateLoading(loadingKey);
      setConsultationUpdateError(null);
      const prev = normalizeConsultationPref(consultationFieldValue(participant, field));
      const nextPref: ConsultationPreference = {
        ...prev,
        want: value === true,
        done: value === true ? Boolean(prev.done) : false,
        ...(value !== true ? { date: null, cabin: null, slot: null, expert_id: null, done: false } : {}),
      };
      const updatedConsultations = {
        ...participantConsultationsRecord(participant),
        [field]: nextPref,
      };
      await participantsApi.updateParticipant(engagementIdForDepartment, participant.user_id, {
        consultations: updatedConsultations,
      });
      setParticipants((prevRows) =>
        prevRows.map((row) =>
          row.user_id === participant.user_id
            ? { ...row, consultations: updatedConsultations }
            : row
        )
      );
    } catch (err) {
      setConsultationUpdateError(getApiError(err));
    } finally {
      setConsultationUpdateLoading(null);
    }
  };

  const handlePaidUpdate = async (participant: Participant, nextValue: boolean) => {
    if (!engagementIdForDepartment || !participant.user_id) return;

    const current = Boolean(participant.paid);
    if (current === nextValue) return;

    try {
      setPaidUpdateLoading(participant.user_id);
      setPaidUpdateError(null);
      const res = await participantsApi.updateParticipant(
        engagementIdForDepartment,
        participant.user_id,
        { paid: nextValue }
      );
      const saved = res.data.data.paid ?? nextValue;
      setParticipants((prevRows) =>
        prevRows.map((row) =>
          row.user_id === participant.user_id ? { ...row, paid: saved } : row
        )
      );
    } catch (err) {
      setPaidUpdateError(getApiError(err));
    } finally {
      setPaidUpdateLoading(null);
    }
  };

  const handleBookingIdUpdate = async (participant: Participant, nextValue: string) => {
    if (!engagementIdForDepartment || !participant.user_id) return;

    const normalized = nextValue.trim() || null;
    const current = (participant.booking_id ?? "").trim() || null;
    if (normalized === current) return;

    try {
      setBookingIdUpdateLoading(participant.user_id);
      setBookingIdUpdateError(null);
      const res = await participantsApi.updateParticipant(
        engagementIdForDepartment,
        participant.user_id,
        { booking_id: normalized }
      );
      const saved = res.data.data.booking_id ?? normalized;
      setParticipants((prevRows) =>
        prevRows.map((row) =>
          row.user_id === participant.user_id
            ? applyParticipantBookingId(row, saved)
            : row
        )
      );
      setCollectionsDrawerParticipant((drawerRow) =>
        drawerRow?.user_id === participant.user_id
          ? applyParticipantBookingId(drawerRow, saved)
          : drawerRow
      );
    } catch (err) {
      setBookingIdUpdateError(getApiError(err));
    } finally {
      setBookingIdUpdateLoading(null);
    }
  };

  const handleCollectedAtUpdate = async (participant: Participant, nextValue: string) => {
    if (!engagementIdForDepartment || !participant.user_id) return;

    const current = pickCurrentBloodBooking(participant.blood_bookings ?? []);
    if (current?.id == null) {
      setCollectedAtUpdateError(
        "No collection row for this participant. Use Collections to add one first."
      );
      return;
    }

    const parsed = parseDatetimeLocalToIso(nextValue);
    const currentIso = current.collected_at ?? null;
    const nextTrimmed = nextValue.trim();
    if (!nextTrimmed && !currentIso) return;
    if (nextTrimmed && currentIso && formatCollectedAtForDatetimeLocal(currentIso) === nextTrimmed) {
      return;
    }

    try {
      setCollectedAtUpdateLoading(participant.user_id);
      setCollectedAtUpdateError(null);
      const res = await participantsApi.updateBloodBooking(
        engagementIdForDepartment,
        participant.user_id,
        current.id,
        { collected_at: parsed }
      );
      const saved = res.data.data.collected_at ?? parsed;
      setParticipants((prevRows) =>
        prevRows.map((row) =>
          row.user_id === participant.user_id
            ? applyParticipantCollectedAt(row, saved)
            : row
        )
      );
      setCollectionsDrawerParticipant((drawerRow) =>
        drawerRow?.user_id === participant.user_id
          ? applyParticipantCollectedAt(drawerRow, saved)
          : drawerRow
      );
    } catch (err) {
      setCollectedAtUpdateError(getApiError(err));
    } finally {
      setCollectedAtUpdateLoading(null);
    }
  };

  const refreshEngagementSlotDetail = useCallback(async () => {
    if (source.kind !== "engagement-id") return;
    try {
      const engagementRes = await engagementsApi.get(source.engagementId);
      setEngagementPublicSlotDetail(engagementRes.data.data.public_slot_detail ?? null);
      setEngagementBloodCollectionType(engagementRes.data.data.blood_collection_type ?? null);
      setEngagementPaymentType(engagementRes.data.data.payment_type ?? null);
    } catch {
      // ignore refresh errors
    }
  }, [source]);

  const clearScheduleDraft = (userId: number) => {
    setScheduleDrafts((prev) => {
      if (!(userId in prev)) return prev;
      const next = { ...prev };
      delete next[userId];
      return next;
    });
  };

  const handleScheduleUpdate = async (
    participant: Participant,
    updates: {
      engagement_date: string;
      slot_start_time: string;
      blood_collection_cabin: string;
    }
  ) => {
    if (!engagementIdForDepartment || !participant.user_id) return;

    const nextDate = updates.engagement_date;
    const nextCabin = updates.blood_collection_cabin;
    const nextSlot = normalizeSlotToHhmm(updates.slot_start_time);

    if (!nextDate || !nextSlot || !nextCabin) return;

    const currentDate = participant.engagement_date ?? "";
    const currentSlot = normalizeSlotToHhmm(participant.slot_start_time ?? "");
    const currentCabin = participant.blood_collection_cabin ?? "";

    if (
      nextDate === currentDate &&
      nextSlot === currentSlot &&
      nextCabin === currentCabin
    ) {
      clearScheduleDraft(participant.user_id);
      return;
    }

    try {
      setScheduleUpdateLoading(participant.user_id);
      setScheduleUpdateError(null);
      const res = await participantsApi.updateParticipant(
        engagementIdForDepartment,
        participant.user_id,
        {
          engagement_date: nextDate,
          slot_start_time: nextSlot,
          blood_collection_cabin: nextCabin,
        }
      );
      const data = res.data.data;
      setParticipants((prevRows) =>
        prevRows.map((row) =>
          row.user_id === participant.user_id
            ? {
                ...row,
                engagement_date: data.engagement_date ?? nextDate,
                slot_start_time: data.slot_start_time ?? nextSlot,
                blood_collection_cabin: data.blood_collection_cabin ?? nextCabin,
              }
            : row
        )
      );
      clearScheduleDraft(participant.user_id);
      await refreshEngagementSlotDetail();
    } catch (err) {
      setScheduleUpdateError(getApiError(err));
    } finally {
      setScheduleUpdateLoading(null);
    }
  };

  const beginScheduleDraft = (participant: Participant, draft: ScheduleDraft) => {
    if (!participant.user_id) return;
    setScheduleDrafts((prev) => ({
      ...prev,
      [participant.user_id]: draft,
    }));
    setScheduleUpdateError(null);
  };

  const handleDateChange = (participant: Participant, nextDate: string) => {
    if (!nextDate) return;

    const draft = participant.user_id ? scheduleDrafts[participant.user_id] : undefined;
    const baselineDate = draft?.engagement_date ?? participant.engagement_date ?? "";
    if (nextDate === baselineDate && !draft) return;

    if (draft) {
      beginScheduleDraft(participant, {
        engagement_date: nextDate,
        blood_collection_cabin: "",
        slot_start_time: "",
      });
      return;
    }

    const currentCabin = participant.blood_collection_cabin ?? "";
    const currentSlot = normalizeSlotToHhmm(participant.slot_start_time ?? "");

    if (
      currentCabin &&
      currentSlot &&
      isScheduleCombinationAvailable(
        engagementPublicSlotDetail,
        nextDate,
        currentCabin,
        currentSlot
      )
    ) {
      void handleScheduleUpdate(participant, {
        engagement_date: nextDate,
        blood_collection_cabin: currentCabin,
        slot_start_time: currentSlot,
      });
      return;
    }

    beginScheduleDraft(participant, {
      engagement_date: nextDate,
      blood_collection_cabin: "",
      slot_start_time: "",
    });
  };

  const handleCabinChange = (participant: Participant, nextCabin: string) => {
    if (!nextCabin) return;

    const draft = participant.user_id ? scheduleDrafts[participant.user_id] : undefined;
    if (!draft && nextCabin === (participant.blood_collection_cabin ?? "")) return;

    const date = draft?.engagement_date ?? participant.engagement_date ?? "";
    const currentSlot = normalizeSlotToHhmm(
      draft?.slot_start_time || participant.slot_start_time || ""
    );

    if (
      !draft &&
      currentSlot &&
      isScheduleCombinationAvailable(engagementPublicSlotDetail, date, nextCabin, currentSlot)
    ) {
      void handleScheduleUpdate(participant, {
        engagement_date: date,
        blood_collection_cabin: nextCabin,
        slot_start_time: currentSlot,
      });
      return;
    }

    beginScheduleDraft(participant, {
      engagement_date: date,
      blood_collection_cabin: nextCabin,
      slot_start_time: "",
    });
  };

  const handleSlotChange = (participant: Participant, nextSlot: string) => {
    if (!nextSlot) return;

    const draft = participant.user_id ? scheduleDrafts[participant.user_id] : undefined;
    if (
      !draft &&
      normalizeSlotToHhmm(nextSlot) === normalizeSlotToHhmm(participant.slot_start_time ?? "")
    ) {
      return;
    }

    const date = draft?.engagement_date ?? participant.engagement_date ?? "";
    const cabin = draft?.blood_collection_cabin ?? participant.blood_collection_cabin ?? "";

    if (!date || !cabin) return;

    void handleScheduleUpdate(participant, {
      engagement_date: date,
      blood_collection_cabin: cabin,
      slot_start_time: nextSlot,
    });
  };

  const renderConsultationCell = (p: Participant, field: ConsultationField) => {
    const isEditing = consultationEditMode.has(field);
    const cellValue = consultationFieldValue(p, field);
    const want = consultationWant(cellValue);

    if (isEditing && canEditConsultation && !isParticipantUnpaid(engagementPaymentType, p)) {
      const loadingKey = `${p.user_id}:${field}`;
      const isLoading = consultationUpdateLoading === loadingKey;

      return (
        <select
          value={boolToSelectValue(want)}
          disabled={isLoading}
          onChange={(e) => {
            const nextValue = selectValueToBool(e.target.value);
            if (normalizeBool(want) === nextValue) return;
            void handleConsultationUpdate(p, field, nextValue);
          }}
          className="max-w-[140px] px-2 py-1 rounded-lg border border-zinc-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:opacity-50"
        >
          {BOOL_SELECT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      );
    }

    return (
      <span className="text-sm text-zinc-700 whitespace-nowrap" title={formatConsultationCell(cellValue)}>
        {formatConsultationCell(cellValue)}
      </span>
    );
  };

  const engagementIdForDelete =
    source.kind === "engagement-id"
      ? source.engagementId
      : canDeleteRows && participants.length > 0
      ? participants[0].engagement_id
      : undefined;

  const engagementForNotify: Engagement | null =
    source.kind === "engagement-id"
      ? {
          engagement_id: source.engagementId,
          engagement_name: source.name ?? null,
          payment_type: engagementPaymentType ?? undefined,
        }
      : null;

  const hasActiveColumnFilters =
    columnFilters.engagementDate !== "" ||
    columnFilters.bookingDate !== "" ||
    columnFilters.department !== "" ||
    columnFilters.bookingId !== "all" ||
    columnFilters.reportsReady !== "all" ||
    Object.values(columnFilters.consultationFilters).some((f) => f !== "all");
  const hasParticipantViewFilter = useServerPagination
    ? hasActiveColumnFilters || debouncedSearch.trim() !== ""
    : search.trim() !== "" || hasActiveColumnFilters;

  const bloodTestCompleteInView = useServerPagination && participantStats
    ? participantStats.filtered_blood_test_complete
    : visibleRows.filter(isBloodTestComplete).length;
  const bloodTestFilteredTotal = useServerPagination && participantStats
    ? participantStats.filtered_total
    : hasParticipantViewFilter
    ? visibleRows.length
    : participants.length;
  const bloodTestCompleteTotal = useServerPagination && participantStats
    ? participantStats.overall_blood_test_complete
    : participants.filter(isBloodTestComplete).length;
  const bloodTestOverallTotal = useServerPagination && participantStats
    ? participantStats.overall_total
    : participants.length;
  const bloodTestNotReadyInView = useMemo(
    () => visibleRows.filter((p) => !isBloodTestComplete(p)),
    [visibleRows]
  );
  const bloodTestNotReadyTotal = useMemo(
    () => participants.filter((p) => !isBloodTestComplete(p)),
    [participants]
  );
  const bloodTestNotReadyNames = useServerPagination && participantStats
    ? participantStats.not_ready_names
    : undefined;

  const toggleRowSelection = (userId: number) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const toggleSelectAllMatching = async () => {
    if (allMatchingSelected) {
      clearSelection();
      return;
    }

    if (useServerPagination && source.kind === "engagement-id") {
      setSelectAllLoading(true);
      setSelectAllError(null);
      try {
        const response = await participantsApi.ids(source.engagementId, participantFilterParams);
        const ids = response.data.data?.user_ids ?? [];
        setSelectedUserIds(new Set(ids));
      } catch (err) {
        setSelectAllError(getApiError(err));
      } finally {
        setSelectAllLoading(false);
      }
      return;
    }

    setSelectedUserIds(new Set(visibleUserIds));
  };

  const clearSelection = () => {
    setSelectedUserIds(new Set());
    setSelectAllError(null);
  };

  const toggleSelectionMode = () => {
    setSelectionMode((prev) => {
      if (prev) clearSelection();
      return !prev;
    });
  };

  const handleRowClick = (userId: number) => {
    if (selectionMode) {
      toggleRowSelection(userId);
      return;
    }
    setDetailsUserId(userId);
  };

  const toggleRosterExpand = (userId: number) => {
    setExpandedRosterUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const resolveSelectionForBulkAction = async (): Promise<Participant[]> => {
    if (source.kind !== "engagement-id") {
      return selectedParticipants;
    }
    if (selectedParticipants.length === selectedCount) {
      return selectedParticipants;
    }
    return resolveSelectedParticipants(
      source.engagementId,
      selectedUserIds,
      participants,
      participantFilterParams
    );
  };

  const handleExportSelected = async () => {
    if (selectedCount === 0) return;
    setResolvingSelection(true);
    try {
      const rows = await resolveSelectionForBulkAction();
      if (rows.length === 0) return;
      setExportParticipants(rows);
      setExportFormat("csv");
      setExportWithAddress(false);
      setExportReason("");
      setExportError(null);
      setExportFormatOpen(true);
    } finally {
      setResolvingSelection(false);
      setBulkActionsOpen(false);
    }
  };

  const handleOpenNotify = async () => {
    if (selectedCount === 0) return;
    setResolvingSelection(true);
    try {
      const rows = await resolveSelectionForBulkAction();
      if (rows.length === 0) return;
      const { eligible, skippedCount } = partitionEligibleParticipants(engagementPaymentType, rows);
      setNotifyPaymentSkippedCount(skippedCount);
      setNotifyRecipients(eligible);
      setNotifyOpen(true);
    } finally {
      setResolvingSelection(false);
      setBulkActionsOpen(false);
    }
  };

  const handleConfirmExport = async () => {
    const rows = exportParticipants.length > 0 ? exportParticipants : selectedParticipants;
    if (rows.length === 0) return;
    const codePart =
      source.kind === "engagement-id"
        ? `engagement-${source.engagementId}-selected`
        : source.kind === "engagement-code"
        ? `${source.code}-selected`
        : source.kind === "camp"
        ? `camp-${source.campNo}-selected`
        : `${source.kind}-selected`;
    const filenamePrefix = `participants-${codePart}`;
    const offeredKeys =
      source.kind === "engagement-id"
        ? enabledConsultationKeys(engagementConsultations)
        : null;
    const exportColumns = buildExportColumns({
      offeredKeys,
      withAddress: exportWithAddress,
    });
    const { sourceKind, sourceId, sourceName } = exportSourceMeta(source);
    setExportSubmitting(true);
    setExportError(null);
    try {
      const logged = await logThenDownloadParticipantsExport({
        reason: exportReason,
        createLog: (payload) => exportLogsApi.create(payload),
        payload: {
          export_type: "participants",
          details: {
            export_format: exportFormat === "excel" ? "xlsx" : "csv",
            exported_participants: rows.map((row) => row.user_id).filter((id): id is number => id != null),
            source_kind: sourceKind,
            source_id: sourceId,
            with_address: exportWithAddress,
            filename_prefix: filenamePrefix,
            source_name: sourceName,
            ...(organizationName ? { organization_name: organizationName } : {}),
            ...(source.kind === "engagement-id" && source.name
              ? { engagement_name: source.name.trim() }
              : {}),
            ...(source.kind === "engagement-code"
              ? {
                  engagement_code: source.code,
                  ...(source.name ? { engagement_name: source.name.trim() } : {}),
                }
              : {}),
            ...(source.kind === "camp" && source.campName
              ? { camp_name: source.campName.trim() }
              : {}),
          },
        },
        download: () => {
          if (exportFormat === "excel") {
            void exportParticipantsToExcel(rows, filenamePrefix, exportColumns);
          } else {
            exportParticipantsToCsv(rows, filenamePrefix, exportColumns);
          }
        },
      });
      if (!logged) return;
      setExportFormatOpen(false);
      setExportParticipants([]);
      setExportReason("");
    } catch (err) {
      setExportError(getApiError(err));
    } finally {
      setExportSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.engagement_id || !deleteTarget.user_id) {
      setDeleteError("Participant identifiers are missing.");
      return;
    }
    try {
      setDeleteLoading(true);
      setDeleteError(null);
      await participantsApi.removeFromEngagement(deleteTarget.engagement_id, deleteTarget.user_id, {
        force: deleteNeedsForce,
      });
      setDeleteTarget(null);
      setDeleteNeedsForce(false);
      setSelectedUserIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.user_id);
        return next;
      });
      await fetchParticipants();
      await fetchParticipantStats();
    } catch (err) {
      const details = getApiErrorDetails(err);
      if (details.code === "ACTIVE_LAB_BOOKINGS") {
        setDeleteNeedsForce(true);
        setDeleteError(
          "This participant has a lab booking. Removing them does not cancel it at the lab — cancel it from the console first, or remove anyway."
        );
      } else {
        setDeleteError(details.message);
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleConfirmDeleteSelected = async () => {
    if (!engagementIdForDelete) {
      setDeleteError("Engagement id is missing.");
      return;
    }
    const ids = Array.from(selectedUserIds);
    if (ids.length === 0) return;

    try {
      setDeleteLoading(true);
      setDeleteError(null);
      setDeleteProgress({ done: 0, total: ids.length });

      let succeeded = 0;
      let failed = 0;
      let blockedByBooking = 0;

      for (let i = 0; i < ids.length; i++) {
        const userId = ids[i];
        try {
          await participantsApi.removeFromEngagement(engagementIdForDelete, userId);
          succeeded += 1;
        } catch (err) {
          if (getApiErrorDetails(err).code === "ACTIVE_LAB_BOOKINGS") {
            blockedByBooking += 1;
          } else {
            failed += 1;
          }
        }
        setDeleteProgress({ done: i + 1, total: ids.length });
      }

      setDeleteSelectedOpen(false);
      clearSelection();
      await fetchParticipants();
      await fetchParticipantStats();

      if (failed > 0 || blockedByBooking > 0) {
        const parts = [`Deleted ${succeeded} participant${succeeded === 1 ? "" : "s"}`];
        if (blockedByBooking > 0) {
          parts.push(
            `${blockedByBooking} skipped because they have lab bookings (cancel those from the console first, or delete them one by one)`
          );
        }
        if (failed > 0) parts.push(`${failed} failed`);
        setDeleteError(`${parts.join(", ")}.`);
      }
    } catch (err) {
      setDeleteError(getApiError(err));
    } finally {
      setDeleteLoading(false);
      setDeleteProgress(null);
    }
  };

  const handleLoadBloodReports = async () => {
    if (source.kind !== "engagement-id") return;
    const { eligible, skippedCount } = selectedServicePartition;
    const userIds = eligible.map((p) => p.user_id);
    setLoadBloodPaymentSkipped(skippedCount);
    if (userIds.length === 0) return;

    try {
      setLoadingBloodReports(true);
      setLoadBloodError(null);
      setLoadBloodResult(null);
      setLoadBloodProgress({ current: 0, total: userIds.length });
      const chunks = chunkIds(userIds, LOAD_REPORTS_CHUNK_SIZE);
      // Per-chunk errors must not discard chunks the server already committed (JRN-7).
      const { results, failures } = await runChunked<LoadBloodReportsResult>(
        chunks,
        async (chunk) =>
          (await participantsApi.loadBloodReports(source.engagementId, { user_ids: chunk })).data.data,
        {
          onProgress: (done, total) => setLoadBloodProgress({ current: done, total }),
          errorMessage: getApiError,
        }
      );
      setLoadBloodResult(mergeLoadReportsResults(results));
      setLoadBloodError(describeChunkFailures(failures));
      await fetchParticipants();
      await fetchParticipantStats();
    } catch (err) {
      setLoadBloodError(getApiError(err));
    } finally {
      setLoadingBloodReports(false);
      setLoadBloodProgress(null);
    }
  };

  const handleLoadBioaiReports = async () => {
    if (source.kind !== "engagement-id") return;
    const { eligible, skippedCount } = selectedServicePartition;
    const userIds = eligible.map((p) => p.user_id);
    setLoadBioaiPaymentSkipped(skippedCount);
    if (userIds.length === 0) return;

    try {
      setLoadingBioaiReports(true);
      setLoadBioaiError(null);
      setLoadBioaiResult(null);
      setLoadBioaiProgress({ current: 0, total: userIds.length });
      const chunks = chunkIds(userIds, LOAD_REPORTS_CHUNK_SIZE);
      // Per-chunk errors must not discard chunks the server already committed (JRN-7).
      const { results, failures } = await runChunked<LoadBioaiReportsResult>(
        chunks,
        async (chunk) =>
          (await participantsApi.loadBioaiReports(source.engagementId, { user_ids: chunk })).data.data,
        {
          onProgress: (done, total) => setLoadBioaiProgress({ current: done, total }),
          errorMessage: getApiError,
        }
      );
      setLoadBioaiResult(mergeLoadReportsResults(results));
      setLoadBioaiError(describeChunkFailures(failures));
      await fetchParticipants();
      await fetchParticipantStats();
    } catch (err) {
      setLoadBioaiError(getApiError(err));
    } finally {
      setLoadingBioaiReports(false);
      setLoadBioaiProgress(null);
    }
  };

  const handleRemoveReports = async () => {
    if (source.kind !== "engagement-id") return;
    const { eligible, skippedCount } = selectedServicePartition;
    const userIds = eligible.map((p) => p.user_id);
    setRemoveReportsPaymentSkipped(skippedCount);
    if (userIds.length === 0) return;

    try {
      setRemovingReports(true);
      setRemoveReportsError(null);
      setRemoveReportsResult(null);
      setRemoveReportsProgress({ current: 0, total: userIds.length });
      const chunks = chunkIds(userIds, LOAD_REPORTS_CHUNK_SIZE);
      // Per-chunk errors must not discard chunks the server already committed (JRN-7).
      const { results, failures } = await runChunked<RemoveReportsResult>(
        chunks,
        async (chunk) =>
          (await participantsApi.removeReports(source.engagementId, { user_ids: chunk })).data.data,
        {
          onProgress: (done, total) => setRemoveReportsProgress({ current: done, total }),
          errorMessage: getApiError,
        }
      );
      setRemoveReportsResult(mergeRemoveReportsResults(results));
      setRemoveReportsError(describeChunkFailures(failures));
      await fetchParticipants();
      await fetchParticipantStats();
    } catch (err) {
      setRemoveReportsError(getApiError(err));
    } finally {
      setRemovingReports(false);
      setRemoveReportsProgress(null);
    }
  };

  const loadPushPackages = useCallback(async () => {
    if (source.kind !== "engagement-id") return;
    setPushPackagesLoading(true);
    try {
      const res = await engagementAssessmentPackagesApi.list(source.engagementId);
      const pushable = (res.data.data ?? []).filter(isPushableAssessmentPackage);
      setPushPackages(pushable);
      if (pushable.length > 0) {
        setPushSelectedPackage(pushable[0]);
        setPushSelectedCategories(
          pushCategoriesForTypeCode(pushable[0].assessment_type_code).map((c) => c.key)
        );
      } else {
        setPushSelectedPackage(null);
        setPushSelectedCategories([]);
      }
    } catch {
      setPushPackages([]);
      setPushSelectedPackage(null);
      setPushSelectedCategories([]);
    } finally {
      setPushPackagesLoading(false);
    }
  }, [source]);

  useEffect(() => {
    if (!pushAnswersOpen || source.kind !== "engagement-id") return;
    void loadPushPackages();
  }, [pushAnswersOpen, source, loadPushPackages]);

  const handlePushPackageChange = (packageId: number) => {
    const pkg = pushPackages.find((item) => item.package_id === packageId);
    if (!pkg) return;
    setPushSelectedPackage(pkg);
    setPushSelectedCategories(
      pushCategoriesForTypeCode(pkg.assessment_type_code).map((c) => c.key)
    );
  };

  const togglePushCategory = (key: string) => {
    setPushSelectedCategories((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handlePushAnswers = async () => {
    if (source.kind !== "engagement-id" || !pushSelectedPackage) return;
    if (selectedCount === 0 || pushSelectedCategories.length === 0) {
      return;
    }

    try {
      setPushingAnswers(true);
      setPushError(null);
      setPushResult(null);
      setPushProgress(null);
      const { eligible, skippedCount } = selectedServicePartition;
      setPushPaymentSkipped(skippedCount);
      const eligibleUserIds = new Set(eligible.map((p) => p.user_id));

      const instances = await fetchInstancesForPush({
        engagementId: source.engagementId,
        packageId: pushSelectedPackage.package_id,
        userIds: eligibleUserIds,
      });

      if (instances.length === 0) {
        setPushResult({ pushed: 0, skipped: 0, errors: 0 });
        return;
      }

      const result = await runPushQuestionnairesBatch({
        engagementId: source.engagementId,
        packageId: pushSelectedPackage.package_id,
        categories: pushSelectedCategories,
        instances,
        onProgress: setPushProgress,
      });

      setPushResult({
        pushed: result.pushed,
        skipped: result.skipped,
        errors: result.errors,
        messages: result.errorMessages,
        skipReasons: result.skipReasons,
      });
      if (result.errors > 0 && result.pushed === 0 && result.skipped === 0) {
        setPushError(result.errorMessages.join(" · ") || "Push failed for all participants");
      }
    } catch (err) {
      setPushError(getApiError(err));
    } finally {
      setPushingAnswers(false);
      setPushProgress(null);
    }
  };

  const emptyMessage = () => {
    if ((useServerPagination ? total : participants.length) === 0) return "No participants found.";
    if (search.trim() || hasActiveColumnFilters) {
      return "No results match your filters or search.";
    }
    return "No participants found.";
  };

  return (
    <>
      <Modal
        embedded={isPage}
        open={isActive}
        onClose={onClose}
        title={modalTitle(source)}
        maxWidthClassName={isPage ? "max-w-none" : "max-w-5xl"}
      >
        {/* Search */}
        <div className="mb-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
            <input
              type="search"
              placeholder="Search by name, phone, email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:border-transparent"
            />
          </div>
        </div>

        {/* Column filters */}
        {!loading && !error && participants.length > 0 && (
          <div className="mb-4 flex flex-wrap items-end gap-2 sm:gap-3">
            <div className="flex flex-col gap-0.5 min-w-[140px]">
              <label className="text-xs font-medium text-zinc-500">Booking ID</label>
              <select
                value={columnFilters.bookingId}
                onChange={(e) =>
                  setColumnFilters((f) => ({ ...f, bookingId: e.target.value as BoolFilter }))
                }
                className={filterSelectClass}
              >
                <option value="all">All</option>
                <option value="yes">With booking ID</option>
                <option value="no">Without booking ID</option>
              </select>
            </div>
            {source.kind === "engagement-id" && (
              <div className="flex flex-col gap-0.5 min-w-[140px]">
                <label className="text-xs font-medium text-zinc-500">Booking date</label>
                <select
                  value={columnFilters.bookingDate}
                  onChange={(e) =>
                    setColumnFilters((f) => ({ ...f, bookingDate: e.target.value }))
                  }
                  className={filterSelectClass}
                  disabled={bookingDatesLoading}
                >
                  <option value="">All dates</option>
                  {bookingDateOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {source.kind === "engagement-id" && (
              <div className="flex flex-col gap-0.5 min-w-[180px]">
                <label className="text-xs font-medium text-zinc-500">Reports ready</label>
                <select
                  value={columnFilters.reportsReady}
                  onChange={(e) =>
                    setColumnFilters((f) => ({
                      ...f,
                      reportsReady: e.target.value as ReportsReadyFilter,
                    }))
                  }
                  className={filterSelectClass}
                >
                  <option value="all">All</option>
                  <option value="bio_ai">BioAi url ready</option>
                  <option value="blood">Blood report url ready</option>
                  <option value="both">BioAi + Blood report url ready</option>
                  <option value="missing">Missing report Url</option>
                </select>
              </div>
            )}
            {hasEngagementFields && (
              <>
            <div className="flex flex-col gap-0.5 min-w-[140px]">
              <label className="text-xs font-medium text-zinc-500">Engagement date</label>
              <select
                value={columnFilters.engagementDate}
                onChange={(e) =>
                  setColumnFilters((f) => ({ ...f, engagementDate: e.target.value }))
                }
                className={filterSelectClass}
              >
                <option value="">All dates</option>
                {dateOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-0.5 min-w-[140px]">
              <label className="text-xs font-medium text-zinc-500">Department</label>
              <select
                value={columnFilters.department}
                onChange={(e) =>
                  setColumnFilters((f) => ({ ...f, department: e.target.value }))
                }
                className={filterSelectClass}
              >
                <option value="">All departments</option>
                {departmentOptions.map((d) => (
                  <option key={d.slug} value={d.slug}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            {visibleExpertTypes.map((et) => (
              <div key={et.type_key} className="flex flex-col gap-0.5 min-w-[120px]">
                <label className="text-xs font-medium text-zinc-500">
                  {et.type} consultation
                </label>
                <select
                  value={columnFilters.consultationFilters[et.type_key] ?? "all"}
                  onChange={(e) =>
                    setColumnFilters((f) => ({
                      ...f,
                      consultationFilters: {
                        ...f.consultationFilters,
                        [et.type_key]: e.target.value as BoolFilter,
                      },
                    }))
                  }
                  className={filterSelectClass}
                >
                  <option value="all">All</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
            ))}
            <div className="flex flex-col gap-0.5">
              <label className="text-xs font-medium text-zinc-500 invisible select-none" aria-hidden>
                Select
              </label>
              <button
                type="button"
                onClick={toggleSelectionMode}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
                  selectionMode
                    ? "border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800"
                    : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"
                }`}
                aria-pressed={selectionMode}
              >
                <MousePointerClick className="w-4 h-4" />
                Select
              </button>
            </div>
              </>
            )}
            {!hasEngagementFields && (
              <div className="flex flex-col gap-0.5">
                <label className="text-xs font-medium text-zinc-500 invisible select-none" aria-hidden>
                  Select
                </label>
                <button
                  type="button"
                  onClick={toggleSelectionMode}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
                    selectionMode
                      ? "border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800"
                      : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"
                  }`}
                  aria-pressed={selectionMode}
                >
                  <MousePointerClick className="w-4 h-4" />
                  Select
                </button>
              </div>
            )}
            {hasActiveColumnFilters && (
              <button
                type="button"
                onClick={() => setColumnFilters(DEFAULT_COLUMN_FILTERS)}
                className="text-xs text-zinc-600 hover:text-zinc-900 underline pb-1.5"
              >
                Clear filters
              </button>
            )}
          </div>
        )}

        {selectionMode && selectedCount > 0 && !loading && !error && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
            <span>
              <span className="font-medium">{selectedCount}</span> selected
              {allMatchingSelected && matchingTotal > visibleRows.length && (
                <span className="text-zinc-500"> (all {matchingTotal} matching)</span>
              )}
            </span>
            <span className="text-zinc-400">·</span>
            <span>
              {visibleRows.length} shown · {useServerPagination ? total : participants.length} total
            </span>
            {selectAllError && (
              <>
                <span className="text-zinc-400">·</span>
                <span className="text-red-600 text-xs">{selectAllError}</span>
              </>
            )}
            <div ref={bulkActionsRef} className="relative ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkActionsOpen((open) => !open)}
                disabled={bulkActionBusy || resolvingSelection}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {resolvingSelection ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : null}
                Actions
                {!resolvingSelection && <ChevronDown className="w-4 h-4" />}
              </button>
              {bulkActionsOpen && (
                <div className="absolute right-0 top-full z-20 mt-1 w-52 rounded-lg border border-zinc-200 bg-white py-1 shadow-lg">
                  {mayEditReports && <button
                    type="button"
                    onClick={handleExportSelected}
                    disabled={resolvingSelection}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    Export
                  </button>}
                  {canNotify && (
                    <button
                      type="button"
                      onClick={handleOpenNotify}
                      disabled={resolvingSelection || allSelectedServiceBlocked}
                      title={allSelectedServiceBlocked ? PARTICIPANT_UNPAID_TOOLTIP : undefined}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Bell className="w-4 h-4" />
                      Send notification
                    </button>
                  )}
                  {canLoadBloodReports && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoadBloodError(null);
                        setLoadBloodResult(null);
                        setLoadBloodProgress(null);
                        setLoadBloodOpen(true);
                        setBulkActionsOpen(false);
                      }}
                      disabled={bulkActionBusy || allSelectedServiceBlocked}
                      title={allSelectedServiceBlocked ? PARTICIPANT_UNPAID_TOOLTIP : undefined}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <TestTubes className="w-4 h-4" />
                      Load blood reports
                    </button>
                  )}
                  {canLoadBioaiReports && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoadBioaiError(null);
                        setLoadBioaiResult(null);
                        setLoadBioaiProgress(null);
                        setLoadBioaiOpen(true);
                        setBulkActionsOpen(false);
                      }}
                      disabled={bulkActionBusy || allSelectedServiceBlocked}
                      title={allSelectedServiceBlocked ? PARTICIPANT_UNPAID_TOOLTIP : undefined}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Brain className="w-4 h-4" />
                      Load BioAI reports
                    </button>
                  )}
                  {canPushAnswers && (
                    <button
                      type="button"
                      onClick={() => {
                        setPushError(null);
                        setPushResult(null);
                        setPushProgress(null);
                        setPushAnswersOpen(true);
                        setBulkActionsOpen(false);
                      }}
                      disabled={bulkActionBusy || allSelectedServiceBlocked}
                      title={allSelectedServiceBlocked ? PARTICIPANT_UNPAID_TOOLTIP : undefined}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Send className="w-4 h-4" />
                      Push answers
                    </button>
                  )}
                  {canRemoveReports && (
                    <>
                      <div className="my-1 border-t border-zinc-100" />
                      <button
                        type="button"
                        onClick={() => {
                          setRemoveReportsError(null);
                          setRemoveReportsResult(null);
                          setRemoveReportsProgress(null);
                          setRemoveReportsOpen(true);
                          setBulkActionsOpen(false);
                        }}
                        disabled={bulkActionBusy || allSelectedServiceBlocked}
                        title={allSelectedServiceBlocked ? PARTICIPANT_UNPAID_TOOLTIP : undefined}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <FileX className="w-4 h-4" />
                        Remove Reports
                      </button>
                    </>
                  )}
                  {canDeleteRows && (
                    <>
                      <div className="my-1 border-t border-zinc-100" />
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteSelectedOpen(true);
                          setBulkActionsOpen(false);
                        }}
                        disabled={bulkActionBusy || !engagementIdForDelete}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete
                      </button>
                    </>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={clearSelection}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-900"
              >
                <X className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          </div>
        )}

        {/* State: loading */}
        {loading && participants.length === 0 && (
          <div className="py-12 flex flex-col items-center gap-3 text-zinc-400">
            <Loader2 className="w-7 h-7 animate-spin" />
            <span className="text-sm">Loading participants…</span>
          </div>
        )}

        {/* State: error */}
        {!loading && error && participants.length === 0 && (
          <div className="py-6 text-center">
            <p className="text-red-600 text-sm mb-3">{error}</p>
            <button
              onClick={() => {
                setPage(1);
                void fetchParticipants();
              }}
              className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800"
            >
              Retry
            </button>
          </div>
        )}

        {/* State: empty */}
        {!loading && !error && visibleRows.length === 0 && participants.length === 0 && (
          <div className="py-12 flex flex-col items-center gap-3 text-zinc-400">
            <Users className="w-10 h-10" />
            <p className="text-sm">{emptyMessage()}</p>
          </div>
        )}

        {/* Table */}
        {!error && visibleRows.length > 0 && (
          <>
            {consultationUpdateError && (
              <p className="text-sm text-red-600 mb-3">{consultationUpdateError}</p>
            )}
            {bookingIdUpdateError && (
              <p className="text-sm text-red-600 mb-3">{bookingIdUpdateError}</p>
            )}
            {collectedAtUpdateError && (
              <p className="text-sm text-red-600 mb-3">{collectedAtUpdateError}</p>
            )}
            {paidUpdateError && <p className="text-sm text-red-600 mb-3">{paidUpdateError}</p>}
            {bookingIdEditMode && canEditBookingId && (
              <p className="text-xs text-zinc-500 mb-3">
                Updates the current active collection&apos;s lab booking ID (same as in Blood
                collection history).
              </p>
            )}
            {collectedAtEditMode && canEditCollectedAt && (
              <p className="text-xs text-zinc-500 mb-3">
                Sets when the sample was collected (IST) on the current active collection. Clear the
                field to remove collected time.
              </p>
            )}
            {paidEditMode && canEditPaid && (
              <p className="text-xs text-zinc-500 mb-3">
                Marks whether this participant has paid for a patient-paid engagement.
              </p>
            )}
            {scheduleUpdateError && (
              <p className="text-sm text-red-600 mb-3">{scheduleUpdateError}</p>
            )}
            {Object.keys(scheduleDrafts).length > 0 && (
              <p className="text-sm text-amber-700 mb-3">
                Date changed — select a cabin and slot to complete the update.
              </p>
            )}
            {selectedCount === 0 && (
              <p className="text-xs text-zinc-500 mb-3">
                {useServerPagination
                  ? `${visibleRows.length} shown · ${total} total`
                  : visibleRows.length === participants.length
                  ? `${participants.length} participant${participants.length !== 1 ? "s" : ""}`
                  : `${visibleRows.length} shown · ${participants.length} total`}
                {" · "}
                {useServerPagination ? (
                  statsLoading ? (
                    <span className="text-zinc-400">checking blood tests…</span>
                  ) : participantStats ? (
                    <>
                      <BloodTestCompleteCount
                        complete={bloodTestCompleteInView}
                        total={bloodTestFilteredTotal}
                        notReadyParticipants={bloodTestNotReadyInView}
                        notReadyNames={bloodTestNotReadyNames}
                      />
                      {hasParticipantViewFilter && (
                        <>
                          {" · "}
                          <BloodTestCompleteCount
                            complete={bloodTestCompleteTotal}
                            total={bloodTestOverallTotal}
                            notReadyParticipants={bloodTestNotReadyTotal}
                          />
                          <span className="text-zinc-500"> overall</span>
                        </>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void fetchParticipantStats()}
                      className="text-zinc-700 underline decoration-dotted decoration-zinc-400 hover:text-zinc-900"
                    >
                      Check blood test status
                    </button>
                  )
                ) : (
                  <BloodTestCompleteCount
                    complete={bloodTestCompleteInView}
                    total={bloodTestFilteredTotal}
                    notReadyParticipants={bloodTestNotReadyInView}
                    notReadyNames={bloodTestNotReadyNames}
                  />
                )}
                <span className="text-zinc-400">
                  {selectionMode
                    ? " — use the checkbox to select all matching participants"
                    : " — click a participant to view details, or Select to multi-select"}
                </span>
              </p>
            )}

            {isPage && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-500">
                  Column preset controls questionnaires and reports; use Clinical details on a row for
                  blood, Bio AI, Fitprint, and category breakdown.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600">
                    View
                    <select
                      value={rosterColumnPreset}
                      disabled={showAllColumns}
                      onChange={(e) => setRosterColumnPreset(e.target.value as RosterColumnPreset)}
                      className="rounded border border-zinc-300 px-2 py-1 text-xs bg-white"
                    >
                      <option value="scheduling">Scheduling + reports</option>
                      <option value="questionnaires">Questionnaires</option>
                      <option value="reports">Reports</option>
                      <option value="all">Reports + questionnaires</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showAllColumns}
                      onChange={(e) => setShowAllColumns(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    Show all columns
                  </label>
                </div>
              </div>
            )}

            {isPage && rosterSummary && rosterSummary.total_participants > 0 && (
              <div className="mb-4 grid grid-cols-2 lg:grid-cols-3 gap-2">
                <CompletenessSummaryCard
                  label="Booking ID"
                  count={rosterSummary.with_booking_id}
                  total={rosterSummary.total_participants}
                  tone="emerald"
                />
                <CompletenessSummaryCard
                  label="Blood report"
                  count={rosterSummary.blood_report}
                  total={rosterSummary.total_participants}
                  tone="sky"
                />
                <CompletenessSummaryCard
                  label="Bio AI report"
                  count={rosterSummary.bio_ai_report}
                  total={rosterSummary.total_participants}
                  tone="violet"
                />
                <CompletenessSummaryCard
                  label="Questionnaire filled"
                  count={rosterSummary.questionnaire_filled}
                  total={rosterSummary.total_participants}
                  tone="emerald"
                />
              </div>
            )}

            <div
              ref={scrollContainerRef}
              className={
                isPage
                  ? "overflow-x-auto rounded-lg border border-zinc-200"
                  : "overflow-x-auto overflow-y-auto max-h-[min(60vh,640px)] rounded-lg border border-zinc-200"
              }
            >
              <table
                className={`w-full text-sm ${compactRoster ? "min-w-[960px]" : "min-w-[1500px]"}`}
              >
                <thead className={isPage ? "sticky top-0 z-10" : undefined}>
                  <tr className="border-b border-zinc-200 bg-zinc-50">
                    {selectionMode && (
                    <th className="w-10 px-2 py-3 text-left">
                      {selectAllLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-zinc-400" aria-hidden />
                      ) : (
                        <input
                          ref={selectAllRef}
                          type="checkbox"
                          checked={allMatchingSelected}
                          onChange={() => void toggleSelectAllMatching()}
                          className="w-4 h-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                          aria-label={
                            useServerPagination
                              ? `Select all ${matchingTotal} matching participants`
                              : "Select all participants"
                          }
                          title={
                            useServerPagination
                              ? `Select all ${matchingTotal} matching participants across all pages`
                              : "Select all"
                          }
                        />
                      )}
                    </th>
                    )}
                    {compactRoster && (
                      <th className="w-9 px-1 py-3" aria-label="Expand row" />
                    )}
                    <th
                      className={`px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap ${
                        isPage ? "sticky left-0 z-[11] bg-zinc-50 shadow-[1px_0_0_0_rgb(228_228_231)]" : ""
                      }`}
                    >
                      {compactRoster ? "Participant" : "Name"}
                    </th>
                    {!compactRoster && (
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      Phone
                    </th>
                    )}
                    {!compactRoster && (
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      Gender
                    </th>
                    )}
                    {!compactRoster && (
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      Email
                    </th>
                    )}
                    {showPaidColumn && (
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      <EditableColumnHeader
                        label="Paid"
                        editable={canEditPaid}
                        isEditing={paidEditMode}
                        onToggleEdit={() => setPaidEditMode((v) => !v)}
                        editTitle="paid status"
                      />
                    </th>
                    )}
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      <EditableColumnHeader
                        label="Booking Id"
                        editable={canEditBookingId}
                        isEditing={bookingIdEditMode}
                        onToggleEdit={() => setBookingIdEditMode((v) => !v)}
                        editTitle="booking id"
                      />
                    </th>
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      <EditableColumnHeader
                        label="Collected at"
                        editable={canEditCollectedAt}
                        isEditing={collectedAtEditMode}
                        onToggleEdit={() => setCollectedAtEditMode((v) => !v)}
                        editTitle="collected at"
                      />
                    </th>
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      Collections
                    </th>
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      <EditableColumnHeader
                        label="Engagement Date"
                        editable={canEditSchedule}
                        isEditing={engagementDateEditMode}
                        onToggleEdit={() => setEngagementDateEditMode((v) => !v)}
                        editTitle="engagement date"
                      />
                    </th>
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      <EditableColumnHeader
                        label="Slot Start Time"
                        editable={canEditSchedule}
                        isEditing={slotStartTimeEditMode}
                        onToggleEdit={() => setSlotStartTimeEditMode((v) => !v)}
                        editTitle="slot start time"
                      />
                    </th>
                    {!compactRoster && (
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      <EditableColumnHeader
                        label="Blood Collection Cabin"
                        editable={canEditSchedule}
                        isEditing={bloodCollectionCabinEditMode}
                        onToggleEdit={() => setBloodCollectionCabinEditMode((v) => !v)}
                        editTitle="blood collection cabin"
                      />
                    </th>
                    )}
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        Department
                        {canEditDepartment && (
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setDepartmentEditMode((v) => !v);
                            }}
                            className={`inline-flex items-center justify-center p-0.5 rounded hover:bg-zinc-200 ${
                              departmentEditMode ? "text-zinc-900" : "text-zinc-500"
                            }`}
                            title={departmentEditMode ? "Done editing departments" : "Edit departments"}
                            aria-label={departmentEditMode ? "Done editing departments" : "Edit departments"}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </span>
                    </th>
                    {!compactRoster && (
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      Blood Group
                    </th>
                    )}
                    {showReportsInCompact && (
                      <>
                        <th className="px-2 py-3 text-center text-xs font-medium text-zinc-600 whitespace-nowrap">
                          Blood report
                        </th>
                        <th className="px-2 py-3 text-center text-xs font-medium text-zinc-600 whitespace-nowrap">
                          Blood values
                        </th>
                        <th className="px-2 py-3 text-center text-xs font-medium text-zinc-600 whitespace-nowrap">
                          Bio AI report
                        </th>
                        <th className="px-2 py-3 text-center text-xs font-medium text-zinc-600 whitespace-nowrap">
                          Bio AI values
                        </th>
                        <th className="px-2 py-3 text-center text-xs font-medium text-zinc-600 whitespace-nowrap">
                          Fitprint report
                        </th>
                        <th className="px-2 py-3 text-center text-xs font-medium text-zinc-600 whitespace-nowrap">
                          Fitprint values
                        </th>
                      </>
                    )}
                    {showQuestionnairesInCompact &&
                      questionnaireColumns.metsights.map((col) => (
                        <th
                          key={`m-h-${col.key}`}
                          className="px-1 py-3 text-center text-xs font-medium text-zinc-600 whitespace-nowrap max-w-[80px] truncate"
                          title={col.label}
                        >
                          {col.label}
                        </th>
                      ))}
                    {showQuestionnairesInCompact &&
                      questionnaireColumns.supershyft.map((col) => (
                        <th
                          key={`s-h-${col.key}`}
                          className="px-1 py-3 text-center text-xs font-medium text-violet-700 whitespace-nowrap max-w-[80px] truncate"
                          title={col.label}
                        >
                          {col.label}
                        </th>
                      ))}
                    {visibleExpertTypes.map((et) => (
                    <th key={et.type_key} className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      <EditableColumnHeader
                        label={`${et.type} Consultation`}
                        editable={canEditConsultation}
                        isEditing={consultationEditMode.has(et.type_key)}
                        onToggleEdit={() => toggleConsultationEditMode(et.type_key)}
                        editTitle={`${et.type.toLowerCase()} consultation`}
                      />
                    </th>
                    ))}
                    {!compactRoster && (
                    <>
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      Profile Created On Metsights
                    </th>
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      Primary Record Synced
                    </th>
                    <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                      FitPrint Record Synced
                    </th>
                    </>
                    )}
                    {canDeleteRows && (
                      <th className="px-3 sm:px-4 py-3 text-left font-medium text-zinc-600 whitespace-nowrap">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((p, idx) => {
                    const checked = selectedUserIds.has(p.user_id);
                    const scheduleDraft = scheduleDrafts[p.user_id];
                    const draftDate = scheduleDraft?.engagement_date ?? p.engagement_date ?? "";
                    const draftCabin = scheduleDraft
                      ? scheduleDraft.blood_collection_cabin
                      : p.blood_collection_cabin ?? "";
                    const draftSlot = scheduleDraft
                      ? scheduleDraft.slot_start_time
                      : normalizeSlotToHhmm(p.slot_start_time);
                    const rowUnpaid = isParticipantUnpaid(engagementPaymentType, p);
                    const rowCanEditSchedule = canEditSchedule && !rowUnpaid;
                    const rowCanEditBookingId = canEditBookingId && !rowUnpaid;
                    const rowCanEditCollectedAt = canEditCollectedAt && !rowUnpaid;
                    const showDateEditor =
                      (engagementDateEditMode && rowCanEditSchedule) || Boolean(scheduleDraft);
                    const showCabinEditor =
                      (bloodCollectionCabinEditMode && rowCanEditSchedule) || Boolean(scheduleDraft);
                    const showSlotEditor =
                      (slotStartTimeEditMode && rowCanEditSchedule) ||
                      Boolean(scheduleDraft?.blood_collection_cabin);
                    const rosterExpanded = expandedRosterUserIds.has(p.user_id);
                    return (
                      <>
                      <tr
                        key={`${p.engagement_participant_id ?? p.user_id}-${idx}`}
                        className={`border-b border-zinc-100 last:border-0 cursor-pointer hover:bg-zinc-50 ${
                          selectionMode && checked ? "bg-zinc-50" : ""
                        }`}
                        onClick={() => handleRowClick(p.user_id)}
                      >
                        {selectionMode && (
                        <td
                          className="w-10 px-2 py-2.5 sm:py-3"
                          onClick={(ev) => ev.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRowSelection(p.user_id)}
                            className="w-4 h-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                            aria-label={`Select ${fullName(p)}`}
                          />
                        </td>
                        )}
                        {compactRoster && (
                          <td className="w-9 px-1 py-2.5 sm:py-3" onClick={(ev) => ev.stopPropagation()}>
                            <RosterExpandToggle
                              expanded={rosterExpanded}
                              onToggle={() => toggleRosterExpand(p.user_id)}
                            />
                          </td>
                        )}
                        <td
                          className={`px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-800 ${
                            isPage
                              ? "sticky left-0 z-[1] bg-white shadow-[1px_0_0_0_rgb(244_244_245)]"
                              : ""
                          }`}
                        >
                          <div className="font-medium leading-tight whitespace-nowrap inline-flex items-center flex-wrap gap-1">
                            <EntityLink to={entityPath.user(p.user_id)} title="Open this person's journey">
                              {fullName(p)}
                            </EntityLink>
                            {showPaidColumn && rowUnpaid && <ParticipantUnpaidBadge />}
                          </div>
                          {compactRoster && (
                            <div className="text-xs text-zinc-500 mt-0.5 space-y-0.5">
                              {p.phone ? <div>{p.phone}</div> : null}
                              {p.email ? <div className="truncate max-w-[200px]">{p.email}</div> : null}
                            </div>
                          )}
                          {isPage && source.kind === "engagement-id" && (
                            <button
                              type="button"
                              className="mt-1 text-xs font-medium text-sky-700 hover:underline disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline"
                              disabled={rowUnpaid}
                              title={rowUnpaid ? PARTICIPANT_UNPAID_TOOLTIP : undefined}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                if (!rowUnpaid) setClinicalDrawerParticipant(p);
                              }}
                            >
                              Clinical details
                            </button>
                          )}
                        </td>
                        {!compactRoster && (
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap">
                          {p.phone || "—"}
                        </td>
                        )}
                        {!compactRoster && (
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap">
                          {p.gender || "—"}
                        </td>
                        )}
                        {!compactRoster && (
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap">
                          {p.email || "—"}
                        </td>
                        )}
                        {showPaidColumn && (
                        <td
                          className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                          onClick={(ev) => {
                            if (paidEditMode && canEditPaid) ev.stopPropagation();
                          }}
                        >
                          {paidEditMode && canEditPaid ? (
                            <select
                              value={boolToSelectValue(p.paid ?? false)}
                              disabled={paidUpdateLoading === p.user_id}
                              onChange={(e) => {
                                const nextValue = selectValueToBool(e.target.value);
                                if (nextValue === null) return;
                                if (Boolean(p.paid) === nextValue) return;
                                void handlePaidUpdate(p, nextValue);
                              }}
                              className="max-w-[100px] px-2 py-1 rounded-lg border border-zinc-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:opacity-50"
                            >
                              {PAID_SELECT_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span>{p.paid ? "Yes" : "No"}</span>
                          )}
                        </td>
                        )}
                        <td
                          className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                          onClick={(ev) => {
                            if (bookingIdEditMode && rowCanEditBookingId) ev.stopPropagation();
                          }}
                        >
                          {bookingIdEditMode && rowCanEditBookingId ? (
                            <input
                              key={`${p.user_id}-${p.booking_id ?? ""}`}
                              type="text"
                              defaultValue={p.booking_id ?? ""}
                              disabled={bookingIdUpdateLoading === p.user_id}
                              placeholder="—"
                              onBlur={(e) => {
                                void handleBookingIdUpdate(p, e.target.value);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className="max-w-[160px] px-2 py-1 rounded-lg border border-zinc-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:opacity-50"
                              aria-label={`Booking Id for ${fullName(p)}`}
                            />
                          ) : (
                            p.booking_id || "—"
                          )}
                        </td>
                        <td
                          className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                          onClick={(ev) => {
                            if (collectedAtEditMode && rowCanEditCollectedAt) ev.stopPropagation();
                          }}
                        >
                          {collectedAtEditMode && rowCanEditCollectedAt ? (
                            <input
                              key={`${p.user_id}-${pickCurrentBloodBooking(p.blood_bookings ?? [])?.collected_at ?? ""}`}
                              type="datetime-local"
                              defaultValue={formatCollectedAtForDatetimeLocal(
                                pickCurrentBloodBooking(p.blood_bookings ?? [])?.collected_at
                              )}
                              disabled={collectedAtUpdateLoading === p.user_id}
                              onBlur={(e) => {
                                void handleCollectedAtUpdate(p, e.target.value);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className="max-w-[200px] px-2 py-1 rounded-lg border border-zinc-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:opacity-50"
                              aria-label={`Collected at for ${fullName(p)}`}
                            />
                          ) : (
                            formatCollectedAtDisplay(
                              pickCurrentBloodBooking(p.blood_bookings ?? [])?.collected_at
                            )
                          )}
                        </td>
                        <td
                          className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                          onClick={(ev) => ev.stopPropagation()}
                        >
                          <button
                            type="button"
                            title={
                              rowUnpaid
                                ? PARTICIPANT_UNPAID_TOOLTIP
                                : summarizeBloodCollections(p.blood_bookings ?? []).hint
                            }
                            className="text-sm text-left text-zinc-800 underline decoration-zinc-300 hover:decoration-zinc-800 max-w-[140px]"
                            onClick={() => setCollectionsDrawerParticipant(p)}
                          >
                            {summarizeBloodCollections(p.blood_bookings ?? []).shortLabel}
                          </button>
                        </td>
                        <td
                          className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                          onClick={(ev) => {
                            if (showDateEditor && rowCanEditSchedule) ev.stopPropagation();
                          }}
                        >
                          {showDateEditor && rowCanEditSchedule ? (
                            <select
                              value={draftDate}
                              disabled={scheduleUpdateLoading === p.user_id}
                              onChange={(e) => {
                                const next = e.target.value;
                                if (!next) return;
                                handleDateChange(p, next);
                              }}
                              className="max-w-[160px] px-2 py-1 rounded-lg border border-zinc-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:opacity-50"
                              aria-label={`Engagement date for ${fullName(p)}`}
                            >
                              <option value="">—</option>
                              {getAvailableDates(engagementPublicSlotDetail, draftDate || p.engagement_date).map(
                                (dateOption) => (
                                  <option key={dateOption} value={dateOption}>
                                    {dateOption}
                                  </option>
                                )
                              )}
                            </select>
                          ) : (
                            p.engagement_date || "—"
                          )}
                        </td>
                        <td
                          className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                          onClick={(ev) => {
                            if (showSlotEditor && rowCanEditSchedule) ev.stopPropagation();
                          }}
                        >
                          {showSlotEditor && rowCanEditSchedule ? (
                            <select
                              value={draftSlot}
                              disabled={
                                scheduleUpdateLoading === p.user_id ||
                                !draftDate ||
                                !draftCabin
                              }
                              onChange={(e) => {
                                const next = e.target.value;
                                if (!next) return;
                                handleSlotChange(p, next);
                              }}
                              className="max-w-[160px] px-2 py-1 rounded-lg border border-zinc-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:opacity-50"
                              aria-label={`Slot start time for ${fullName(p)}`}
                            >
                              <option value="">
                                {scheduleDraft && !scheduleDraft.blood_collection_cabin
                                  ? "Select cabin first"
                                  : "—"}
                              </option>
                              {getAvailableSlots(
                                engagementPublicSlotDetail,
                                draftDate,
                                draftCabin,
                                draftSlot || p.slot_start_time
                              ).map((slotOption) => (
                                <option key={slotOption.slot} value={normalizeSlotToHhmm(slotOption.slot)}>
                                  {slotOption.slot}
                                </option>
                              ))}
                            </select>
                          ) : scheduleDraft && !scheduleDraft.blood_collection_cabin ? (
                            <span className="text-xs text-amber-700">Select cabin</span>
                          ) : (
                            p.slot_start_time || "—"
                          )}
                        </td>
                        {!compactRoster && (
                        <td
                          className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                          onClick={(ev) => {
                            if (showCabinEditor && rowCanEditSchedule) ev.stopPropagation();
                          }}
                        >
                          {showCabinEditor && rowCanEditSchedule ? (
                            <select
                              value={draftCabin}
                              disabled={scheduleUpdateLoading === p.user_id || !draftDate}
                              onChange={(e) => {
                                const next = e.target.value;
                                if (!next) return;
                                handleCabinChange(p, next);
                              }}
                              className="max-w-[180px] px-2 py-1 rounded-lg border border-zinc-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:opacity-50"
                              aria-label={`Blood collection cabin for ${fullName(p)}`}
                            >
                              <option value="">
                                {scheduleDraft ? "Select cabin" : "—"}
                              </option>
                              {getAvailableCabins(
                                engagementPublicSlotDetail,
                                draftDate,
                                draftCabin || p.blood_collection_cabin
                              ).map((cabin) => (
                                <option key={cabin.cabin_key} value={cabin.cabin_key}>
                                  {cabin.cabin_name || cabin.cabin_key}
                                </option>
                              ))}
                            </select>
                          ) : (
                            p.blood_collection_cabin || "—"
                          )}
                        </td>
                        )}
                        <td
                          className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                          onClick={(ev) => {
                            if (departmentEditMode && canEditDepartment) ev.stopPropagation();
                          }}
                        >
                          {departmentEditMode && canEditDepartment ? (
                            <select
                              key={`${p.user_id}-${p.participant_department ?? ""}`}
                              value={p.participant_department ?? ""}
                              onChange={(e) => {
                                const slug = e.target.value;
                                if (!slug || slug === (p.participant_department ?? "")) return;
                                const dept = orgDepartments.find((d) => d.slug === slug);
                                if (dept) {
                                  setDepartmentUpdateError(null);
                                  setDepartmentConfirm({
                                    participant: p,
                                    slug: dept.slug,
                                    label: dept.department,
                                  });
                                }
                              }}
                              className="max-w-[160px] px-2 py-1 rounded-lg border border-zinc-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900"
                            >
                              <option value="">
                                {resolveDepartmentDisplay(p.participant_department, orgDepartments) === "—"
                                  ? "—"
                                  : resolveDepartmentDisplay(p.participant_department, orgDepartments)}
                              </option>
                              {orgDepartments.map((d) => (
                                <option key={d.slug} value={d.slug}>
                                  {d.department}
                                </option>
                              ))}
                            </select>
                          ) : (
                            resolveDepartmentDisplay(p.participant_department, orgDepartments)
                          )}
                        </td>
                        {!compactRoster && (
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap">
                          {p.participant_blood_group || "—"}
                        </td>
                        )}
                        {showReportsInCompact && <RosterBloodCells participant={p} />}
                        {showReportsInCompact && <RosterBioAiCells participant={p} />}
                        {showReportsInCompact && <RosterFitprintCells participant={p} />}
                        {showQuestionnairesInCompact &&
                          questionnaireColumns.metsights.map((col) => (
                            <td key={`m-${p.user_id}-${col.key}`} className="px-1 py-2.5">
                              <QuestionnaireCategoryCell participant={p} column={col} />
                            </td>
                          ))}
                        {showQuestionnairesInCompact &&
                          questionnaireColumns.supershyft.map((col) => (
                            <td key={`s-${p.user_id}-${col.key}`} className="px-1 py-2.5">
                              <QuestionnaireCategoryCell participant={p} column={col} />
                            </td>
                          ))}
                        {visibleExpertTypes.map((et) => (
                        <td
                          key={et.type_key}
                          className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                          onClick={(ev) => {
                            if (
                              consultationEditMode.has(et.type_key) &&
                              canEditConsultation
                            ) {
                              ev.stopPropagation();
                            }
                          }}
                        >
                          {renderConsultationCell(p, et.type_key)}
                        </td>
                        ))}
                        {!compactRoster && (
                        <>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap">
                          {formatBool(p.is_profile_created_on_metsights)}
                        </td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap">
                          {formatBool(p.is_primary_record_id_synced)}
                        </td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap">
                          {formatBool(p.is_fitprint_record_id_synced)}
                        </td>
                        </>
                        )}
                        {canDeleteRows && (
                          <td
                            className="px-3 sm:px-4 py-2.5 sm:py-3 text-zinc-600 whitespace-nowrap"
                            onClick={(ev) => ev.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteNeedsForce(false);
                                setDeleteTarget(p);
                              }}
                              className="inline-flex items-center justify-center p-2 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                              title="Delete participant from this engagement"
                              aria-label="Delete participant from this engagement"
                              disabled={deleteLoading}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                      {compactRoster && rosterExpanded && (
                        <ParticipantRosterExpandRow participant={p} colSpan={24} />
                      )}
                      </>
                    );
                  })}
                </tbody>
              </table>
              {hasMore && <div ref={loadMoreRef} className="h-4 w-full" aria-hidden />}
            </div>

            {(total > 0 || loadingMore) && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-600">
                <span>
                  Showing {visibleRows.length} of {total}
                  {loadingMore ? " · loading more…" : ""}
                </span>
                {loadingMore && (
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-400" aria-hidden />
                )}
              </div>
            )}
            {error && participants.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-red-600">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void fetchParticipants()}
                  className="px-3 py-1.5 rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                >
                  Retry
                </button>
              </div>
            )}
          </>
        )}
      </Modal>

      {canNotify && engagementForNotify && (
        <EngagementNotificationModal
          open={notifyOpen}
          onClose={() => setNotifyOpen(false)}
          engagement={engagementForNotify}
          scopedRecipients={
            notifyRecipients.length > 0 ? notifyRecipients : selectedServicePartition.eligible
          }
          scopedPaymentSkippedCount={
            notifyRecipients.length > 0
              ? notifyPaymentSkippedCount
              : selectedServicePartition.skippedCount
          }
        />
      )}

      {canLoadBloodReports && (
        <Modal
          open={loadBloodOpen}
          onClose={() => {
            if (!loadingBloodReports) {
              setLoadBloodOpen(false);
              setLoadBloodResult(null);
              setLoadBloodError(null);
            }
          }}
          title="Load Blood Reports"
          maxWidthClassName="max-w-md"
        >
          <div className="space-y-4">
            {!loadBloodResult && !loadBloodError && !loadingBloodReports && (
              <>
                <p className="text-sm text-zinc-700">
                  Run the full blood report pipeline for{" "}
                  <span className="font-semibold">{selectedCount}</span> selected participant
                  {selectedCount !== 1 ? "s" : ""}:
                </p>
                <ul className="text-xs text-zinc-500 space-y-1 list-disc pl-4">
                  <li>Fetch the report and digital values from the lab partner</li>
                  <li>Update individual health report records</li>
                  <li>Draft blood-parameter questionnaire responses</li>
                  <li>Sync unsubmitted blood categories to Metsights</li>
                </ul>
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Notifications will <span className="font-semibold">not</span> be sent.
                </p>
              </>
            )}

            {loadingBloodReports && (
              <div className="py-6 flex flex-col items-center gap-3 text-zinc-500">
                <Loader2 className="w-6 h-6 animate-spin" />
                <div className="text-center space-y-1">
                  <p className="text-sm">
                    Loading blood reports
                    {loadBloodProgress
                      ? `… ${loadBloodProgress.current}/${loadBloodProgress.total}`
                      : ` for ${selectedCount} participant${selectedCount !== 1 ? "s" : ""}…`}
                  </p>
                  <p className="text-xs text-zinc-400">This may take several minutes.</p>
                </div>
                {loadBloodProgress && loadBloodProgress.total > 0 && (
                  <div className="w-full max-w-xs space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                      <div
                        className="h-full rounded-full bg-zinc-800 transition-[width] duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (loadBloodProgress.current / loadBloodProgress.total) * 100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="text-center text-xs text-zinc-400">
                      {Math.round(
                        (loadBloodProgress.current / loadBloodProgress.total) * 100
                      )}
                      % complete
                    </p>
                  </div>
                )}
              </div>
            )}

            {loadBloodError && <p className="text-sm text-red-600">{loadBloodError}</p>}

            {loadBloodResult && (
              <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-3 text-sm space-y-2">
                {paymentSkipSummaryLine(loadBloodPaymentSkipped) && (
                  <p className="text-xs text-amber-800">
                    {paymentSkipSummaryLine(loadBloodPaymentSkipped)}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div>
                    <span className="text-zinc-500">Loaded:</span>{" "}
                    <span className="font-medium text-emerald-700">{loadBloodResult.loaded}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Skipped:</span>{" "}
                    <span className="font-medium">{loadBloodResult.skipped}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Failed:</span>{" "}
                    <span className="font-medium text-red-600">{loadBloodResult.failed}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Matched:</span>{" "}
                    <span className="font-medium">{loadBloodResult.matched}</span>
                  </div>
                </div>
                {loadBloodResult.details.length > 0 && (
                  <div className="pt-1 border-t border-zinc-200 text-xs text-zinc-600 space-y-0.5 max-h-40 overflow-y-auto">
                    {loadBloodResult.details.slice(0, 8).map((detail, index) => (
                      <div key={`${detail.user_id ?? "row"}-${index}`}>
                        {detail.user_id != null ? `User ${detail.user_id}` : "Participant"}:{" "}
                        {detail.action ?? "processed"}
                        {detail.reason ? ` — ${detail.reason}` : ""}
                      </div>
                    ))}
                    {loadBloodResult.details.length > 8 && (
                      <div className="text-zinc-400">
                        …and {loadBloodResult.details.length - 8} more
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              {!loadBloodResult && !loadBloodError && (
                <button
                  type="button"
                  onClick={() => void handleLoadBloodReports()}
                  disabled={loadingBloodReports || selectedCount === 0}
                  className="w-full sm:w-auto px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
                >
                  {loadingBloodReports
                    ? loadBloodProgress
                      ? `Loading… ${loadBloodProgress.current}/${loadBloodProgress.total}`
                      : "Loading…"
                    : "Load Blood Reports"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLoadBloodOpen(false);
                  setLoadBloodResult(null);
                  setLoadBloodError(null);
                }}
                disabled={loadingBloodReports}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
              >
                {loadBloodResult || loadBloodError ? "Close" : "Cancel"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {canLoadBioaiReports && (
        <Modal
          open={loadBioaiOpen}
          onClose={() => {
            if (!loadingBioaiReports) {
              setLoadBioaiOpen(false);
              setLoadBioaiResult(null);
              setLoadBioaiError(null);
            }
          }}
          title="Load BioAI Reports"
          maxWidthClassName="max-w-md"
        >
          <div className="space-y-4">
            {!loadBioaiResult && !loadBioaiError && !loadingBioaiReports && (
              <>
                <p className="text-sm text-zinc-700">
                  Run the full BioAI report pipeline for{" "}
                  <span className="font-semibold">{selectedCount}</span> selected participant
                  {selectedCount !== 1 ? "s" : ""}:
                </p>
                <ul className="text-xs text-zinc-500 space-y-1 list-disc pl-4">
                  <li>Check MetSights blood parameters are complete</li>
                  <li>
                    Fetch BioAI report data from MetSights (vitals optional for MetSights
                    Essentials)
                  </li>
                  <li>Register permanent PDF URL and update individual health report records</li>
                </ul>
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Notifications will <span className="font-semibold">not</span> be sent.
                </p>
              </>
            )}

            {loadingBioaiReports && (
              <div className="py-6 flex flex-col items-center gap-3 text-zinc-500">
                <Loader2 className="w-6 h-6 animate-spin" />
                <div className="text-center space-y-1">
                  <p className="text-sm">
                    Loading BioAI reports
                    {loadBioaiProgress
                      ? `… ${loadBioaiProgress.current}/${loadBioaiProgress.total}`
                      : ` for ${selectedCount} participant${selectedCount !== 1 ? "s" : ""}…`}
                  </p>
                  <p className="text-xs text-zinc-400">This may take several minutes.</p>
                </div>
                {loadBioaiProgress && loadBioaiProgress.total > 0 && (
                  <div className="w-full max-w-xs space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                      <div
                        className="h-full rounded-full bg-zinc-800 transition-[width] duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (loadBioaiProgress.current / loadBioaiProgress.total) * 100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="text-center text-xs text-zinc-400">
                      {Math.round(
                        (loadBioaiProgress.current / loadBioaiProgress.total) * 100
                      )}
                      % complete
                    </p>
                  </div>
                )}
              </div>
            )}

            {loadBioaiError && <p className="text-sm text-red-600">{loadBioaiError}</p>}

            {loadBioaiResult && (
              <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-3 text-sm space-y-2">
                {paymentSkipSummaryLine(loadBioaiPaymentSkipped) && (
                  <p className="text-xs text-amber-800">
                    {paymentSkipSummaryLine(loadBioaiPaymentSkipped)}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div>
                    <span className="text-zinc-500">Loaded:</span>{" "}
                    <span className="font-medium text-emerald-700">{loadBioaiResult.loaded}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Skipped:</span>{" "}
                    <span className="font-medium">{loadBioaiResult.skipped}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Failed:</span>{" "}
                    <span className="font-medium text-red-600">{loadBioaiResult.failed}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Matched:</span>{" "}
                    <span className="font-medium">{loadBioaiResult.matched}</span>
                  </div>
                </div>
                {loadBioaiResult.details.length > 0 && (
                  <div className="pt-1 border-t border-zinc-200 text-xs text-zinc-600 space-y-0.5 max-h-40 overflow-y-auto">
                    {loadBioaiResult.details.slice(0, 8).map((detail, index) => (
                      <div key={`${detail.user_id ?? "row"}-${index}`}>
                        {detail.user_id != null ? `User ${detail.user_id}` : "Participant"}:{" "}
                        {detail.action ?? "processed"}
                        {detail.reason ? ` — ${detail.reason}` : ""}
                      </div>
                    ))}
                    {loadBioaiResult.details.length > 8 && (
                      <div className="text-zinc-400">
                        …and {loadBioaiResult.details.length - 8} more
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              {!loadBioaiResult && !loadBioaiError && (
                <button
                  type="button"
                  onClick={() => void handleLoadBioaiReports()}
                  disabled={loadingBioaiReports || selectedCount === 0}
                  className="w-full sm:w-auto px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
                >
                  {loadingBioaiReports
                    ? loadBioaiProgress
                      ? `Loading… ${loadBioaiProgress.current}/${loadBioaiProgress.total}`
                      : "Loading…"
                    : "Load BioAI Reports"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLoadBioaiOpen(false);
                  setLoadBioaiResult(null);
                  setLoadBioaiError(null);
                }}
                disabled={loadingBioaiReports}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
              >
                {loadBioaiResult || loadBioaiError ? "Close" : "Cancel"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {canRemoveReports && (
        <Modal
          open={removeReportsOpen}
          onClose={() => {
            if (!removingReports) {
              setRemoveReportsOpen(false);
              setRemoveReportsResult(null);
              setRemoveReportsError(null);
            }
          }}
          title="Remove Reports"
          maxWidthClassName="max-w-md"
        >
          <div className="space-y-4">
            {!removeReportsResult && !removeReportsError && !removingReports && (
              <>
                <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
                  <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5" />
                  <p className="text-sm text-red-700">
                    This will permanently delete all individual health report rows for the selected
                    participants in this engagement, including blood and BioAI data across all
                    assessments. Participants and their questionnaire data will not be removed.
                  </p>
                </div>
                <p className="text-sm text-zinc-700">
                  Remove reports for{" "}
                  <span className="font-semibold">{selectedCount}</span> selected participant
                  {selectedCount !== 1 ? "s" : ""}?
                </p>
              </>
            )}

            {removingReports && (
              <div className="py-6 flex flex-col items-center gap-3 text-zinc-500">
                <Loader2 className="w-6 h-6 animate-spin" />
                <div className="text-center space-y-1">
                  <p className="text-sm">
                    Removing reports
                    {removeReportsProgress
                      ? `… ${removeReportsProgress.current}/${removeReportsProgress.total}`
                      : ` for ${selectedCount} participant${selectedCount !== 1 ? "s" : ""}…`}
                  </p>
                </div>
                {removeReportsProgress && removeReportsProgress.total > 0 && (
                  <div className="w-full max-w-xs space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                      <div
                        className="h-full rounded-full bg-red-600 transition-[width] duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (removeReportsProgress.current / removeReportsProgress.total) * 100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="text-center text-xs text-zinc-400">
                      {Math.round(
                        (removeReportsProgress.current / removeReportsProgress.total) * 100
                      )}
                      % complete
                    </p>
                  </div>
                )}
              </div>
            )}

            {removeReportsError && <p className="text-sm text-red-600">{removeReportsError}</p>}

            {removeReportsResult && (
              <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-3 text-sm space-y-2">
                {paymentSkipSummaryLine(removeReportsPaymentSkipped) && (
                  <p className="text-xs text-amber-800">
                    {paymentSkipSummaryLine(removeReportsPaymentSkipped)}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div>
                    <span className="text-zinc-500">Reports removed:</span>{" "}
                    <span className="font-medium text-emerald-700">{removeReportsResult.removed}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Participants processed:</span>{" "}
                    <span className="font-medium">{removeReportsResult.users_processed}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-zinc-500">With no reports:</span>{" "}
                    <span className="font-medium">{removeReportsResult.users_with_no_reports}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              {!removeReportsResult && !removeReportsError && (
                <button
                  type="button"
                  onClick={() => void handleRemoveReports()}
                  disabled={removingReports || selectedCount === 0}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                >
                  {removingReports && <Loader2 className="w-4 h-4 animate-spin" />}
                  {removingReports
                    ? removeReportsProgress
                      ? `Removing… ${removeReportsProgress.current}/${removeReportsProgress.total}`
                      : "Removing…"
                    : "Remove Reports"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRemoveReportsOpen(false);
                  setRemoveReportsResult(null);
                  setRemoveReportsError(null);
                }}
                disabled={removingReports}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
              >
                {removeReportsResult || removeReportsError ? "Close" : "Cancel"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {canPushAnswers && (
        <Modal
          open={pushAnswersOpen}
          onClose={() => {
            if (!pushingAnswers) {
              setPushAnswersOpen(false);
              setPushResult(null);
              setPushError(null);
              setPushProgress(null);
            }
          }}
          title={`Push ${pushSelectedPackage?.display_name ?? "Answers"} to Metsights`}
          maxWidthClassName="max-w-md"
        >
          <div className="space-y-4">
            {pushPackagesLoading && (
              <div className="py-6 flex flex-col items-center gap-2 text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-xs">Loading assessment packages…</span>
              </div>
            )}

            {!pushPackagesLoading && !pushResult && !pushError && !pushingAnswers && (
              <>
                {pushPackages.length === 0 ? (
                  <p className="text-sm text-red-600">
                    No pushable assessment packages found for this engagement.
                  </p>
                ) : (
                  <>
                    <p className="text-sm text-zinc-700">
                      Push answers for{" "}
                      <span className="font-semibold">{selectedCount}</span> selected participant
                      {selectedCount !== 1 ? "s" : ""}
                      {source.kind === "engagement-id" && source.name ? (
                        <>
                          {" "}
                          of <span className="font-semibold">{source.name}</span>
                        </>
                      ) : null}{" "}
                      to Metsights.
                    </p>

                    {pushPackages.length > 1 && (
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="push-package" className="text-xs font-medium text-zinc-700">
                          Assessment package
                        </label>
                        <select
                          id="push-package"
                          value={pushSelectedPackage?.package_id ?? ""}
                          onChange={(e) => handlePushPackageChange(Number(e.target.value))}
                          className={filterSelectClass}
                        >
                          {pushPackages.map((pkg) => (
                            <option key={pkg.package_id} value={pkg.package_id}>
                              {pkg.display_name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <p className="text-xs font-medium text-zinc-700 mb-2">Categories to push</p>
                      <div className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
                        {pushCategoriesForTypeCode(pushSelectedPackage?.assessment_type_code).map(
                          (cat) => {
                            const checked = pushSelectedCategories.includes(cat.key);
                            return (
                              <label
                                key={cat.key}
                                className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePushCategory(cat.key)}
                                  className="rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                                />
                                {cat.label}
                              </label>
                            );
                          }
                        )}
                      </div>
                      {pushSelectedCategories.length === 0 && (
                        <p className="mt-1.5 text-xs text-red-600">Select at least one category.</p>
                      )}
                    </div>

                    <ul className="text-xs text-zinc-500 space-y-1 list-disc pl-4">
                      <li>Participants who haven&apos;t filled any questions will be skipped.</li>
                      <li>Partially filled questionnaires will push whatever answers exist.</li>
                      <li>Answers from all assessment packages will be merged per participant.</li>
                      <li>Each participant is processed one at a time to avoid timeouts.</li>
                    </ul>

                    {pushSelectedCategories.length > 0 && selectedCount > 0 && (
                      <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs text-zinc-700">
                        <div className="flex items-start gap-2">
                          <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-zinc-500" />
                          <div>
                            <p>
                              Estimated time:{" "}
                              <span className="font-semibold text-zinc-900">
                                {formatPushEstimatedTime(pushEstimatedSeconds)}
                              </span>
                            </p>
                            <p className="mt-0.5 text-zinc-500">
                              {selectedCount} selected participant
                              {selectedCount === 1 ? "" : "s"} × {pushSelectedCategories.length}{" "}
                              categor
                              {pushSelectedCategories.length === 1 ? "y" : "ies"}, one at a time.
                              Skipped participants finish faster.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {pushingAnswers && (
              <div className="py-6 flex flex-col items-center gap-2 text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-xs">
                  Pushing {pushSelectedPackage?.display_name ?? "answers"} to Metsights
                  {pushProgress ? `… ${pushProgress.current}/${pushProgress.total}` : "…"}
                </span>
              </div>
            )}

            {pushError && <p className="text-sm text-red-600">{pushError}</p>}

            {pushResult && (
              <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-3 text-xs space-y-1">
                {paymentSkipSummaryLine(pushPaymentSkipped) && (
                  <div className="text-amber-800">{paymentSkipSummaryLine(pushPaymentSkipped)}</div>
                )}
                <div className="text-emerald-700">Pushed: {pushResult.pushed}</div>
                <div className="text-zinc-500">
                  Skipped (no answers / no Metsights record): {pushResult.skipped}
                </div>
                {pushResult.errors > 0 && (
                  <div className="text-red-600">Errors: {pushResult.errors}</div>
                )}
                {pushResult.skipReasons && Object.keys(pushResult.skipReasons).length > 0 && (
                  <div className="text-zinc-500">Skip reasons: {formatSkipReasons(pushResult.skipReasons)}</div>
                )}
                {pushResult.messages && pushResult.messages.length > 0 && (
                  <ul className="list-disc pl-5 text-red-600">
                    {pushResult.messages.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              {!pushResult && !pushError && pushPackages.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handlePushAnswers()}
                  disabled={
                    pushingAnswers ||
                    pushPackagesLoading ||
                    pushSelectedCategories.length === 0 ||
                    selectedCount === 0
                  }
                  className="w-full sm:w-auto px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
                >
                  {pushingAnswers ? "Pushing…" : "Push Answers"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPushAnswersOpen(false);
                  setPushResult(null);
                  setPushError(null);
                  setPushProgress(null);
                }}
                disabled={pushingAnswers}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
              >
                {pushResult || pushError ? "Close" : "Cancel"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {canDeleteRows && deleteTarget && (
        <Modal
          open={!!deleteTarget}
          onClose={() => {
            if (deleteLoading) return;
            setDeleteTarget(null);
            setDeleteNeedsForce(false);
            setDeleteError(null);
          }}
          title="Delete Participant Engagement Data"
          maxWidthClassName="max-w-md"
        >
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
              <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5" />
              <p className="text-sm text-red-700">
                This will permanently remove this participant from the selected engagement and delete
                linked assessments, questionnaire responses, and generated reports for this engagement
                only.
              </p>
            </div>
            <p className="text-sm text-zinc-700">
              Are you sure you want to continue for{" "}
              <span className="font-semibold">{fullName(deleteTarget)}</span>?
            </p>
            {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteNeedsForce(false);
                  setDeleteError(null);
                }}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
                disabled={deleteLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                disabled={deleteLoading}
              >
                {deleteLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {deleteNeedsForce ? "Remove anyway" : "Yes, Delete"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {departmentConfirm && (
        <Modal
          open={!!departmentConfirm}
          onClose={() => (departmentUpdateLoading ? undefined : setDepartmentConfirm(null))}
          title="Update Department"
          maxWidthClassName="max-w-md"
        >
          <div className="space-y-4">
            <p className="text-sm text-zinc-700">
              Assign <span className="font-semibold">{fullName(departmentConfirm.participant)}</span> to{" "}
              <span className="font-semibold">{departmentConfirm.label}</span>?
            </p>
            {departmentUpdateError && (
              <p className="text-sm text-red-600">{departmentUpdateError}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDepartmentConfirm(null)}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
                disabled={departmentUpdateLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDepartmentUpdate()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
                disabled={departmentUpdateLoading}
              >
                {departmentUpdateLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirm
              </button>
            </div>
          </div>
        </Modal>
      )}

      {canDeleteRows && deleteSelectedOpen && (
        <Modal
          open={deleteSelectedOpen}
          onClose={() => (deleteLoading ? undefined : setDeleteSelectedOpen(false))}
          title="Delete Selected Participants"
          maxWidthClassName="max-w-md"
        >
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
              <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5" />
              <p className="text-sm text-red-700">
                This will permanently remove the selected participants from this engagement and delete
                their linked assessments, questionnaire responses, and generated reports for this
                engagement only. This cannot be undone.
              </p>
            </div>
            <p className="text-sm text-zinc-700">
              Are you sure you want to delete{" "}
              <span className="font-semibold">{selectedCount}</span> selected participant
              {selectedCount !== 1 ? "s" : ""}?
            </p>
            <ul className="text-sm text-zinc-600 list-disc list-inside max-h-32 overflow-y-auto">
              {selectedParticipants.slice(0, 10).map((p) => (
                <li key={p.user_id}>{fullName(p)}</li>
              ))}
              {selectedCount > 10 && (
                <li className="list-none text-zinc-500">
                  …and {selectedCount - 10} more
                </li>
              )}
            </ul>
            {deleteProgress && (
              <p className="text-xs text-zinc-500">
                Deleting… {deleteProgress.done}/{deleteProgress.total}
              </p>
            )}
            {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteSelectedOpen(false)}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
                disabled={deleteLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSelected}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                disabled={deleteLoading}
              >
                {deleteLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                Yes, Delete Selected
              </button>
            </div>
          </div>
        </Modal>
      )}

      {exportFormatOpen && (
        <ExportSelectedParticipantsDialog
          open={exportFormatOpen}
          selectedCount={selectedCount}
          format={exportFormat}
          withAddress={exportWithAddress}
          reason={exportReason}
          submitting={exportSubmitting}
          error={exportError}
          onFormatChange={setExportFormat}
          onWithAddressChange={setExportWithAddress}
          onReasonChange={setExportReason}
          onCancel={() => {
            if (exportSubmitting) return;
            setExportFormatOpen(false);
          }}
          onConfirm={() => {
            void handleConfirmExport();
          }}
        />
      )}

      {engagementIdForDepartment != null && collectionsDrawerParticipant != null && (
        <ParticipantBloodCollectionsDrawer
          open
          onClose={() => setCollectionsDrawerParticipant(null)}
          participantName={fullName(collectionsDrawerParticipant)}
          engagementId={engagementIdForDepartment}
          userId={collectionsDrawerParticipant.user_id}
          bookings={collectionsDrawerParticipant.blood_bookings ?? []}
          onChanged={async () => {
            await fetchParticipants();
          }}
          readOnly={isParticipantUnpaid(engagementPaymentType, collectionsDrawerParticipant)}
        />
      )}

      {source.kind === "engagement-id" && (
        <ParticipantClinicalDrawer
          open={clinicalDrawerParticipant != null}
          onClose={() => setClinicalDrawerParticipant(null)}
          engagementId={source.engagementId}
          participant={clinicalDrawerParticipant}
          questionnaireColumns={questionnaireColumns}
          canClearClinicalData={canClearClinicalData}
          engagementPaymentType={engagementPaymentType}
          onParticipantUpdated={() => {
            void fetchParticipants();
          }}
        />
      )}

      <UserDetailsModal
        open={detailsUserId != null}
        userId={detailsUserId}
        onClose={() => setDetailsUserId(null)}
        onSaved={() => {
          void fetchParticipants();
        }}
      />
    </>
  );
}

import type {
  CabinBreak,
  CabinSlotConfig,
  DateSlotConfig,
  SlotDetail,
  SlotDetailSection,
} from "../../lib/api";

export type CabinSectionKey = "blood_collection" | "consultation";

const SLOT_DETAIL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isSlotDetailDateKey(key: string): boolean {
  return SLOT_DETAIL_DATE_RE.test(key);
}

export function isSectionEnabled(slotDetail: SlotDetail, section: CabinSectionKey): boolean {
  const sectionData = slotDetail[section];
  if (!sectionData) return true;
  return sectionData.is_enable !== false;
}

export function setSectionEnabled(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  enabled: boolean
): SlotDetail {
  const sectionData: SlotDetailSection = { ...(slotDetail[section] ?? {}) };
  sectionData.is_enable = enabled;
  return { ...slotDetail, [section]: sectionData };
}

function asDateSlotConfig(value: unknown): DateSlotConfig | null {
  if (!isDateSlotConfig(value)) return null;
  return value;
}

export function emptySlotDetail(): SlotDetail {
  return {};
}

function isCabinArray(value: unknown): value is CabinSlotConfig[] {
  return Array.isArray(value);
}

function isDateSlotConfig(value: unknown): value is DateSlotConfig {
  return (
    typeof value === "object" &&
    value !== null &&
    ("cabins" in value || "is_enable" in value)
  );
}

/** Coerce legacy date→cabin[] or new date→{is_enable,cabins} into DateSlotConfig. */
export function normalizeDateEntry(raw: unknown): DateSlotConfig {
  if (isCabinArray(raw)) {
    return { is_enable: true, cabins: raw.map((c) => ({ ...c })) };
  }
  if (isDateSlotConfig(raw)) {
    const cabins = isCabinArray(raw.cabins) ? raw.cabins.map((c) => ({ ...c })) : [];
    return {
      is_enable: raw.is_enable !== false,
      cabins,
    };
  }
  return { is_enable: true, cabins: [] };
}

function normalizeSection(section: SlotDetailSection | null | undefined): SlotDetailSection | undefined {
  if (!section) return undefined;
  const next: SlotDetailSection = {};
  if (section.is_enable === false) {
    next.is_enable = false;
  } else if (section.is_enable === true) {
    next.is_enable = true;
  }
  for (const [date, raw] of Object.entries(section)) {
    if (!isSlotDetailDateKey(date)) continue;
    next[date] = normalizeDateEntry(raw);
  }
  return next;
}

export function normalizeSlotDetail(raw: SlotDetail | null | undefined): SlotDetail {
  if (!raw) return emptySlotDetail();
  // Accept legacy payloads where section values may still be cabin arrays.
  const blood = normalizeSection(raw.blood_collection as SlotDetailSection | null | undefined);
  const consult = normalizeSection(raw.consultation as SlotDetailSection | null | undefined);
  return {
    blood_collection: blood,
    consultation: consult,
  };
}

export function collectDates(slotDetail: SlotDetail): string[] {
  const dates = new Set<string>();
  for (const section of [slotDetail.blood_collection, slotDetail.consultation]) {
    if (!section) continue;
    for (const d of Object.keys(section)) {
      if (isSlotDetailDateKey(d)) dates.add(d);
    }
  }
  return Array.from(dates).sort();
}

export function collectDatesForSection(
  slotDetail: SlotDetail,
  section: CabinSectionKey
): string[] {
  const sectionData = slotDetail[section];
  if (!sectionData) return [];
  return Object.keys(sectionData).filter(isSlotDetailDateKey).sort();
}

function allCabinKeys(slotDetail: SlotDetail): Set<string> {
  const keys = new Set<string>();
  for (const section of [slotDetail.blood_collection, slotDetail.consultation]) {
    if (!section) continue;
    for (const [dateKey, entry] of Object.entries(section)) {
      if (!isSlotDetailDateKey(dateKey)) continue;
      const dateEntry = asDateSlotConfig(entry);
      if (!dateEntry) continue;
      for (const cabin of dateEntry.cabins) keys.add(cabin.cabin_key);
    }
  }
  return keys;
}

const SLUG_KEY_RE = /^[a-z0-9_]+$/;

/** "Room 1" → "room_1" (matches backend common.slug.slugify_cabin_key). */
export function cabinKeyFromName(name: string): string {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return "";
  return normalized
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Normalize manual cabin key input to API SlugKey format. */
export function normalizeCabinKeyInput(value: string): string {
  return cabinKeyFromName(value.replace(/-/g, "_"));
}
export function isValidCabinKey(key: string): boolean {
  const normalized = normalizeCabinKeyInput(key);
  return normalized.length > 0 && normalized.length <= 100 && SLUG_KEY_RE.test(normalized);
}

export function cabinKeyConflict(
  slotDetail: SlotDetail,
  cabinKey: string,
  excludeKey?: string
): boolean {
  const existing = allCabinKeys(slotDetail);
  if (excludeKey) existing.delete(excludeKey);
  return existing.has(cabinKey);
}

export function uniqueCabinKey(
  slotDetail: SlotDetail,
  slug: string,
  excludeKey?: string
): string {
  if (!slug) return "";
  const existing = allCabinKeys(slotDetail);
  if (excludeKey) existing.delete(excludeKey);
  if (!existing.has(slug)) return slug;
  let n = 2;
  while (existing.has(`${slug}_${n}`)) n += 1;
  return `${slug}_${n}`;
}

export function createEmptyCabin(section: CabinSectionKey): CabinSlotConfig {
  return {
    cabin_name: "",
    cabin_key: "",
    start_time: "09:00",
    end_time: "17:00",
    ...(section === "consultation" ? { expert_type: "" } : {}),
    slot_duration: 30,
    capacity_per_slot: section === "blood_collection" ? 2 : 1,
    slot_capacity_overrides: {},
    breaks: [],
    is_active: true,
  };
}

export function getDateEntry(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  date: string
): DateSlotConfig | undefined {
  const raw = slotDetail[section]?.[date];
  return asDateSlotConfig(raw) ?? undefined;
}

export function getCabinsForDate(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  date: string
): CabinSlotConfig[] {
  return getDateEntry(slotDetail, section, date)?.cabins ?? [];
}

/**
 * True when every present section for the date is enabled.
 * Missing date entries count as enabled (UI default until cabins / toggle persist).
 */
export function isDateEnabled(slotDetail: SlotDetail, date: string): boolean {
  const sections: CabinSectionKey[] = ["blood_collection", "consultation"];
  for (const section of sections) {
    const entry = asDateSlotConfig(slotDetail[section]?.[date]);
    if (!entry) continue;
    if (entry.is_enable === false) return false;
  }
  return true;
}

export function isSectionDateEnabled(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  date: string
): boolean {
  const entry = asDateSlotConfig(slotDetail[section]?.[date]);
  if (!entry) return true;
  return entry.is_enable !== false;
}

/**
 * Set is_enable on the given sections for a date, preserving cabins.
 * Creates empty wrappers when the date entry does not yet exist.
 */
export function setDateEnabled(
  slotDetail: SlotDetail,
  date: string,
  enabled: boolean,
  sections: CabinSectionKey[]
): SlotDetail {
  let next: SlotDetail = { ...slotDetail };
  for (const section of sections) {
    const sectionData: SlotDetailSection = { ...(next[section] ?? {}) };
    const existing = asDateSlotConfig(sectionData[date]);
    sectionData[date] = {
      is_enable: enabled,
      cabins: existing ? [...existing.cabins] : [],
    };
    next = { ...next, [section]: sectionData };
  }
  return next;
}

export function upsertCabin(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  date: string,
  cabin: CabinSlotConfig,
  originalKey?: string
): SlotDetail {
  const sectionData: SlotDetailSection = { ...(slotDetail[section] ?? {}) };
  const existing = asDateSlotConfig(sectionData[date]) ?? { is_enable: true, cabins: [] };
  const list = [...existing.cabins];
  const matchKey = originalKey || cabin.cabin_key;
  const idx = matchKey ? list.findIndex((c) => c.cabin_key === matchKey) : -1;
  if (idx >= 0) list[idx] = cabin;
  else list.push(cabin);
  sectionData[date] = { is_enable: existing.is_enable !== false, cabins: list };
  return { ...slotDetail, [section]: sectionData };
}

export function removeCabin(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  date: string,
  cabinKey: string
): SlotDetail {
  const sectionData: SlotDetailSection = { ...(slotDetail[section] ?? {}) };
  const existing = asDateSlotConfig(sectionData[date]);
  if (!existing) return slotDetail;
  const list = existing.cabins.filter((c) => c.cabin_key !== cabinKey);
  if (list.length === 0) {
    delete sectionData[date];
  } else {
    sectionData[date] = { is_enable: existing.is_enable !== false, cabins: list };
  }
  const next: SlotDetail = { ...slotDetail, [section]: sectionData };
  const dateKeyCount = Object.keys(sectionData).filter(isSlotDetailDateKey).length;
  if (dateKeyCount === 0 && sectionData.is_enable === undefined) {
    delete next[section];
  }
  return pruneEmptyDates(next);
}

export function addDate(slotDetail: SlotDetail, date: string): SlotDetail {
  // Dates are tracked independently in the UI; slot_detail only stores dates with cabins
  // (or after an enable/disable toggle creates a wrapper).
  void slotDetail;
  void date;
  return slotDetail;
}

export function removeDate(slotDetail: SlotDetail, date: string): SlotDetail {
  const next: SlotDetail = {
    blood_collection: slotDetail.blood_collection
      ? { ...slotDetail.blood_collection }
      : undefined,
    consultation: slotDetail.consultation ? { ...slotDetail.consultation } : undefined,
  };
  if (next.blood_collection) {
    delete next.blood_collection[date];
    const bloodDates = Object.keys(next.blood_collection).filter(isSlotDetailDateKey);
    if (bloodDates.length === 0 && next.blood_collection.is_enable === undefined) {
      delete next.blood_collection;
    }
  }
  if (next.consultation) {
    delete next.consultation[date];
    const consultDates = Object.keys(next.consultation).filter(isSlotDetailDateKey);
    if (consultDates.length === 0 && next.consultation.is_enable === undefined) {
      delete next.consultation;
    }
  }
  return next;
}

export function removeDateFromSection(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  date: string
): SlotDetail {
  const sectionData = slotDetail[section];
  if (!sectionData || !sectionData[date]) return slotDetail;
  const nextSection = { ...sectionData };
  delete nextSection[date];
  const next: SlotDetail = { ...slotDetail };
  const dateKeyCount = Object.keys(nextSection).filter(isSlotDetailDateKey).length;
  if (dateKeyCount === 0 && nextSection.is_enable === undefined) {
    delete next[section];
  } else {
    next[section] = nextSection;
  }
  return next;
}

export function mergeSectionDates(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  extraDates: string[]
): string[] {
  const fromSlots = collectDatesForSection(slotDetail, section);
  return [...new Set([...fromSlots, ...extraDates])].sort();
}

function pruneEmptyDates(slotDetail: SlotDetail): SlotDetail {
  const next: SlotDetail = { ...slotDetail };
  for (const key of ["blood_collection", "consultation"] as const) {
    const section = next[key];
    if (!section) continue;
    const cleaned: SlotDetailSection = {};
    if (section.is_enable === false) {
      cleaned.is_enable = false;
    } else if (section.is_enable === true) {
      cleaned.is_enable = true;
    }
    for (const [d, entry] of Object.entries(section)) {
      if (!isSlotDetailDateKey(d)) continue;
      const dateEntry = asDateSlotConfig(entry);
      if (!dateEntry) continue;
      // Keep date wrappers that still have cabins, or that are explicitly disabled
      // (so disable state survives submit even with empty cabin lists after edits).
      if (dateEntry.cabins.length > 0 || dateEntry.is_enable === false) {
        cleaned[d] = dateEntry;
      }
    }
    const hasDates = Object.keys(cleaned).some(isSlotDetailDateKey);
    if (!hasDates && cleaned.is_enable === undefined) {
      delete next[key];
    } else {
      next[key] = cleaned;
    }
  }
  return next;
}

export function slotDetailForSubmit(slotDetail: SlotDetail): SlotDetail | null {
  const pruned = pruneEmptyDates(slotDetail);
  if (!pruned.blood_collection && !pruned.consultation) return null;
  for (const key of ["blood_collection", "consultation"] as const) {
    const section = pruned[key];
    if (!section) continue;
    section.is_enable = section.is_enable !== false;
  }
  return pruned;
}

export function normalizeTime(value: string): string {
  if (!value) return value;
  const parts = value.split(":");
  if (parts.length < 2) return value;
  return `${parts[0].padStart(2, "0")}:${parts[1].padStart(2, "0")}`;
}

function minutesFromHhmm(value: string): number | null {
  const normalized = normalizeTime(value);
  const [hour, minute] = normalized.split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

function hhmmFromMinutes(total: number): string {
  const hour = Math.floor(total / 60) % 24;
  const minute = total % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function effectiveSlotCapacity(cabin: CabinSlotConfig, slot: string): number {
  const key = normalizeTime(slot);
  const override = cabin.slot_capacity_overrides?.[key];
  return override != null ? override : cabin.capacity_per_slot;
}

export function withSlotCapacity(
  cabin: CabinSlotConfig,
  slot: string,
  capacity: number
): CabinSlotConfig {
  const key = normalizeTime(slot);
  const overrides = { ...(cabin.slot_capacity_overrides ?? {}) };
  if (capacity === cabin.capacity_per_slot) delete overrides[key];
  else overrides[key] = capacity;
  return { ...cabin, slot_capacity_overrides: overrides };
}

export type CabinSlotRow = {
  slot: string;
  slot_end: string;
  capacity: number;
  spot_left: number;
};

/** Same grid as the backend: step by slot_duration and skip starts that fall inside a break. */
export function generateCabinSlotRows(
  cabin: CabinSlotConfig,
  bookedBySlot: Record<string, number> = {}
): CabinSlotRow[] {
  const start = minutesFromHhmm(cabin.start_time);
  const end = minutesFromHhmm(cabin.end_time);
  const duration = cabin.slot_duration;
  if (start == null || end == null || duration <= 0 || end <= start) return [];

  const breaks = cabin.breaks
    .map((br) => ({
      start: minutesFromHhmm(br.start_time),
      end: minutesFromHhmm(br.end_time),
    }))
    .filter(
      (br): br is { start: number; end: number } =>
        br.start != null && br.end != null && br.end > br.start
    );

  const rows: CabinSlotRow[] = [];
  for (let current = start; current + duration <= end; current += duration) {
    const inBreak = breaks.some((br) => br.start <= current && current < br.end);
    if (inBreak) continue;
    const slot = hhmmFromMinutes(current);
    const capacity = effectiveSlotCapacity(cabin, slot);
    const booked = bookedBySlot[slot] ?? 0;
    rows.push({
      slot,
      slot_end: hhmmFromMinutes(current + duration),
      capacity,
      spot_left: Math.max(0, capacity - booked),
    });
  }
  return rows;
}

export function validateCabin(cabin: CabinSlotConfig, section?: CabinSectionKey): string | null {
  const start = normalizeTime(cabin.start_time);
  const end = normalizeTime(cabin.end_time);
  if (!cabin.cabin_name.trim()) return "Cabin name is required";
  const cabinKey = normalizeCabinKeyInput(cabin.cabin_key);
  if (!cabinKey) return "Cabin key is required";
  if (!isValidCabinKey(cabin.cabin_key)) {
    return "Cabin key must be lowercase letters, numbers, and underscores only (max 100 characters)";
  }
  if (section === "consultation" && !cabin.expert_type?.trim()) return "Expert type is required";
  if (!start || !end) return "Start and end time are required";
  if (end <= start) return "End time must be after start time";
  if (!(cabin.slot_duration > 0)) return "Slot duration must be at least 1 minute";
  if (!(cabin.capacity_per_slot > 0)) return "Capacity must be at least 1";
  for (const br of cabin.breaks) {
    const brStart = normalizeTime(br.start_time);
    const brEnd = normalizeTime(br.end_time);
    if (!brStart || !brEnd) return "Break start and end time are required";
    if (brEnd <= brStart) return "Break end time must be after start time";
    if (brStart < start || brEnd > end) {
      return "Break must be within cabin hours";
    }
  }
  return null;
}

export function validateBreak(br: CabinBreak, cabin: CabinSlotConfig): string | null {
  const start = normalizeTime(cabin.start_time);
  const end = normalizeTime(cabin.end_time);
  const brStart = normalizeTime(br.start_time);
  const brEnd = normalizeTime(br.end_time);
  if (!brStart || !brEnd) return "Break start and end time are required";
  if (brEnd <= brStart) return "Break end time must be after start time";
  if (brStart < start || brEnd > end) {
    return "Break must be within cabin hours";
  }
  return null;
}

export function normalizeCabinTimes(cabin: CabinSlotConfig): CabinSlotConfig {
  return {
    ...cabin,
    start_time: normalizeTime(cabin.start_time),
    end_time: normalizeTime(cabin.end_time),
    breaks: cabin.breaks.map((br) => ({
      start_time: normalizeTime(br.start_time),
      end_time: normalizeTime(br.end_time),
    })),
  };
}

export type ImportableCabin = {
  section: CabinSectionKey;
  date: string;
  cabin: CabinSlotConfig;
};

export function importableCabinsFromSlotDetail(
  slotDetail: SlotDetail,
  sections?: CabinSectionKey[]
): ImportableCabin[] {
  const allowed =
    sections ?? (["blood_collection", "consultation"] as const);
  const items: ImportableCabin[] = [];
  const normalized = normalizeSlotDetail(slotDetail);
  for (const section of allowed) {
    const sectionData = normalized[section];
    if (!sectionData) continue;
    for (const [date, entry] of Object.entries(sectionData)) {
      if (!isSlotDetailDateKey(date)) continue;
      const dateEntry = asDateSlotConfig(entry);
      if (!dateEntry) continue;
      for (const cabin of dateEntry.cabins) {
        items.push({ section, date, cabin: normalizeCabinTimes({ ...cabin }) });
      }
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.section.localeCompare(b.section));
}

export function cloneCabinForImport(
  cabin: CabinSlotConfig,
  slotDetail: SlotDetail,
  section: CabinSectionKey
): CabinSlotConfig {
  const baseKey = cabin.cabin_key || cabinKeyFromName(cabin.cabin_name);
  const cabin_key = uniqueCabinKey(slotDetail, baseKey);
  return normalizeCabinTimes({
    ...cabin,
    cabin_key,
    ...(section === "consultation" ? { expert_type: cabin.expert_type ?? "" } : {}),
  });
}

export function importCabinIntoSlotDetail(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  date: string,
  cabin: CabinSlotConfig
): SlotDetail {
  const cloned = cloneCabinForImport(cabin, slotDetail, section);
  return upsertCabin(slotDetail, section, date, cloned);
}

export type ImportAllCabinsResult = {
  nextSlotDetail: SlotDetail;
  addedCount: number;
  skippedOutOfRange: number;
  skippedAlreadyAdded: number;
  datesToAdd: string[];
};

function importCabinsIntoSlotDetail(
  slotDetail: SlotDetail,
  cabins: ImportableCabin[],
  startDate: string,
  endDate: string
): ImportAllCabinsResult {
  let nextSlotDetail = slotDetail;
  let addedCount = 0;
  let skippedOutOfRange = 0;
  let skippedAlreadyAdded = 0;
  const datesToAdd: string[] = [];

  for (const item of cabins) {
    if (!isDateWithinRange(item.date, startDate, endDate)) {
      skippedOutOfRange += 1;
      continue;
    }
    if (cabinAlreadyImported(nextSlotDetail, item.section, item.date, item.cabin.cabin_key)) {
      skippedAlreadyAdded += 1;
      continue;
    }
    nextSlotDetail = importCabinIntoSlotDetail(
      nextSlotDetail,
      item.section,
      item.date,
      item.cabin
    );
    addedCount += 1;
    if (!datesToAdd.includes(item.date)) {
      datesToAdd.push(item.date);
    }
  }

  return {
    nextSlotDetail,
    addedCount,
    skippedOutOfRange,
    skippedAlreadyAdded,
    datesToAdd,
  };
}

export function importAllCabinsIntoSlotDetail(
  slotDetail: SlotDetail,
  cabins: ImportableCabin[],
  startDate: string,
  endDate: string
): ImportAllCabinsResult {
  return importCabinsIntoSlotDetail(slotDetail, cabins, startDate, endDate);
}

export function importSelectedCabinsIntoSlotDetail(
  slotDetail: SlotDetail,
  cabins: ImportableCabin[],
  selectedKeys: Set<string>,
  startDate: string,
  endDate: string
): ImportAllCabinsResult {
  const filtered = cabins.filter(
    (item) => selectedKeys.has(`${item.section}|${item.date}|${item.cabin.cabin_key}`)
  );
  return importCabinsIntoSlotDetail(slotDetail, filtered, startDate, endDate);
}

export function importableCabinKey(item: ImportableCabin): string {
  return `${item.section}|${item.date}|${item.cabin.cabin_key}`;
}

export function cabinAlreadyImported(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  date: string,
  sourceCabinKey: string
): boolean {
  return getCabinsForDate(slotDetail, section, date).some((c) => c.cabin_key === sourceCabinKey);
}

export function isDateWithinRange(date: string, startDate: string, endDate: string): boolean {
  const d = date.slice(0, 10);
  const start = startDate.slice(0, 10);
  const end = endDate.slice(0, 10);
  if (!start || !end) return true;
  return d >= start && d <= end;
}

/**
 * Copy one day's cabins to other days that have none yet (days that already have cabins are left
 * alone). Each copy gets its own unique cabin key.
 */
export function copyCabinsToDates(
  slotDetail: SlotDetail,
  section: CabinSectionKey,
  fromDate: string,
  toDates: string[]
): { next: SlotDetail; copiedDays: number } {
  const source = getCabinsForDate(slotDetail, section, fromDate);
  if (source.length === 0) return { next: slotDetail, copiedDays: 0 };
  let next = slotDetail;
  let copiedDays = 0;
  for (const date of toDates) {
    if (date === fromDate) continue;
    if (getCabinsForDate(next, section, date).length > 0) continue;
    for (const cabin of source) {
      next = upsertCabin(next, section, date, cloneCabinForImport(cabin, next, section));
    }
    copiedDays += 1;
  }
  return { next, copiedDays };
}

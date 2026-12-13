import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { confirmDialog } from "../../shared/ui/feedback";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import {
  Loader2,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  FlaskConical,
  GripVertical,
  Link,
  Package,
  Pencil,
  Plus,
  Search,
  Star,
  Tag,
  Tags,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  diagnosticFilterChipsApi,
  diagnosticPackagesApi,
  diagnosticTestGroupsApi,
  diagnosticTestsApi,
  getApiError,
  type DiagnosticFilterChip,
  type DiagnosticPackageDetail,
  type DiagnosticPreparation,
  type DiagnosticReason,
  type DiagnosticSample,
  type DiagnosticTag,
  type DiagnosticTestGroupStandalone,
  type DiagnosticTestStandalone,
  type PackageFilterChip,
  type ProviderTestDiffResponse,
} from "../../lib/api";
import { SortableItem } from "../../components/SortableItem";
import { Modal } from "../../shared/ui/Modal";
import { usePermissions } from "../../contexts/PermissionContext";
import { DiagnosticPackageProviderCompare } from "./DiagnosticPackageProviderCompare";
import { HealthiansMapModal, type MapModalTest } from "./HealthiansMapModal";
import {
  diagnosticProviderDisplayLabel,
  isHealthiansProvider,
  isOrangeHealthProvider,
  isProviderParameterMapped,
  providerParameterKeyForPackage,
} from "./providerParameterKeys";
import { ensurePackageScopedGroupId } from "./ensurePackageScopedGroup";
import { PackageStatusToggle } from "./PackageStatusToggle";
import { testSyncKind } from "./providerTestDiffStatus";

export type PackageDetailTab = "overview" | "tests" | "compare" | "samples-prep";

interface DiagnosticPackageDetailContentProps {
  packageId: number;
  activeTab: PackageDetailTab;
  onRequestTab: (tab: PackageDetailTab) => void;
  onUpdated?: () => void;
}

export function DiagnosticPackageDetailContent({
  packageId,
  activeTab,
  onRequestTab,
  onUpdated,
}: DiagnosticPackageDetailContentProps) {
  const { canEdit } = usePermissions();
  const mayEditDiagnostics = canEdit("diagnostics");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<DiagnosticPackageDetail | null>(null);
  const [testGroups, setTestGroups] = useState<DiagnosticTestGroupStandalone[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<Record<number, boolean>>({});

  const [tagInput, setTagInput] = useState("");
  const [filterChipCatalog, setFilterChipCatalog] = useState<DiagnosticFilterChip[]>([]);
  const [selectedFilterChipId, setSelectedFilterChipId] = useState<string>("");
  const [reasonInput, setReasonInput] = useState("");
  const [editingReasonId, setEditingReasonId] = useState<number | null>(null);
  const [editingReasonText, setEditingReasonText] = useState("");
  const [assignGroupsModalOpen, setAssignGroupsModalOpen] = useState(false);
  const [assignGroupsLoading, setAssignGroupsLoading] = useState(false);
  const [assignGroupsSubmitting, setAssignGroupsSubmitting] = useState(false);
  const [assignGroupsError, setAssignGroupsError] = useState<string | null>(null);
  const [assignGroupsSearch, setAssignGroupsSearch] = useState("");
  const [allGroups, setAllGroups] = useState<DiagnosticTestGroupStandalone[]>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [assignGroupsNote, setAssignGroupsNote] = useState<string | null>(null);
  const [reorderingGroups, setReorderingGroups] = useState(false);

  const [sampleFormOpen, setSampleFormOpen] = useState(false);
  const [sampleForm, setSampleForm] = useState({ sample_type: "", description: "" });
  const [editingSampleId, setEditingSampleId] = useState<number | null>(null);

  const [prepFormOpen, setPrepFormOpen] = useState(false);
  const [prepTitle, setPrepTitle] = useState("");
  const [prepSteps, setPrepSteps] = useState<string[]>([""]);
  const [editingPrepId, setEditingPrepId] = useState<number | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [forCustomersOpen, setForCustomersOpen] = useState(true);
  const [reasonsOpen, setReasonsOpen] = useState(true);
  const [categorizationOpen, setCategorizationOpen] = useState(true);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [reasonsExpanded, setReasonsExpanded] = useState(false);

  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [mapModalTestId, setMapModalTestId] = useState<number>(0);
  const [mapModalTestName, setMapModalTestName] = useState("");
  const [mapModalCurrentParamId, setMapModalCurrentParamId] = useState<string | null>(null);
  const [providerDiff, setProviderDiff] = useState<ProviderTestDiffResponse | null>(null);
  const [providerDiffLoading, setProviderDiffLoading] = useState(false);
  const [providerDiffError, setProviderDiffError] = useState<string | null>(null);
  const [groupForkNote, setGroupForkNote] = useState(false);
  const [addTestsGroupId, setAddTestsGroupId] = useState<number | null>(null);
  const [addTestsModalOpen, setAddTestsModalOpen] = useState(false);
  const [addTestsLoading, setAddTestsLoading] = useState(false);
  const [addTestsSubmitting, setAddTestsSubmitting] = useState(false);
  const [addTestsError, setAddTestsError] = useState<string | null>(null);
  const [addTestsSearch, setAddTestsSearch] = useState("");
  const [catalogTests, setCatalogTests] = useState<DiagnosticTestStandalone[]>([]);
  const [addTestsSelectedIds, setAddTestsSelectedIds] = useState<number[]>([]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const openMapForTest = useCallback(
    (testId: number, testName: string) => {
      const test = testGroups.flatMap((g) => g.tests ?? []).find((t) => t.test_id === testId);
      setMapModalTestId(testId);
      setMapModalTestName(testName);
      setMapModalCurrentParamId(providerParameterKeyForPackage(test ?? {}, detail?.diagnostic_provider));
      setMapModalOpen(true);
    },
    [detail?.diagnostic_provider, testGroups]
  );

  const reasons = useMemo(
    () =>
      [...(detail?.reasons ?? [])].sort(
        (a, b) => (a.display_order ?? Number.MAX_SAFE_INTEGER) - (b.display_order ?? Number.MAX_SAFE_INTEGER)
      ),
    [detail?.reasons]
  );

  const samples = useMemo(
    () =>
      [...(detail?.samples ?? [])].sort(
        (a, b) => (a.display_order ?? Number.MAX_SAFE_INTEGER) - (b.display_order ?? Number.MAX_SAFE_INTEGER)
      ),
    [detail?.samples]
  );

  const preparations = useMemo(
    () =>
      [...(detail?.preparations ?? [])].sort(
        (a, b) => (a.display_order ?? Number.MAX_SAFE_INTEGER) - (b.display_order ?? Number.MAX_SAFE_INTEGER)
      ),
    [detail?.preparations]
  );

  const packageFilterChips = useMemo(
    () =>
      [...(detail?.filter_chips ?? [])].sort(
        (a, b) => (a.display_order ?? Number.MAX_SAFE_INTEGER) - (b.display_order ?? Number.MAX_SAFE_INTEGER)
      ),
    [detail?.filter_chips]
  );

  const assignableFilterChips = useMemo(() => {
    const assigned = new Set((detail?.filter_chips ?? []).map((c) => c.filter_chip_id));
    return filterChipCatalog.filter((c) => !assigned.has(c.filter_chip_id));
  }, [filterChipCatalog, detail?.filter_chips]);

  const healthAreaPills = useMemo(() => {
    const raw = detail?.health_areas_covered?.trim() ?? "";
    if (!raw) return [];
    return raw
      .split(/[\n,]+/)
      .map((part) => part.trim())
      .filter(Boolean);
  }, [detail?.health_areas_covered]);

  const aboutText = detail?.about_text?.trim() ?? "";
  const aboutNeedsClamp = aboutText.length > 220;
  const visibleReasons = reasonsExpanded ? reasons : reasons.slice(0, 3);
  const complementaryKeys = useMemo(
    () =>
      Object.entries(detail?.complementary_consultation ?? {})
        .filter(([, val]) => val)
        .map(([key]) => key),
    [detail?.complementary_consultation]
  );
  const packageStatusActive = (detail?.status ?? "").toLowerCase() === "active";

  const fetchProviderDiff = useCallback(
    async (
      targetPackageId: number,
      provider: string | null | undefined,
      code: string | null | undefined
    ) => {
      const shouldFetch = isHealthiansProvider(provider) && (code ?? "").trim();
      if (!shouldFetch) {
        setProviderDiff(null);
        setProviderDiffError(null);
        setProviderDiffLoading(false);
        return;
      }
      setProviderDiffLoading(true);
      setProviderDiffError(null);
      try {
        const res = await diagnosticPackagesApi.getProviderTestDiff(targetPackageId);
        setProviderDiff(res.data.data);
      } catch (err) {
        setProviderDiffError(getApiError(err));
        setProviderDiff(null);
      } finally {
        setProviderDiffLoading(false);
      }
    },
    []
  );

  const refreshProviderDiff = useCallback(() => {
    if (!packageId || !detail) return;
    void fetchProviderDiff(packageId, detail.diagnostic_provider, detail.external_package_code);
  }, [detail, fetchProviderDiff, packageId]);

  const fetchData = useCallback(async () => {
    if (!packageId) return;
    setLoading(true);
    setError(null);
    try {
      const [detailRes, testsRes] = await Promise.all([
        diagnosticPackagesApi.get(packageId),
        diagnosticPackagesApi.getTests(packageId),
      ]);
      const nextDetail = detailRes.data.data;
      const nextGroups = testsRes.data.data?.groups ?? [];
      setDetail(nextDetail);
      setTestGroups(nextGroups);
      setExpandedGroups(Object.fromEntries(nextGroups.map((group) => [group.group_id, false])));
      await fetchProviderDiff(
        packageId,
        nextDetail.diagnostic_provider,
        nextDetail.external_package_code
      );
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [fetchProviderDiff, packageId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    void diagnosticFilterChipsApi
      .list("public_package")
      .then((res) => setFilterChipCatalog(res.data.data ?? []))
      .catch(() => setFilterChipCatalog([]));
  }, [packageId]);

  const withBusy = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    setError(null);
    try {
      await fn();
      await fetchData();
      onUpdated?.();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setBusyKey(null);
    }
  };

  const addTag = async () => {
    if (!packageId || !tagInput.trim()) return;
    await withBusy("add-tag", async () => {
      await diagnosticPackagesApi.addTag(packageId, { tag_name: tagInput.trim() });
      setTagInput("");
    });
  };

  const removeTag = async (tag: DiagnosticTag) => {
    if (!packageId) return;
    await withBusy(`delete-tag-${tag.tag_id}`, async () => {
      await diagnosticPackagesApi.deleteTag(packageId, tag.tag_id);
    });
  };

  const addFilterChipToPackage = async () => {
    if (!packageId || !selectedFilterChipId) return;
    const id = Number(selectedFilterChipId);
    if (!Number.isFinite(id)) return;
    await withBusy(`add-filter-chip-${id}`, async () => {
      await diagnosticPackagesApi.addFilterChip(packageId, { filter_chip_id: id });
      setSelectedFilterChipId("");
    });
  };

  const removeFilterChipFromPackage = async (chip: PackageFilterChip) => {
    if (!packageId) return;
    await withBusy(`delete-filter-chip-${chip.filter_chip_id}`, async () => {
      await diagnosticPackagesApi.removeFilterChip(packageId, chip.filter_chip_id);
    });
  };

  const addReason = async () => {
    if (!packageId || !reasonInput.trim()) return;
    await withBusy("add-reason", async () => {
      await diagnosticPackagesApi.addReason(packageId, {
        reason_text: reasonInput.trim(),
        display_order: reasons.length + 1,
      });
      setReasonInput("");
    });
  };

  const saveReasonEdit = async (reasonId: number) => {
    if (!packageId || !editingReasonText.trim()) return;
    await withBusy(`update-reason-${reasonId}`, async () => {
      await diagnosticPackagesApi.updateReason(packageId, reasonId, {
        reason_text: editingReasonText.trim(),
      });
      setEditingReasonId(null);
      setEditingReasonText("");
    });
  };

  const deleteReason = async (reason: DiagnosticReason) => {
    if (!packageId) return;
    await withBusy(`delete-reason-${reason.reason_id}`, async () => {
      await diagnosticPackagesApi.deleteReason(packageId, reason.reason_id);
    });
  };

  const reorderReasons = async (nextRows: DiagnosticReason[]) => {
    if (!packageId) return;
    await withBusy("reorder-reasons", async () => {
      await diagnosticPackagesApi.reorderReasons(packageId, {
        reason_ids: nextRows.map((row) => row.reason_id),
      });
    });
  };

  const onReasonDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = reasons.findIndex((reason) => reason.reason_id === Number(active.id));
    const newIndex = reasons.findIndex((reason) => reason.reason_id === Number(over.id));
    if (oldIndex < 0 || newIndex < 0) return;

    const updated = arrayMove(reasons, oldIndex, newIndex);
    setDetail((prev) => (prev ? { ...prev, reasons: updated } : prev));
    void reorderReasons(updated);
  };

  const removeAssignedGroup = async (groupId: number) => {
    if (!packageId) return;
    if (!(await confirmDialog({ title: "Remove this test group from the package?", tone: "danger" }))) return;
    await withBusy(`remove-group-${groupId}`, async () => {
      await diagnosticPackagesApi.removeTestGroup(packageId, groupId);
    });
  };

  const afterGroupTestsMutated = useCallback(async () => {
    await fetchData();
    refreshProviderDiff();
    onUpdated?.();
  }, [fetchData, onUpdated, refreshProviderDiff]);

  const removeTestFromGroup = async (groupId: number, testId: number, testName: string) => {
    if (!packageId) return;
    if (!(await confirmDialog({ title: `Remove "${testName}" from this group for this package?`, tone: "danger" }))) return;
    await withBusy(`remove-test-${groupId}-${testId}`, async () => {
      const { groupId: scopedGroupId, forked } = await ensurePackageScopedGroupId(packageId, groupId);
      if (forked) setGroupForkNote(true);
      await diagnosticTestGroupsApi.removeTest(scopedGroupId, testId);
      await afterGroupTestsMutated();
    });
  };

  const openAddTestsModal = async (groupId: number) => {
    if (!packageId) return;
    setAddTestsGroupId(groupId);
    setAddTestsModalOpen(true);
    setAddTestsLoading(true);
    setAddTestsError(null);
    setAddTestsSearch("");
    setAddTestsSubmitting(false);
    try {
      const group = testGroups.find((g) => g.group_id === groupId);
      const assignedIds = (group?.tests ?? []).map((t) => t.test_id);
      const allTestsRes = await diagnosticTestsApi.list({ parameter_type: "test" });
      setCatalogTests(allTestsRes.data.data ?? []);
      setAddTestsSelectedIds(assignedIds);
    } catch (err) {
      setAddTestsError(getApiError(err));
    } finally {
      setAddTestsLoading(false);
    }
  };

  const addTestsFiltered = useMemo(() => {
    const q = addTestsSearch.trim().toLowerCase();
    return catalogTests.filter((row) => !q || row.test_name.toLowerCase().includes(q));
  }, [addTestsSearch, catalogTests]);

  const toggleAddTestSelection = (testId: number) => {
    setAddTestsSelectedIds((prev) =>
      prev.includes(testId) ? prev.filter((id) => id !== testId) : [...prev, testId]
    );
  };

  const onAddTestsSelectedDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = addTestsSelectedIds.findIndex((id) => id === Number(active.id));
    const newIndex = addTestsSelectedIds.findIndex((id) => id === Number(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    setAddTestsSelectedIds((prev) => arrayMove(prev, oldIndex, newIndex));
  };

  const addTestsSelected = useMemo(() => {
    const map = new Map(catalogTests.map((test) => [test.test_id, test]));
    return addTestsSelectedIds.map((id) => map.get(id)).filter((t): t is DiagnosticTestStandalone => Boolean(t));
  }, [addTestsSelectedIds, catalogTests]);

  const submitAddTestsToGroup = async () => {
    if (!packageId || addTestsGroupId == null) return;
    if (addTestsSelectedIds.length === 0) {
      setAddTestsError("Select at least one test.");
      return;
    }
    setAddTestsSubmitting(true);
    setAddTestsError(null);
    try {
      const { groupId: scopedGroupId, forked } = await ensurePackageScopedGroupId(packageId, addTestsGroupId);
      if (forked) setGroupForkNote(true);
      const res = await diagnosticTestGroupsApi.assignTests(scopedGroupId, { test_ids: addTestsSelectedIds });
      const latestAssignedRes = await diagnosticTestGroupsApi.getTests(scopedGroupId);
      const latestAssignedIds = (latestAssignedRes.data.data ?? []).map((item) => item.test_id);
      const orderedIds = [
        ...addTestsSelectedIds,
        ...latestAssignedIds.filter((testId) => !addTestsSelectedIds.includes(testId)),
      ];
      await diagnosticTestGroupsApi.reorderTests(scopedGroupId, { test_ids: orderedIds });
      const added = res.data.data.added_test_ids.length;
      if (added === 0 && res.data.data.skipped_test_ids.length > 0) {
        setAddTestsError("All selected tests were already in this group.");
      } else {
        setAddTestsModalOpen(false);
        await afterGroupTestsMutated();
      }
    } catch (err) {
      setAddTestsError(getApiError(err));
    } finally {
      setAddTestsSubmitting(false);
    }
  };

  const openAssignGroupsModal = async () => {
    if (!packageId) return;
    setAssignGroupsModalOpen(true);
    setAssignGroupsLoading(true);
    setAssignGroupsSubmitting(false);
    setAssignGroupsError(null);
    setAssignGroupsSearch("");
    setAssignGroupsNote(null);
    try {
      const [allGroupsRes, assignedRes] = await Promise.all([
        diagnosticTestGroupsApi.list(),
        diagnosticPackagesApi.getTests(packageId),
      ]);
      const all = allGroupsRes.data.data ?? [];
      const assigned = assignedRes.data.data?.groups ?? [];
      setAllGroups(all);
      setSelectedGroupIds(assigned.map((group) => group.group_id));
    } catch (err) {
      setAssignGroupsError(getApiError(err));
    } finally {
      setAssignGroupsLoading(false);
    }
  };

  const toggleGroupSelection = (groupId: number) => {
    setSelectedGroupIds((prev) => (prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]));
  };

  const filteredAllGroups = useMemo(() => {
    const q = assignGroupsSearch.trim().toLowerCase();
    const packageProviderKey = (detail?.diagnostic_provider ?? "").trim().toLowerCase() || null;
    return allGroups.filter((group) => {
      if (group.forked_from_group_id != null) return false;
      const audience = (group.package_for ?? "public").toLowerCase();
      if (audience !== "package" && audience !== "both") return false;
      const groupProviderKey = (group.diagnostic_provider ?? "").trim().toLowerCase() || null;
      if (
        packageProviderKey &&
        groupProviderKey &&
        packageProviderKey !== groupProviderKey
      ) {
        return false;
      }
      return (
        !q ||
        group.group_name.toLowerCase().includes(q) ||
        group.group_key.toLowerCase().includes(q)
      );
    });
  }, [allGroups, assignGroupsSearch, detail?.diagnostic_provider]);

  const selectedAssignGroups = useMemo(() => {
    const map = new Map(allGroups.map((group) => [group.group_id, group]));
    return selectedGroupIds.map((groupId) => map.get(groupId)).filter((group): group is DiagnosticTestGroupStandalone => Boolean(group));
  }, [allGroups, selectedGroupIds]);

  const onSelectedAssignGroupsDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = selectedGroupIds.findIndex((id) => id === Number(active.id));
    const newIndex = selectedGroupIds.findIndex((id) => id === Number(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    setSelectedGroupIds((prev) => arrayMove(prev, oldIndex, newIndex));
  };

  const onAssignedGroupsDragEnd = async (event: DragEndEvent) => {
    if (!packageId || reorderingGroups || testGroups.length < 2) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = testGroups.findIndex((group) => group.group_id === Number(active.id));
    const newIndex = testGroups.findIndex((group) => group.group_id === Number(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    const previous = [...testGroups];
    const next = arrayMove(testGroups, oldIndex, newIndex);
    setTestGroups(next);
    setReorderingGroups(true);
    setError(null);
    try {
      await diagnosticPackagesApi.reorderTestGroups(packageId, { group_ids: next.map((group) => group.group_id) });
      await fetchData();
      onUpdated?.();
    } catch (err) {
      setTestGroups(previous);
      setError(getApiError(err));
    } finally {
      setReorderingGroups(false);
    }
  };

  const assignSelectedGroups = async () => {
    if (!packageId) return;
    if (selectedGroupIds.length === 0) {
      setAssignGroupsError("Select at least one test group.");
      return;
    }
    setAssignGroupsSubmitting(true);
    setAssignGroupsError(null);
    try {
      const res = await diagnosticPackagesApi.assignTestGroups(packageId, { group_ids: selectedGroupIds });
      const latestAssignedRes = await diagnosticPackagesApi.getTests(packageId);
      const latestAssignedIds = (latestAssignedRes.data.data?.groups ?? []).map((group) => group.group_id);
      const orderedIds = [
        ...selectedGroupIds,
        ...latestAssignedIds.filter((groupId) => !selectedGroupIds.includes(groupId)),
      ];
      await diagnosticPackagesApi.reorderTestGroups(packageId, { group_ids: orderedIds });
      const data = res.data.data;
      setAssignGroupsNote(`${data.added_group_ids.length} groups added. ${data.skipped_group_ids.length} already assigned (skipped).`);
      setAssignGroupsModalOpen(false);
      await fetchData();
      onUpdated?.();
    } catch (err) {
      setAssignGroupsError(getApiError(err));
    } finally {
      setAssignGroupsSubmitting(false);
    }
  };

  const addSample = async () => {
    if (!packageId || !sampleForm.sample_type.trim()) return;
    await withBusy("add-sample", async () => {
      await diagnosticPackagesApi.addSample(packageId, {
        sample_type: sampleForm.sample_type.trim(),
        description: sampleForm.description.trim() || undefined,
        display_order: (samples.length ?? 0) + 1,
      });
      setSampleForm({ sample_type: "", description: "" });
      setSampleFormOpen(false);
      setEditingSampleId(null);
    });
  };

  const saveSampleEdit = async (sample: DiagnosticSample) => {
    if (!packageId || !sampleForm.sample_type.trim()) return;
    await withBusy(`update-sample-${sample.sample_id}`, async () => {
      await diagnosticPackagesApi.updateSample(packageId, sample.sample_id, {
        sample_type: sampleForm.sample_type.trim(),
        description: sampleForm.description.trim() || undefined,
      });
      setSampleForm({ sample_type: "", description: "" });
      setSampleFormOpen(false);
      setEditingSampleId(null);
    });
  };

  const deleteSample = async (sample: DiagnosticSample) => {
    if (!packageId) return;
    await withBusy(`delete-sample-${sample.sample_id}`, async () => {
      await diagnosticPackagesApi.deleteSample(packageId, sample.sample_id);
    });
  };

  const addPreparation = async () => {
    if (!packageId || !prepTitle.trim()) return;
    const cleaned = prepSteps.map((step) => step.trim()).filter(Boolean);
    await withBusy("add-prep", async () => {
      await diagnosticPackagesApi.addPreparation(packageId, {
        preparation_title: prepTitle.trim(),
        steps: cleaned,
        display_order: preparations.length + 1,
      });
      setPrepFormOpen(false);
      setEditingPrepId(null);
      setPrepTitle("");
      setPrepSteps([""]);
    });
  };

  const savePreparationEdit = async (prep: DiagnosticPreparation) => {
    if (!packageId || !prepTitle.trim()) return;
    const cleaned = prepSteps.map((step) => step.trim()).filter(Boolean);
    await withBusy(`update-prep-${prep.preparation_id}`, async () => {
      await diagnosticPackagesApi.updatePreparation(packageId, prep.preparation_id, {
        preparation_title: prepTitle.trim(),
        steps: cleaned,
      });
      setPrepFormOpen(false);
      setEditingPrepId(null);
      setPrepTitle("");
      setPrepSteps([""]);
    });
  };

  const deletePreparation = async (prep: DiagnosticPreparation) => {
    if (!packageId) return;
    await withBusy(`delete-prep-${prep.preparation_id}`, async () => {
      await diagnosticPackagesApi.deletePreparation(packageId, prep.preparation_id);
    });
  };

  return (
    <div className="min-w-0">
        <div className="space-y-4">
          {error && <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}
          {loading ? (
            <div className="text-sm text-zinc-500">Loading...</div>
          ) : activeTab === "overview" ? (
            <div className="space-y-4" data-testid="diag-overview">
              <div
                className="bg-white border border-zinc-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3"
                data-testid="diag-overview-header"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {detail?.package_image ? (
                    <img
                      src={detail.package_image}
                      alt=""
                      className="h-12 w-12 rounded-xl object-cover border border-zinc-200 shrink-0"
                    />
                  ) : (
                    <div
                      className="h-12 w-12 rounded-full bg-blue-50 flex items-center justify-center shrink-0"
                      data-testid="diag-overview-header-icon"
                    >
                      <FlaskConical className="w-5 h-5 text-blue-600" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-zinc-900 truncate">
                      {detail?.package_name ?? "Package"}
                    </h2>
                    <p className="text-sm text-zinc-500 mt-0.5">
                      {[
                        diagnosticProviderDisplayLabel(detail?.diagnostic_provider),
                        detail?.no_of_tests != null ? `${detail.no_of_tests} tests` : null,
                        detail?.external_package_code
                          ? `Lab code: ${detail.external_package_code}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {detail?.created_by_user_id != null ? (
                      <p
                        className="text-xs text-violet-700 mt-1"
                        data-testid="diag-package-custom-owner"
                      >
                        Custom package for user #{detail.created_by_user_id}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium ${
                      packageStatusActive
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-zinc-100 text-zinc-600"
                    }`}
                    data-testid="diag-overview-status-badge"
                  >
                    {packageStatusActive ? "Active" : "Inactive"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div
                  className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3 text-sm"
                  data-testid="diag-overview-package"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50"
                      data-testid="diag-overview-package-icon"
                    >
                      <Package className="w-4 h-4 text-blue-600" />
                    </span>
                    <h3 className="text-sm font-semibold text-zinc-900">Package Details</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                    <div>
                      <p className="text-zinc-500 text-xs">Provider</p>
                      <p className="text-zinc-900">{diagnosticProviderDisplayLabel(detail?.diagnostic_provider)}</p>
                    </div>
                    <div>
                      <p className="text-zinc-500 text-xs">Tests</p>
                      <p className="text-zinc-900">{detail?.no_of_tests ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-zinc-500 text-xs">Collection</p>
                      <p className="text-zinc-900">{detail?.collection_type ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-zinc-500 text-xs">Audience</p>
                      <p className="text-zinc-900">{detail?.package_for ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-zinc-500 text-xs">Gender</p>
                      <p className="text-zinc-900">{detail?.gender_suitability ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-zinc-500 text-xs">Lab code</p>
                      <p className="text-zinc-900">{detail?.external_package_code ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-zinc-500 text-xs">Report (hrs)</p>
                      <p className="text-zinc-900">{detail?.report_duration_hours ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-zinc-500 text-xs mb-1">Status</p>
                      <PackageStatusToggle
                        packageId={packageId}
                        status={detail?.status}
                        packageName={detail?.package_name}
                        onStatusChange={(nextStatus) => {
                          setDetail((d) => (d ? { ...d, status: nextStatus } : d));
                          onUpdated?.();
                        }}
                        onError={(message) => setError(message)}
                      />
                    </div>
                  </div>
                </div>

                <div
                  className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3 text-sm"
                  data-testid="diag-overview-price"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50"
                      data-testid="diag-overview-price-icon"
                    >
                      <Tag className="w-4 h-4 text-blue-600" />
                    </span>
                    <h3 className="text-sm font-semibold text-zinc-900">Price Details</h3>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <p className="text-2xl font-semibold text-zinc-900 tracking-tight">
                      {detail?.price != null ? `₹${detail.price}` : "—"}
                    </p>
                    {detail?.original_price != null ? (
                      <p className="text-sm text-zinc-400 line-through">₹{detail.original_price}</p>
                    ) : null}
                    {detail?.is_most_popular ? (
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800">
                        Most popular
                      </span>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-zinc-500 text-xs">Min price</p>
                      <p className="text-zinc-900">{detail?.min_price != null ? `₹${detail.min_price}` : "—"}</p>
                    </div>
                    <div>
                      <p className="text-zinc-500 text-xs">Bookings</p>
                      <p className="text-zinc-900">{detail?.bookings_count ?? "—"}</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-zinc-500 text-xs mb-1.5">Complementary consultations</p>
                    {complementaryKeys.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {complementaryKeys.map((key) => (
                          <span
                            key={key}
                            className="inline-flex px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 text-xs capitalize"
                          >
                            {key}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-zinc-900">None</p>
                    )}
                  </div>
                </div>
              </div>

              <div
                className="bg-white border border-zinc-200 rounded-xl text-sm overflow-hidden"
                data-testid="diag-overview-for-customers"
              >
                <button
                  type="button"
                  onClick={() => setForCustomersOpen((open) => !open)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-zinc-50"
                  aria-expanded={forCustomersOpen}
                  data-testid="diag-overview-for-customers-toggle"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 shrink-0"
                      data-testid="diag-overview-for-customers-icon"
                    >
                      <Users className="w-4 h-4 text-blue-600" />
                    </span>
                    <h3 className="text-sm font-semibold text-zinc-900">For customers</h3>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 transition-transform ${forCustomersOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {forCustomersOpen ? (
                  <div className="px-4 pb-4 border-t border-zinc-100 pt-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div>
                      <p className="text-zinc-500 text-xs mb-1">About</p>
                      {aboutText ? (
                        <>
                          <p className="text-zinc-900 whitespace-pre-wrap">
                            {aboutExpanded || !aboutNeedsClamp
                              ? aboutText
                              : `${aboutText.slice(0, 220).trimEnd()}…`}
                          </p>
                          {aboutNeedsClamp ? (
                            <button
                              type="button"
                              onClick={() => setAboutExpanded((v) => !v)}
                              className="mt-1 text-sm font-medium text-zinc-900 underline underline-offset-2"
                              data-testid="diag-overview-about-toggle"
                            >
                              {aboutExpanded ? "Show less" : "Read more"}
                            </button>
                          ) : null}
                        </>
                      ) : (
                        <p className="text-zinc-900">—</p>
                      )}
                    </div>
                    <div>
                      <p className="text-zinc-500 text-xs mb-1.5">Health areas covered</p>
                      {healthAreaPills.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5" data-testid="diag-overview-health-areas">
                          {healthAreaPills.map((area) => (
                            <span
                              key={area}
                              className="inline-flex px-2.5 py-1 rounded-full bg-zinc-100 text-zinc-700 text-xs"
                            >
                              {area}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-zinc-900 whitespace-pre-wrap">—</p>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>

              <div
                className="bg-white border border-zinc-200 rounded-xl text-sm overflow-hidden"
                data-testid="diag-overview-reasons-section"
              >
                <button
                  type="button"
                  onClick={() => setReasonsOpen((open) => !open)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-zinc-50"
                  aria-expanded={reasonsOpen}
                  data-testid="diag-overview-reasons-toggle"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 shrink-0"
                      data-testid="diag-overview-reasons-icon"
                    >
                      <Star className="w-4 h-4 text-blue-600" />
                    </span>
                    <h3 className="text-sm font-semibold text-zinc-900">Reasons to book</h3>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 transition-transform ${reasonsOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {reasonsOpen ? (
                  <div className="px-4 pb-4 border-t border-zinc-100 pt-4" data-testid="diag-overview-reasons">
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onReasonDragEnd}>
                      <SortableContext
                        items={visibleReasons.map((reason) => reason.reason_id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div className="space-y-2 mb-3">
                          {reasons.length === 0 && (
                            <p className="text-xs text-zinc-400">No reasons yet.</p>
                          )}
                          {visibleReasons.map((reason, index) => (
                            <SortableItem
                              key={reason.reason_id}
                              id={reason.reason_id}
                              handle={
                                mayEditDiagnostics ? (
                                  <GripVertical className="w-4 h-4" />
                                ) : (
                                  <span className="w-4 shrink-0" aria-hidden />
                                )
                              }
                              className="bg-zinc-50 border border-zinc-200 rounded-lg px-3 py-2"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 flex items-start gap-2">
                                  <Check className="w-4 h-4 text-zinc-500 mt-0.5 shrink-0" />
                                  <div className="min-w-0">
                                    <p className="text-xs text-zinc-500 mb-0.5">#{index + 1}</p>
                                    {editingReasonId === reason.reason_id ? (
                                      <textarea
                                        value={editingReasonText}
                                        onChange={(e) => setEditingReasonText(e.target.value)}
                                        className="w-full min-h-16 border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900 text-sm"
                                      />
                                    ) : (
                                      <p className="text-sm text-zinc-900 whitespace-pre-wrap">
                                        {reason.reason_text}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                {mayEditDiagnostics && (
                                  <div className="flex gap-1 shrink-0">
                                    {editingReasonId === reason.reason_id ? (
                                      <button
                                        type="button"
                                        onClick={() => void saveReasonEdit(reason.reason_id)}
                                        className="px-2 py-1 text-xs rounded border border-zinc-200 text-zinc-700 hover:bg-zinc-50"
                                      >
                                        Save
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingReasonId(reason.reason_id);
                                          setEditingReasonText(reason.reason_text);
                                        }}
                                        className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100"
                                      >
                                        <Pencil className="w-4 h-4" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => void deleteReason(reason)}
                                      className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100 hover:text-red-600"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </SortableItem>
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                    {reasons.length > 3 ? (
                      <button
                        type="button"
                        onClick={() => setReasonsExpanded((v) => !v)}
                        className="mb-3 text-sm font-medium text-zinc-900 underline underline-offset-2"
                        data-testid="diag-overview-reasons-view-all"
                      >
                        {reasonsExpanded ? "Show less" : `View all (${reasons.length})`}
                      </button>
                    ) : null}
                    {mayEditDiagnostics && (
                      <div className="flex gap-2" data-testid="diag-overview-add-reason">
                        <textarea
                          value={reasonInput}
                          onChange={(e) => setReasonInput(e.target.value)}
                          rows={1}
                          className="flex-1 min-h-[42px] resize-y border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900 text-sm"
                          placeholder="Add a reason…"
                          data-testid="diag-overview-reason-input"
                        />
                        <button
                          type="button"
                          onClick={() => void addReason()}
                          className="self-start px-3 py-2 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 text-sm shrink-0"
                          data-testid="diag-overview-reason-submit"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              <div
                className="bg-white border border-zinc-200 rounded-xl overflow-hidden"
                data-testid="diag-overview-categorization"
              >
                <button
                  type="button"
                  onClick={() => setCategorizationOpen((open) => !open)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-zinc-50"
                  aria-expanded={categorizationOpen}
                  data-testid="diag-overview-categorization-toggle"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 shrink-0"
                      data-testid="diag-overview-categorization-icon"
                    >
                      <Tags className="w-4 h-4 text-blue-600" />
                    </span>
                    <h3 className="text-sm font-semibold text-zinc-900">Categorization</h3>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 transition-transform ${categorizationOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {categorizationOpen ? (
                  <div className="px-4 pb-4 border-t border-zinc-100 grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4">
                    <div data-testid="diag-overview-tags">
                      <h4 className="text-sm font-medium text-zinc-900 mb-2">Tags</h4>
                      <div className="flex flex-wrap gap-2 mb-3">
                        {(detail?.tags ?? []).map((tag) => (
                          <span
                            key={tag.tag_id}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-zinc-100 text-zinc-700 text-xs"
                            data-testid={`diag-overview-tag-${tag.tag_id}`}
                          >
                            {tag.tag_name}
                            {mayEditDiagnostics && (
                              <button
                                type="button"
                                onClick={() => void removeTag(tag)}
                                className="text-zinc-500 hover:text-zinc-800"
                                disabled={busyKey === `delete-tag-${tag.tag_id}`}
                                aria-label={`Remove tag ${tag.tag_name}`}
                                data-testid={`diag-overview-remove-tag-${tag.tag_id}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        ))}
                        {(detail?.tags ?? []).length === 0 && (
                          <span className="text-xs text-zinc-400">No tags yet.</span>
                        )}
                      </div>
                      {mayEditDiagnostics && (
                        <div className="flex gap-2" data-testid="diag-overview-add-tag">
                          <input
                            type="text"
                            value={tagInput}
                            onChange={(e) => setTagInput(e.target.value)}
                            placeholder="Add tag"
                            className="flex-1 border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900 text-sm"
                            data-testid="diag-overview-tag-input"
                          />
                          <button
                            type="button"
                            onClick={() => void addTag()}
                            className="px-3 py-2 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 text-sm"
                            data-testid="diag-overview-tag-submit"
                          >
                            Add
                          </button>
                        </div>
                      )}
                    </div>

                    <div data-testid="diag-overview-filter-chips">
                      <h4 className="text-sm font-medium text-zinc-900 mb-2">Filter chips</h4>
                      <p className="text-xs text-zinc-500 mb-3">
                        Assign catalog chips to this package for pill-bar filtering (
                        {packageFilterChips.length} assigned).
                      </p>
                      <div className="flex flex-wrap gap-2 mb-3">
                        {packageFilterChips.map((chip) => (
                          <span
                            key={chip.filter_chip_id}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-indigo-50 text-indigo-800 text-xs"
                            data-testid={`diag-overview-filter-chip-${chip.filter_chip_id}`}
                          >
                            {chip.display_name}
                            {mayEditDiagnostics && (
                              <button
                                type="button"
                                onClick={() => void removeFilterChipFromPackage(chip)}
                                className="text-indigo-600 hover:text-indigo-900"
                                disabled={busyKey === `delete-filter-chip-${chip.filter_chip_id}`}
                                aria-label={`Remove filter chip ${chip.display_name}`}
                                data-testid={`diag-overview-remove-filter-chip-${chip.filter_chip_id}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        ))}
                        {packageFilterChips.length === 0 && (
                          <span className="text-xs text-zinc-400">No filter chips assigned.</span>
                        )}
                      </div>
                      {mayEditDiagnostics && (
                        <div
                          className="flex flex-col sm:flex-row gap-2"
                          data-testid="diag-overview-add-filter-chip"
                        >
                          <select
                            value={selectedFilterChipId}
                            onChange={(e) => setSelectedFilterChipId(e.target.value)}
                            className="flex-1 border border-zinc-300 rounded-lg px-3 py-2 bg-white text-sm focus:ring-2 focus:ring-zinc-900"
                            data-testid="diag-overview-filter-chip-select"
                          >
                            <option value="">Select a filter chip…</option>
                            {assignableFilterChips.map((c) => (
                              <option key={c.filter_chip_id} value={c.filter_chip_id}>
                                {c.display_name} ({c.chip_key})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void addFilterChipToPackage()}
                            disabled={!selectedFilterChipId || busyKey?.startsWith("add-filter-chip-")}
                            className="px-3 py-2 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 text-sm disabled:opacity-50"
                            data-testid="diag-overview-filter-chip-submit"
                          >
                            Add chip
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : activeTab === "tests" ? (
            <div className="space-y-3">
              {groupForkNote && (
                <div className="p-3 rounded-lg bg-green-50 border border-green-200 text-green-700 text-sm">
                  This group was copied for this package only; the library group is unchanged.
                </div>
              )}
              {assignGroupsNote && (
                <div className="p-3 rounded-lg bg-green-50 border border-green-200 text-green-700 text-sm">
                  {assignGroupsNote}
                </div>
              )}
              {(() => {
                const allTests = testGroups.flatMap((g) => g.tests ?? []);
                const totalTests = allTests.length;
                const isHealthians = isHealthiansProvider(detail?.diagnostic_provider);
                const isOrange = isOrangeHealthProvider(detail?.diagnostic_provider);
                const hasPackageCode = Boolean((detail?.external_package_code ?? "").trim());
                const isOrangeCustomNoPackageCode =
                  isOrange &&
                  detail?.created_by_user_id != null &&
                  !hasPackageCode;
                if (totalTests === 0 && testGroups.length === 0) return null;
                const mappedTests = allTests.filter((t) =>
                  isProviderParameterMapped(t, detail?.diagnostic_provider)
                ).length;

                let summaryMain: ReactNode;
                if (isHealthians && hasPackageCode) {
                  if (providerDiffLoading && !providerDiff) {
                    summaryMain = (
                      <span className="text-zinc-500">Checking Healthians product…</span>
                    );
                  } else if (providerDiffError) {
                    summaryMain = (
                      <div className="space-y-1">
                        <p className="text-amber-800">
                          <span className="font-medium text-zinc-900">{mappedTests}</span>
                          <span> out of </span>
                          <span className="font-medium text-zinc-900">{totalTests}</span>
                          <span> have a Healthians ID (could not verify with Healthians)</span>
                        </p>
                        <button
                          type="button"
                          onClick={refreshProviderDiff}
                          className="text-xs font-medium text-zinc-900 underline underline-offset-2"
                        >
                          Retry
                        </button>
                      </div>
                    );
                  } else if (providerDiff) {
                    const inProduct = providerDiff.counts.matched;
                    const outOfSync = providerDiff.status === "out_of_sync";
                    summaryMain = (
                      <div className={outOfSync ? "text-amber-800" : "text-zinc-600"}>
                        <p>
                          <span className="font-medium text-zinc-900">{inProduct}</span>
                          <span> out of </span>
                          <span className="font-medium text-zinc-900">{totalTests}</span>
                          <span> match this Healthians product</span>
                        </p>
                        {outOfSync && (
                          <p className="text-xs mt-0.5">
                            {providerDiff.counts.only_in_package > 0 && (
                              <span>
                                {providerDiff.counts.only_in_package} ID not in product
                              </span>
                            )}
                            {providerDiff.counts.only_in_package > 0 &&
                              providerDiff.counts.not_linked > 0 &&
                              <span> · </span>}
                            {providerDiff.counts.not_linked > 0 && (
                              <span>{providerDiff.counts.not_linked} not linked</span>
                            )}
                          </p>
                        )}
                      </div>
                    );
                  } else {
                    summaryMain = (
                      <span>
                        <span className="font-medium text-zinc-900">{mappedTests}</span>
                        <span> out of </span>
                        <span className="font-medium text-zinc-900">{totalTests}</span>
                        <span> tests mapped</span>
                      </span>
                    );
                  }
                } else if (isOrangeCustomNoPackageCode) {
                  const totalGroups = testGroups.length;
                  const mappedGroups = testGroups.filter((g) =>
                    Boolean((g.external_test_group_code ?? "").trim())
                  ).length;
                  summaryMain = (
                    <span className={mappedGroups < totalGroups ? "text-amber-800" : "text-zinc-600"}>
                      <span className="font-medium text-zinc-900">{mappedGroups}</span>
                      <span> out of </span>
                      <span className="font-medium text-zinc-900">{totalGroups}</span>
                      <span> test groups have Orange test id</span>
                    </span>
                  );
                } else {
                  summaryMain = (
                    <span>
                      <span className="font-medium text-zinc-900">{mappedTests}</span>
                      <span> out of </span>
                      <span className="font-medium text-zinc-900">{totalTests}</span>
                      <span> tests mapped</span>
                    </span>
                  );
                }

                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-zinc-600">
                    <div>{summaryMain}</div>
                    {isHealthians && (
                      <button
                        type="button"
                        onClick={() => onRequestTab("compare")}
                        className="text-sm font-medium text-zinc-900 underline underline-offset-2 hover:text-zinc-700"
                      >
                        Compare with Healthians
                      </button>
                    )}
                  </div>
                );
              })()}
              <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-medium text-zinc-900">Assigned Test Groups</h3>
                {testGroups.length === 0 ? (
                  <p className="text-sm text-zinc-500">No test groups assigned. Use the button below to assign.</p>
                ) : (
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void onAssignedGroupsDragEnd(event)}>
                    <SortableContext items={testGroups.map((group) => group.group_id)} strategy={verticalListSortingStrategy}>
                      <div className="space-y-2">
                        {testGroups.map((group) => (
                          <SortableItem
                            key={group.group_id}
                            id={group.group_id}
                            handle={<GripVertical className="w-4 h-4" />}
                            className="border border-zinc-200 rounded-lg bg-zinc-50"
                          >
                            <div>
                              <div className="px-3 py-2 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedGroups((prev) => ({ ...prev, [group.group_id]: !prev[group.group_id] }))
                                  }
                                  className="inline-flex items-center gap-2 text-left"
                                >
                                  {expandedGroups[group.group_id] ? (
                                    <ChevronDown className="w-4 h-4 text-zinc-500" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4 text-zinc-500" />
                                  )}
                                  <span className="text-sm font-medium text-zinc-900">
                                    {group.group_name}
                                    <span className="font-normal text-zinc-500"> ({group.group_key})</span>
                                  </span>
                                  <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-zinc-100 text-zinc-600">
                                    {group.test_count}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void removeAssignedGroup(group.group_id)}
                                  className="px-2 py-1 rounded border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs"
                                >
                                  Remove
                                </button>
                              </div>
                              {expandedGroups[group.group_id] && (
                                <div className="px-3 pb-3 space-y-2">
                                  {(group.tests ?? []).length === 0 ? (
                                    <p className="text-sm text-zinc-500">No tests in this group.</p>
                                  ) : (
                                    (group.tests ?? []).map((test) => {
                                      const mappedKey = providerParameterKeyForPackage(
                                        test,
                                        detail?.diagnostic_provider
                                      );
                                      const isMapped = mappedKey != null;
                                      const useHealthiansSync =
                                        isHealthiansProvider(detail?.diagnostic_provider) &&
                                        providerDiff != null;
                                      const syncKind = useHealthiansSync
                                        ? testSyncKind(providerDiff, test.test_id)
                                        : null;

                                      let buttonLabel: string;
                                      let buttonClass: string;
                                      let buttonTitle: string;
                                      if (syncKind === "only_in_package") {
                                        buttonLabel = "Remap";
                                        buttonClass =
                                          "border border-amber-200 text-amber-800 hover:bg-amber-50";
                                        buttonTitle = `Healthians ID ${mappedKey} not in this product`;
                                      } else if (syncKind === "not_linked") {
                                        buttonLabel = "Map";
                                        buttonClass =
                                          "border border-zinc-200 text-zinc-600 hover:bg-zinc-50";
                                        buttonTitle = `Map to ${detail?.diagnostic_provider ?? "provider"} parameter`;
                                      } else if (syncKind === "matched" || isMapped) {
                                        buttonLabel = "View";
                                        buttonClass =
                                          "border border-green-200 text-green-700 hover:bg-green-50";
                                        buttonTitle = `Mapped (ID: ${mappedKey})`;
                                      } else {
                                        buttonLabel = "Map";
                                        buttonClass =
                                          "border border-zinc-200 text-zinc-600 hover:bg-zinc-50";
                                        buttonTitle = `Map to ${detail?.diagnostic_provider ?? "provider"} parameter`;
                                      }
                                      return (
                                      <div key={test.test_id} className="border border-zinc-200 rounded-lg px-3 py-2 bg-white">
                                        <div className="flex items-center justify-between gap-2">
                                          <p className="text-sm text-zinc-900 min-w-0">{test.test_name}</p>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void removeTestFromGroup(group.group_id, test.test_id, test.test_name)
                                              }
                                              className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100 hover:text-red-600"
                                              aria-label={`Remove ${test.test_name} from group`}
                                            >
                                              <Trash2 className="w-4 h-4" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setMapModalTestId(test.test_id);
                                                setMapModalTestName(test.test_name);
                                                setMapModalCurrentParamId(mappedKey);
                                                setMapModalOpen(true);
                                              }}
                                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium ${buttonClass}`}
                                              title={buttonTitle}
                                            >
                                              {buttonLabel === "Map" ? (
                                                <Link className="w-3.5 h-3.5" />
                                              ) : (
                                                <Eye className="w-3.5 h-3.5" />
                                              )}
                                              {buttonLabel}
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                    })
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void openAddTestsModal(group.group_id)}
                                    className="w-full mt-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-zinc-300 text-zinc-700 hover:bg-zinc-50 text-sm font-medium"
                                  >
                                    <Plus className="w-4 h-4" />
                                    Add tests
                                  </button>
                                </div>
                              )}
                            </div>
                          </SortableItem>
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                )}
                <button
                  type="button"
                  onClick={() => void openAssignGroupsModal()}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 text-sm font-medium"
                >
                  <Plus className="w-4 h-4" />
                  Assign Test Groups
                </button>
              </div>
            </div>
          ) : activeTab === "compare" ? (
            packageId != null && (
              <DiagnosticPackageProviderCompare
                packageId={packageId}
                externalPackageCode={detail?.external_package_code}
                editPackagePath={`/diagnostics/packages/${packageId}/edit`}
                diff={providerDiff}
                diffLoading={providerDiffLoading}
                diffError={providerDiffError}
                onRefresh={refreshProviderDiff}
                onMapTest={openMapForTest}
              />
            )
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium text-zinc-900">Samples required</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSampleFormOpen(true);
                      setEditingSampleId(null);
                      setSampleForm({ sample_type: "", description: "" });
                    }}
                    className="px-2 py-1 rounded border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs"
                  >
                    Add Sample
                  </button>
                </div>
                <div className="space-y-2">
                  {samples.map((sample) => (
                    <div key={sample.sample_id} className="border border-zinc-200 rounded-lg p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-zinc-900">{sample.sample_type}</p>
                          <p className="text-xs text-zinc-500 whitespace-pre-wrap">{sample.description || "—"}</p>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSampleFormOpen(true);
                              setEditingSampleId(sample.sample_id);
                              setSampleForm({ sample_type: sample.sample_type, description: sample.description ?? "" });
                            }}
                            className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteSample(sample)}
                            className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100 hover:text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {sampleFormOpen && (
                  <div className="border-t border-zinc-200 pt-3 space-y-2">
                    <input
                      type="text"
                      value={sampleForm.sample_type}
                      onChange={(e) => setSampleForm((prev) => ({ ...prev, sample_type: e.target.value }))}
                      className="w-full border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
                      placeholder="Sample type"
                    />
                    <textarea
                      value={sampleForm.description}
                      onChange={(e) => setSampleForm((prev) => ({ ...prev, description: e.target.value }))}
                      className="w-full border border-zinc-300 rounded-lg px-3 py-2 min-h-20 focus:ring-2 focus:ring-zinc-900"
                      placeholder="Description"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const target = samples.find((s) => s.sample_id === editingSampleId);
                          if (target) void saveSampleEdit(target);
                          else void addSample();
                        }}
                        className="px-3 py-2 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 text-sm"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSampleFormOpen(false);
                          setEditingSampleId(null);
                          setSampleForm({ sample_type: "", description: "" });
                        }}
                        className="px-3 py-2 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </section>

              <section className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium text-zinc-900">Preparations</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setPrepFormOpen(true);
                      setEditingPrepId(null);
                      setPrepTitle("");
                      setPrepSteps([""]);
                    }}
                    className="px-2 py-1 rounded border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs"
                  >
                    Add Preparation
                  </button>
                </div>
                <div className="space-y-2">
                  {preparations.map((prep) => (
                    <div key={prep.preparation_id} className="border border-zinc-200 rounded-lg p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-zinc-900">{prep.preparation_title}</p>
                          <ul className="list-disc ml-4 mt-1 text-xs text-zinc-600">
                            {(prep.steps ?? []).map((step, index) => (
                              <li key={`${prep.preparation_id}-${index}`}>{step}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setPrepFormOpen(true);
                              setEditingPrepId(prep.preparation_id);
                              setPrepTitle(prep.preparation_title);
                              setPrepSteps(prep.steps?.length ? prep.steps : [""]);
                            }}
                            className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deletePreparation(prep)}
                            className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100 hover:text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {prepFormOpen && (
                  <div className="border-t border-zinc-200 pt-3 space-y-2">
                    <input
                      type="text"
                      value={prepTitle}
                      onChange={(e) => setPrepTitle(e.target.value)}
                      className="w-full border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
                      placeholder="Preparation title"
                    />
                    <div className="space-y-2">
                      {prepSteps.map((step, index) => (
                        <div key={`step-${index}`} className="flex gap-2">
                          <input
                            type="text"
                            value={step}
                            onChange={(e) =>
                              setPrepSteps((prev) => prev.map((item, itemIndex) => (itemIndex === index ? e.target.value : item)))
                            }
                            className="flex-1 border border-zinc-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-zinc-900"
                            placeholder={`Step ${index + 1}`}
                          />
                          <button
                            type="button"
                            onClick={() => setPrepSteps((prev) => prev.filter((_, itemIndex) => itemIndex !== index))}
                            className="px-2 py-2 rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPrepSteps((prev) => [...prev, ""])}
                        className="px-2 py-1 rounded border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs"
                      >
                        Add step
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const target = preparations.find((item) => item.preparation_id === editingPrepId);
                          if (target) void savePreparationEdit(target);
                          else void addPreparation();
                        }}
                        className="px-3 py-2 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 text-sm"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPrepFormOpen(false);
                          setEditingPrepId(null);
                          setPrepTitle("");
                          setPrepSteps([""]);
                        }}
                        className="px-3 py-2 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        <Modal
          open={assignGroupsModalOpen}
          onClose={() => setAssignGroupsModalOpen(false)}
          title="Assign Test Groups to Package"
          maxWidthClassName="max-w-2xl"
        >
          <div className="space-y-4">
            {assignGroupsError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                {assignGroupsError}
              </div>
            )}
            <div className="relative min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type="search"
                value={assignGroupsSearch}
                onChange={(e) => setAssignGroupsSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-zinc-300 rounded-lg focus:ring-2 focus:ring-zinc-900"
                placeholder="Search groups..."
              />
            </div>

            {assignGroupsLoading ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="max-h-56 overflow-y-auto border border-zinc-200 rounded-lg bg-white">
                  {filteredAllGroups.map((group) => (
                    <label
                      key={group.group_id}
                      className="flex items-center justify-between gap-3 px-3 py-2 border-b last:border-b-0 border-zinc-200"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedGroupIds.includes(group.group_id)}
                          onChange={() => toggleGroupSelection(group.group_id)}
                        />
                        <span className="text-sm text-zinc-900 truncate">
                          {group.group_name} ({group.group_key})
                        </span>
                      </div>
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-zinc-100 text-zinc-600">
                        {group.test_count}
                      </span>
                    </label>
                  ))}
                  {filteredAllGroups.length === 0 && (
                    <div className="px-3 py-4 text-sm text-zinc-500">No groups found.</div>
                  )}
                </div>
                <div className="border border-zinc-200 rounded-lg bg-zinc-50 p-3">
                  <p className="text-sm font-medium text-zinc-900 mb-2">Selected order</p>
                  {selectedAssignGroups.length === 0 ? (
                    <p className="text-sm text-zinc-500">Select test groups to set their order.</p>
                  ) : (
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onSelectedAssignGroupsDragEnd}>
                      <SortableContext items={selectedGroupIds} strategy={verticalListSortingStrategy}>
                        <div className="space-y-2">
                          {selectedAssignGroups.map((group, index) => (
                            <SortableItem
                              key={group.group_id}
                              id={group.group_id}
                              handle={<GripVertical className="w-4 h-4" />}
                              className="border border-zinc-200 rounded-lg px-3 py-2 bg-white"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs text-zinc-500">#{index + 1}</p>
                                  <p className="text-sm text-zinc-900 truncate">
                                    {group.group_name} ({group.group_key})
                                  </p>
                                </div>
                                <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-zinc-100 text-zinc-600">
                                  {group.test_count}
                                </span>
                              </div>
                            </SortableItem>
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              <button
                type="button"
                disabled={assignGroupsSubmitting || assignGroupsLoading}
                onClick={() => void assignSelectedGroups()}
                className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
              >
                {assignGroupsSubmitting ? "Assigning..." : "Assign Selected"}
              </button>
              <button
                type="button"
                onClick={() => setAssignGroupsModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-sm font-medium"
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>

        <Modal
          open={addTestsModalOpen}
          onClose={() => setAddTestsModalOpen(false)}
          title="Add tests to group"
          maxWidthClassName="max-w-2xl"
        >
          <div className="space-y-4">
            {addTestsError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{addTestsError}</div>
            )}
            <div className="relative min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type="search"
                value={addTestsSearch}
                onChange={(e) => setAddTestsSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-zinc-300 rounded-lg focus:ring-2 focus:ring-zinc-900"
                placeholder="Search tests..."
              />
            </div>
            {addTestsLoading ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="max-h-56 overflow-y-auto border border-zinc-200 rounded-lg bg-white">
                  {addTestsFiltered.map((test) => (
                    <label
                      key={test.test_id}
                      className="flex items-center justify-between gap-3 px-3 py-2 border-b last:border-b-0 border-zinc-200"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={addTestsSelectedIds.includes(test.test_id)}
                          onChange={() => toggleAddTestSelection(test.test_id)}
                        />
                        <span className="text-sm text-zinc-900 truncate">{test.test_name}</span>
                      </div>
                    </label>
                  ))}
                  {addTestsFiltered.length === 0 && (
                    <div className="px-3 py-4 text-sm text-zinc-500">No tests found.</div>
                  )}
                </div>
                <div className="border border-zinc-200 rounded-lg bg-zinc-50 p-3">
                  <p className="text-sm font-medium text-zinc-900 mb-2">Selected order</p>
                  {addTestsSelected.length === 0 ? (
                    <p className="text-sm text-zinc-500">Select tests to set their order.</p>
                  ) : (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={onAddTestsSelectedDragEnd}
                    >
                      <SortableContext items={addTestsSelectedIds} strategy={verticalListSortingStrategy}>
                        <div className="space-y-2">
                          {addTestsSelected.map((test, index) => (
                            <SortableItem
                              key={test.test_id}
                              id={test.test_id}
                              handle={<GripVertical className="w-4 h-4" />}
                              className="border border-zinc-200 rounded-lg px-3 py-2 bg-white"
                            >
                              <div className="min-w-0">
                                <p className="text-xs text-zinc-500">#{index + 1}</p>
                                <p className="text-sm text-zinc-900 truncate">{test.test_name}</p>
                              </div>
                            </SortableItem>
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  )}
                </div>
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              <button
                type="button"
                disabled={addTestsSubmitting || addTestsLoading}
                onClick={() => void submitAddTestsToGroup()}
                className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
              >
                {addTestsSubmitting ? "Saving..." : "Add selected"}
              </button>
              <button
                type="button"
                onClick={() => setAddTestsModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-sm font-medium"
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>

        <HealthiansMapModal
          open={mapModalOpen}
          onClose={() => setMapModalOpen(false)}
          testId={mapModalTestId}
          testName={mapModalTestName}
          currentHealthiansParameterId={mapModalCurrentParamId}
          diagnosticProvider={detail?.diagnostic_provider}
          externalPackageCode={detail?.external_package_code}
          allTests={testGroups.flatMap((g) =>
            (g.tests ?? []).map((t) => ({
              test_id: t.test_id,
              test_name: t.test_name,
              healthians_parameter_key: t.healthians_parameter_key,
              orangehealth_parameter_key: t.orangehealth_parameter_key,
            }))
          )}
          onMapped={async () => {
            await fetchData();
            refreshProviderDiff();
            onUpdated?.();
          }}
          onSwitchTest={(next: MapModalTest) => {
            setMapModalTestId(next.test_id);
            setMapModalTestName(next.test_name);
            setMapModalCurrentParamId(
              providerParameterKeyForPackage(next, detail?.diagnostic_provider)
            );
          }}
        />
    </div>
  );
}

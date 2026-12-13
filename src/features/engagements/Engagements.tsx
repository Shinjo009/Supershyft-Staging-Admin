import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { confirmDialog } from "../../shared/ui/feedback";
import {
  Search,
  Plus,
  Loader2,
  Trash2,
  X,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  Pencil,
  ArrowRightLeft,
  Settings,
  Database,
} from "lucide-react";
import { ManageEngagementParticipantsModal } from "./ManageEngagementParticipantsModal";
import { EngagementDataCompletenessSummaryModal } from "./EngagementDataCompletenessSummaryModal";
import { DataTable, type Column } from "../../shared/ui/DataTable";
import { PermissionGate, usePermissions } from "../../contexts/PermissionContext";
import { Modal } from "../../shared/ui/Modal";
import { HeaderActionButton, PageHeaderActions } from "../../layouts/PageHeaderActions";
import { ParticipantsModal } from "../../shared/ui/ParticipantsModal";
import { OccupiedSlotsModal } from "../../shared/ui/OccupiedSlotsModal";
import {
  engagementsApi,
  organizationsApi,
  employeesApi,
  engagementTypesApi,
  type EngagementListItem,
  type EngagementCreate,
  type EngagementStatus,
  type EngagementKind,
  type EngagementTypeItem,
  type OrganizationListItem,
  type Organization,
  type EmployeeListItem,
  engagementChecklistsApi,
  checklistTemplatesApi,
  checklistTasksApi,
  type EngagementChecklist,
  type ChecklistTemplate,
  type ChecklistTask,
  getApiError,
  getApiErrorDetails,
} from "../../lib/api";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

const STATUS_OPTIONS = ["draft", "scheduled", "running", "completed", "cancelled"] as const;

function formatEngagementStatusLabel(status?: string | null): string {
  const normalized = (status ?? "").toLowerCase();
  if (normalized === "draft") return "Draft";
  if (normalized === "scheduled") return "Scheduled";
  if (normalized === "running") return "Running";
  if (normalized === "completed") return "Completed";
  if (normalized === "cancelled") return "Cancelled";
  return status ?? "—";
}

function formatStatusFiltersLabel(statusFilters: string[]): string {
  if (statusFilters.length === 0) return "All statuses";
  return statusFilters.map((status) => formatEngagementStatusLabel(status)).join(", ");
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTaskDue(value?: string | null) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function dueDateToInput(value?: string | null): string {
  if (!value) return "";
  const s = String(value).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function getEmployeeDisplayName(emp: EmployeeListItem): string {
  if (emp.name?.trim()) return emp.name.trim();
  return `Employee ${emp.employee_id}`;
}

function formatStaffRoleLabel(role: string | null | undefined): string {
  if (!role) return "";
  if (role === "inferior_admin") return "Employee";
  if (role === "admin") return "Admin";
  if (role === "phlebo") return "Phlebo";
  if (role === "expert") return "Expert";
  if (role === "organization_manager") return "Organization Manager";
  return role;
}

function formatEmployeeAssignLabel(emp: EmployeeListItem): string {
  const name = getEmployeeDisplayName(emp);
  const role = formatStaffRoleLabel(emp.role);
  return role ? `${name} · ${role}` : name;
}

export function EngagementChecklistModal({
  open,
  onClose,
  engagement,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  engagement: Pick<EngagementListItem, "engagement_id" | "engagement_code" | "engagement_name"> | null;
  onChanged: () => void;
}) {
  const [checklists, setChecklists] = useState<EngagementChecklist[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [applyTemplateId, setApplyTemplateId] = useState<string>("");
  const [applyLoading, setApplyLoading] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<EngagementChecklist | null>(null);
  const [removeLoading, setRemoveLoading] = useState(false);
  const [taskUpdating, setTaskUpdating] = useState<Set<number>>(new Set());
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [taskAssigning, setTaskAssigning] = useState<Set<number>>(new Set());
  const [taskEdit, setTaskEdit] = useState<{
    task_id: number;
    item_title: string;
    due_date_input: string;
    notes: string;
  } | null>(null);
  const [taskEditSaving, setTaskEditSaving] = useState(false);
  const [taskEditError, setTaskEditError] = useState<string | null>(null);

  const engagementId = engagement?.engagement_id;

  const loadData = useCallback(async () => {
    if (engagementId == null) return;
    setLoading(true);
    setError(null);
    try {
      const [clRes, tRes, empRes] = await Promise.all([
        engagementChecklistsApi.list(engagementId),
        checklistTemplatesApi.list({ page: 1, limit: 100 }),
        employeesApi.list({ status: "active", limit: 100 }),
      ]);
      setChecklists(clRes.data.data);
      setTemplates(tRes.data.data);
      const emps = [...empRes.data.data].sort((a, b) => a.employee_id - b.employee_id);
      setEmployees(emps);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, [engagementId]);

  useEffect(() => {
    if (open && engagementId != null) {
      setExpanded(new Set());
      setApplyTemplateId("");
      setApplyError(null);
      void loadData();
    }
  }, [open, engagementId, loadData]);

  const templatesById = templates.reduce<Record<number, ChecklistTemplate>>((acc, t) => {
    acc[t.template_id] = t;
    return acc;
  }, {});

  const activeTemplates = templates.filter((t) => (t.status ?? "").toLowerCase() === "active");

  const toggleExpand = (checklistId: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(checklistId)) next.delete(checklistId);
      else next.add(checklistId);
      return next;
    });
  };

  const handleApply = async () => {
    if (engagementId == null || !applyTemplateId) return;
    setApplyLoading(true);
    setApplyError(null);
    try {
      await engagementChecklistsApi.apply(engagementId, { template_id: Number(applyTemplateId) });
      setApplyTemplateId("");
      await loadData();
      onChanged();
    } catch (err) {
      setApplyError(getApiError(err));
    } finally {
      setApplyLoading(false);
    }
  };

  const handleRemove = async () => {
    if (engagementId == null || !removeTarget) return;
    setRemoveLoading(true);
    try {
      await engagementChecklistsApi.remove(engagementId, removeTarget.checklist_id);
      setRemoveTarget(null);
      await loadData();
      onChanged();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setRemoveLoading(false);
    }
  };

  const toggleTaskStatus = async (taskId: number, currentStatus: string) => {
    const next = (currentStatus ?? "").toLowerCase() === "done" ? "pending" : "done";
    setTaskUpdating((prev) => new Set(prev).add(taskId));
    setError(null);
    try {
      await checklistTasksApi.updateStatus(taskId, { status: next });
      await loadData();
      onChanged();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setTaskUpdating((prev) => {
        const n = new Set(prev);
        n.delete(taskId);
        return n;
      });
    }
  };

  const assignTask = async (taskId: number, employeeIdStr: string) => {
    const assigned_employee_id = employeeIdStr === "" ? null : Number(employeeIdStr);
    setTaskAssigning((prev) => new Set(prev).add(taskId));
    setError(null);
    try {
      await checklistTasksApi.assign(taskId, { assigned_employee_id });
      await loadData();
      onChanged();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setTaskAssigning((prev) => {
        const n = new Set(prev);
        n.delete(taskId);
        return n;
      });
    }
  };

  const openTaskEdit = (task: ChecklistTask) => {
    setTaskEdit({
      task_id: task.task_id,
      item_title: task.item_title,
      due_date_input: dueDateToInput(task.due_date),
      notes: task.notes ?? "",
    });
    setTaskEditError(null);
  };

  const saveTaskEdit = async () => {
    if (!taskEdit) return;
    setTaskEditSaving(true);
    setTaskEditError(null);
    try {
      await checklistTasksApi.update(taskEdit.task_id, {
        notes: taskEdit.notes.trim() ? taskEdit.notes.trim() : null,
        due_date: taskEdit.due_date_input.trim() ? taskEdit.due_date_input.trim() : null,
      });
      setTaskEdit(null);
      await loadData();
      onChanged();
    } catch (err) {
      setTaskEditError(getApiError(err));
    } finally {
      setTaskEditSaving(false);
    }
  };

  if (!open || !engagement) return null;

  const titleName = engagement.engagement_name || engagement.engagement_code || "Engagement";

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`Checklists — ${titleName}`}
        maxWidthClassName="max-w-3xl"
      >
        <div className="space-y-6 max-h-[min(70vh,520px)] overflow-y-auto pr-1">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
          )}

          <section>
            <h3 className="text-sm font-semibold text-zinc-900 mb-3">Applied checklists</h3>
            {loading ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-zinc-400" />
              </div>
            ) : checklists.length === 0 ? (
              <p className="text-sm text-zinc-500">No checklists applied yet.</p>
            ) : (
              <ul className="space-y-3">
                {checklists.map((cl) => {
                  const isOpen = expanded.has(cl.checklist_id);
                  const { done, total, percent } = cl.readiness;
                  const audience = templatesById[cl.template_id]?.audience ?? "internal";
                  const isUserFacing = audience === "user";
                  return (
                    <li
                      key={cl.checklist_id}
                      className="rounded-lg border border-zinc-200 bg-white p-3 sm:p-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          {isUserFacing ? (
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-semibold text-zinc-900 truncate block">
                                  {cl.template_name}
                                </span>
                                <span className="text-xs text-zinc-500 mt-1 block">
                                  User-facing checklist
                                </span>
                              </div>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => toggleExpand(cl.checklist_id)}
                                className="flex items-center gap-2 text-left w-full"
                              >
                                {isOpen ? (
                                  <ChevronDown className="w-4 h-4 text-zinc-500 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                                )}
                                <span className="font-semibold text-zinc-900 truncate">{cl.template_name}</span>
                              </button>
                              <p className="text-xs text-zinc-600 mt-1 sm:ml-6">
                                Readiness: {done}/{total} tasks done
                              </p>
                              <div className="mt-2 sm:ml-6 h-1.5 w-full max-w-xs bg-zinc-100 rounded overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded transition-all"
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setRemoveTarget(cl)}
                          className="self-start sm:self-center p-2 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                          title="Remove checklist"
                          aria-label="Remove checklist"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {!isUserFacing && isOpen && (
                        <ul className="mt-3 pt-3 border-t border-zinc-100 space-y-2 sm:ml-6">
                          {cl.tasks.map((task) => {
                            const doneTask = (task.status ?? "").toLowerCase() === "done";
                            const busy = taskUpdating.has(task.task_id);
                            const assigning = taskAssigning.has(task.task_id);
                            const assigneeValue =
                              task.assigned_employee_id != null ? String(task.assigned_employee_id) : "";
                            return (
                              <li
                                key={task.task_id}
                                className="rounded-lg border border-zinc-200 bg-zinc-50/90 p-3 sm:p-3.5"
                              >
                                <div className="flex gap-3">
                                  <button
                                    type="button"
                                    disabled={busy || assigning}
                                    onClick={() => void toggleTaskStatus(task.task_id, task.status)}
                                    className={`mt-1 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${doneTask
                                        ? "bg-emerald-500 border-emerald-500 text-white"
                                        : "border-zinc-300 bg-white hover:border-zinc-400"
                                      } disabled:opacity-60`}
                                    aria-label={doneTask ? "Mark pending" : "Mark done"}
                                  >
                                    {busy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-500" />
                                    ) : doneTask ? (
                                      <Check className="w-3.5 h-3.5" />
                                    ) : null}
                                  </button>
                                  <div className="min-w-0 flex-1 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                                      <p className="font-medium text-zinc-900 leading-snug min-w-[8rem] flex-1">
                                        {task.item_title}
                                      </p>
                                      <div className="flex items-center gap-2 w-full sm:w-auto sm:max-w-[min(100%,18rem)] shrink-0">
                                        <label
                                          className="text-xs font-medium text-zinc-600 whitespace-nowrap"
                                          htmlFor={`assign-${task.task_id}`}
                                        >
                                          Assign to
                                        </label>
                                        <div className="flex items-center gap-2 flex-1 min-w-0">
                                          <select
                                            id={`assign-${task.task_id}`}
                                            value={assigneeValue}
                                            disabled={busy || assigning}
                                            onChange={(e) => void assignTask(task.task_id, e.target.value)}
                                            className="w-full min-w-0 border border-zinc-300 rounded-lg px-2.5 py-1.5 text-sm text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:opacity-50"
                                          >
                                            <option value="">Unassigned</option>
                                            {employees.map((emp) => (
                                              <option key={emp.employee_id} value={emp.employee_id}>
                                                {formatEmployeeAssignLabel(emp)}
                                              </option>
                                            ))}
                                          </select>
                                          {assigning ? (
                                            <Loader2
                                              className="w-4 h-4 animate-spin text-zinc-400 shrink-0"
                                              aria-hidden
                                            />
                                          ) : null}
                                        </div>
                                      </div>
                                    </div>
                                    {task.item_description?.trim() ? (
                                      <p className="text-sm text-zinc-500 leading-relaxed">{task.item_description}</p>
                                    ) : null}
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                      {task.due_date ? (
                                        <span className="text-xs text-zinc-500">
                                          Due {formatTaskDue(task.due_date)}
                                        </span>
                                      ) : (
                                        <span className="text-xs text-zinc-400">No due date</span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => openTaskEdit(task)}
                                        disabled={busy || assigning}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-900 underline-offset-2 hover:underline disabled:opacity-50"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        Edit date &amp; notes
                                      </button>
                                    </div>
                                    {task.notes?.trim() ? (
                                      <p className="text-xs italic text-zinc-600 border-l-2 border-zinc-200 pl-2">
                                        {task.notes}
                                      </p>
                                    ) : null}
                                  </div>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="border-t border-zinc-200 pt-5">
            <h3 className="text-sm font-semibold text-zinc-900">Add a checklist</h3>
            <p className="text-xs text-zinc-500 mt-1 mb-4">
              Pick an active template. Internal templates create tasks automatically; user-facing templates show static instructions.
            </p>
            {applyError && (
              <div className="mb-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                {applyError}
              </div>
            )}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
              <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                <div className="flex-1 min-w-0">
                  <label className="block text-sm font-medium text-zinc-700 mb-1.5" htmlFor="apply-template-select">
                    Checklist template
                  </label>
                  <select
                    id="apply-template-select"
                    value={applyTemplateId}
                    onChange={(e) => setApplyTemplateId(e.target.value)}
                    className="w-full border border-zinc-300 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  >
                    <option value="">Choose a template…</option>
                    {activeTemplates.map((t) => (
                      <option key={t.template_id} value={t.template_id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={!applyTemplateId || applyLoading}
                  onClick={() => void handleApply()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50 shrink-0 w-full sm:w-auto"
                >
                  {applyLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  Apply to engagement
                </button>
              </div>
            </div>
          </section>
        </div>
      </Modal>

      {removeTarget && (
        <Modal
          open={!!removeTarget}
          onClose={() => setRemoveTarget(null)}
          title="Remove checklist"
        >
          <p className="text-sm text-zinc-600 mb-4">
            Remove this checklist and all its tasks?
          </p>
          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <button
              type="button"
              disabled={removeLoading}
              onClick={() => void handleRemove()}
              className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
            >
              {removeLoading ? "Removing…" : "Remove"}
            </button>
            <button
              type="button"
              onClick={() => setRemoveTarget(null)}
              className="px-4 py-2 rounded-lg border border-zinc-200 text-zinc-700 text-sm font-medium hover:bg-zinc-50"
            >
              Cancel
            </button>
          </div>
        </Modal>
      )}

      {taskEdit && (
        <Modal
          open={!!taskEdit}
          onClose={() => setTaskEdit(null)}
          title={`Edit task — ${taskEdit.item_title}`}
          maxWidthClassName="max-w-md"
        >
          <div className="space-y-4">
            {taskEditError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                {taskEditError}
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1" htmlFor="task-edit-due">
                Due date
              </label>
              <input
                id="task-edit-due"
                type="date"
                value={taskEdit.due_date_input}
                onChange={(e) =>
                  setTaskEdit((prev) => (prev ? { ...prev, due_date_input: e.target.value } : null))
                }
                className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
              <p className="text-xs text-zinc-500 mt-1">Clear the field and save to remove the due date.</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1" htmlFor="task-edit-notes">
                Notes
              </label>
              <textarea
                id="task-edit-notes"
                value={taskEdit.notes}
                onChange={(e) =>
                  setTaskEdit((prev) => (prev ? { ...prev, notes: e.target.value } : null))
                }
                rows={4}
                className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                placeholder="Optional notes…"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              <button
                type="button"
                disabled={taskEditSaving}
                onClick={() => void saveTaskEdit()}
                className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {taskEditSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Save
              </button>
              <button
                type="button"
                onClick={() => setTaskEdit(null)}
                className="px-4 py-2 rounded-lg border border-zinc-200 text-zinc-700 text-sm font-medium hover:bg-zinc-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function EngagementTypesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [types, setTypes] = useState<EngagementTypeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const loadTypes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await engagementTypesApi.list();
      setTypes(res.data.data);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setAdding(false);
      setEditingId(null);
      void loadTypes();
    }
  }, [open, loadTypes]);

  const handleCreate = async () => {
    const code = newCode.trim();
    const displayName = newDisplayName.trim();
    if (!code || !displayName) return;
    setSaving(true);
    setError(null);
    try {
      await engagementTypesApi.create({ code, display_name: displayName });
      setNewCode("");
      setNewDisplayName("");
      setAdding(false);
      await loadTypes();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateName = async (item: EngagementTypeItem) => {
    const displayName = editDisplayName.trim();
    if (!displayName || displayName === item.display_name) {
      setEditingId(null);
      return;
    }
    setEditSaving(true);
    setError(null);
    try {
      await engagementTypesApi.update(item.id, { display_name: displayName });
      setEditingId(null);
      await loadTypes();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setEditSaving(false);
    }
  };

  const handleToggleActive = async (item: EngagementTypeItem) => {
    if (item.is_active) {
      const confirmed = await confirmDialog(
        `Deactivate engagement type "${item.display_name}"? It will no longer appear in selectors.`
      );
      if (!confirmed) return;
    }
    setTogglingId(item.id);
    setError(null);
    try {
      await engagementTypesApi.update(item.id, { is_active: !item.is_active });
      await loadTypes();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setTogglingId(null);
    }
  };

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Manage Engagement Types"
      maxWidthClassName="max-w-lg"
    >
      <div className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-zinc-700">
            Types ({types.length})
          </p>
          {!adding && (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setNewCode("");
                setNewDisplayName("");
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Type
            </button>
          )}
        </div>

        {adding && (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-medium text-zinc-600 mb-1">Code</label>
                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="e.g. bio_ai"
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-medium text-zinc-600 mb-1">Display Name</label>
                <input
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="e.g. Bio AI"
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!newCode.trim() || !newDisplayName.trim() || saving}
                onClick={() => void handleCreate()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save
              </button>
              <button
                type="button"
                onClick={() => setAdding(false)}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-zinc-200 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="py-8 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
          </div>
        ) : types.length === 0 ? (
          <div className="py-8 text-center text-sm text-zinc-500">
            No engagement types defined yet.
          </div>
        ) : (
          <div className="border border-zinc-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200">
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-zinc-600 uppercase tracking-wider">Code</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-zinc-600 uppercase tracking-wider">Display Name</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-zinc-600 uppercase tracking-wider">Active</th>
                  <th className="px-4 py-2.5 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {types.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3 text-zinc-900 font-mono text-xs">{item.code}</td>
                    <td className="px-4 py-3">
                      {editingId === item.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editDisplayName}
                            onChange={(e) => setEditDisplayName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void handleUpdateName(item);
                              if (e.key === "Escape") setEditingId(null);
                            }}
                            autoFocus
                            className="flex-1 min-w-0 border border-zinc-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                          />
                          <button
                            type="button"
                            disabled={editSaving}
                            onClick={() => void handleUpdateName(item)}
                            className="p-1 rounded text-emerald-600 hover:bg-emerald-50 disabled:opacity-50"
                            title="Save"
                          >
                            {editSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 rounded text-zinc-400 hover:bg-zinc-100"
                            title="Cancel"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-zinc-900">{item.display_name}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        disabled={togglingId === item.id}
                        onClick={() => void handleToggleActive(item)}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:ring-offset-2 disabled:opacity-50 ${
                          item.is_active ? "bg-emerald-500" : "bg-zinc-300"
                        }`}
                        role="switch"
                        aria-checked={item.is_active}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm ring-0 transition-transform ${
                            item.is_active ? "translate-x-4" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      {editingId !== item.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditDisplayName(item.display_name);
                          }}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100"
                          title="Edit display name"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function Engagements({
  asModalForEngagementId,
  onCloseModal,
}: {
  asModalForEngagementId?: number;
  onCloseModal?: () => void;
} = {}) {
  const { canEditTask } = usePermissions();
  const mayEditEngagements = canEditTask("engagements", "records");
  const mayEditParticipants = canEditTask("engagements", "participants");
  const mayEditChecklists = canEditTask("checklists_tasks", "assignments");
  const location = useLocation();
  const navigate = useNavigate();
  const [data, setData] = useState<EngagementListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [search, setSearch] = useState("");
  const [statusFilters, setStatusFilters] = useState<string[]>(["scheduled", "running"]);
  const [statusFilterOpen, setStatusFilterOpen] = useState(false);
  const statusFilterRef = useRef<HTMLDivElement>(null);
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [cityFilter, setCityFilter] = useState<string>("");
  const [engagementTypes, setEngagementTypes] = useState<EngagementTypeItem[]>([]);
  const [cityOptions, setCityOptions] = useState<string[]>([]);
  const [orgViewOpen, setOrgViewOpen] = useState(false);
  const [orgViewLoading, setOrgViewLoading] = useState(false);
  const [orgViewError, setOrgViewError] = useState<string | null>(null);
  const [orgViewData, setOrgViewData] = useState<Organization | null>(null);
  const [sortKey, setSortKey] = useState<string>("engagement_id");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  // B2B / B2C tab lives in the URL (?audience=b2c) so links and refresh keep it.
  const [searchParams, setSearchParams] = useSearchParams();
  const listTab: "organizations" | "users" = searchParams.get("audience") === "b2c" ? "users" : "organizations";
  const setListTab = useCallback(
    (tab: "organizations" | "users") => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (tab === "users") next.set("audience", "b2c");
          else next.delete("audience");
          return next;
        },
        { replace: false },
      );
    },
    [setSearchParams],
  );
  // Debounced copy of the search box, so we do not query on every keystroke.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const listRequestRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!asModalForEngagementId) return;
    void engagementsApi
      .get(asModalForEngagementId)
      .then((res) => {
        const code = (res.data.data.engagement_code ?? "").trim();
        if (code) navigate(`/engagements/${encodeURIComponent(code)}`);
      })
      .finally(() => onCloseModal?.());
  }, [asModalForEngagementId, navigate, onCloseModal]);

  const [organizations, setOrganizations] = useState<OrganizationListItem[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<EngagementListItem | null>(null);
  /** Set when the API refused because participants hold lab bookings; the next confirm forces. */
  const [deleteNeedsForce, setDeleteNeedsForce] = useState(false);
  const [deleteDialogError, setDeleteDialogError] = useState<string | null>(null);
  const closeDeleteConfirm = useCallback(() => {
    setDeleteConfirm(null);
    setDeleteNeedsForce(false);
    setDeleteDialogError(null);
  }, []);
  const [statusChangeTarget, setStatusChangeTarget] = useState<EngagementListItem | null>(null);
  const [statusChangeNext, setStatusChangeNext] = useState<EngagementStatus>("running");
  const [statusChangeSubmitting, setStatusChangeSubmitting] = useState(false);
  const [statusChangeError, setStatusChangeError] = useState<string | null>(null);

  const [participantsSource, setParticipantsSource] = useState<
    | { kind: "engagement-id"; engagementId: number; name?: string }
    | { kind: "engagement-code"; code: string; name?: string }
    | { kind: "public" }
    | null
  >(null);

  const [occupiedSlotsSource, setOccupiedSlotsSource] = useState<
    | { kind: "engagement-code"; code: string; name?: string }
    | { kind: "public" }
    | null
  >(null);

  const [typesModalOpen, setTypesModalOpen] = useState(false);
  const [manageParticipantsOpen, setManageParticipantsOpen] = useState(false);
  const [completenessSummaryOpen, setCompletenessSummaryOpen] = useState(false);

  const [checklistModalOpen, setChecklistModalOpen] = useState(false);
  const [checklistEngagement, setChecklistEngagement] = useState<EngagementListItem | null>(null);

  const [pendingEngagementPreset, setPendingEngagementPreset] = useState<{
    organization_id: number;
    orgName?: string;
    city?: string;
  } | null>(null);

  const [addChecklistPromptOpen, setAddChecklistPromptOpen] = useState(false);
  const [addChecklistPromptEngagementId, setAddChecklistPromptEngagementId] = useState<number | null>(null);
  const [addChecklistPromptBusy, setAddChecklistPromptBusy] = useState(false);
  const [pendingAssistantsEngagementId, setPendingAssistantsEngagementId] = useState<number | null>(null);

  const openChecklistModal = (row: EngagementListItem) => {
    setChecklistEngagement(row);
    setChecklistModalOpen(true);
  };

  const closeChecklistModal = () => {
    setChecklistModalOpen(false);
    setChecklistEngagement(null);
    const pendingId = pendingAssistantsEngagementId;
    if (pendingId != null) {
      setPendingAssistantsEngagementId(null);
      void navigateToAssistantsTab(pendingId);
    }
  };

  const ensureOrgInList = useCallback(async (organizationId: number | null | undefined) => {
    if (!organizationId || organizationId <= 0) return;
    try {
      const res = await organizationsApi.get(organizationId);
      const org = res.data.data;
      setOrganizations((prev) => {
        if (prev.some((o) => o.organization_id === organizationId)) return prev;
        return [
          ...prev,
          {
            organization_id: org.organization_id,
            name: org.name,
            organization_type: org.organization_type,
            logo: org.logo,
            website_url: org.website_url,
            city: org.city,
            state: org.state,
            country: org.country,
            status: org.status,
          },
        ];
      });
    } catch {
      // Keep form usable even if the org lookup fails.
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const fetchList = useCallback(async () => {
    const requestId = ++listRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await engagementsApi.list({
        page,
        limit,
        // A search looks across every status; the status filter applies when browsing.
        status: debouncedSearch ? undefined : statusFilters.length ? statusFilters.join(",") : undefined,
        search: debouncedSearch || undefined,
        engagement_type: typeFilter || undefined,
        city: cityFilter || undefined,
        audience: listTab === "organizations" ? "b2b" : "b2c",
        sort_by: sortKey,
        sort_dir: sortDir,
      });
      if (requestId !== listRequestRef.current) return; // a newer request superseded this one
      setData(res.data.data);
      setTotal(res.data.meta.total);
      const filterOptions = res.data.meta.filter_options as
        | { cities?: string[]; engagement_types?: string[] }
        | undefined;
      if (filterOptions?.cities) {
        setCityOptions(filterOptions.cities);
      }
    } catch (err) {
      if (requestId === listRequestRef.current) setError(getApiError(err));
    } finally {
      if (requestId === listRequestRef.current) setLoading(false);
    }
  }, [page, limit, statusFilters, debouncedSearch, typeFilter, cityFilter, sortKey, sortDir, listTab]);

  useEffect(() => {
    if (!statusFilterOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (statusFilterRef.current && !statusFilterRef.current.contains(event.target as Node)) {
        setStatusFilterOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [statusFilterOpen]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilters, typeFilter, cityFilter, listTab]);

  const openView = (row: EngagementListItem) => {
    const code = (row.engagement_code ?? "").trim();
    if (code) {
      navigate(`/engagements/${encodeURIComponent(code)}`);
      return;
    }
    void engagementsApi.get(row.engagement_id).then((res) => {
      const resolved = (res.data.data.engagement_code ?? "").trim();
      if (resolved) navigate(`/engagements/${encodeURIComponent(resolved)}`);
    }).catch((err) => setError(getApiError(err)));
  };

  const navigateToAssistantsTab = useCallback(
    async (engagementId: number) => {
      try {
        const res = await engagementsApi.get(engagementId);
        const code = (res.data.data.engagement_code ?? "").trim();
        if (code) {
          navigate(`/engagements/${encodeURIComponent(code)}?tab=assistants`);
        }
      } catch (err) {
        setError(getApiError(err));
      }
    },
    [navigate],
  );

  const openAdd = (preset?: Partial<EngagementCreate>) => {
    navigate("/engagements/new", { state: { createPreset: preset ?? null } });
  };

  useEffect(() => {
    if (!pendingEngagementPreset) return;
    // replace: going Back from the form must not land on a list entry that re-opens the form.
    navigate("/engagements/new", {
      replace: true,
      state: {
        createPreset: {
          organization_id: pendingEngagementPreset.organization_id,
          engagement_name: pendingEngagementPreset.orgName ?? "",
          city: pendingEngagementPreset.city ?? "",
        },
      },
    });
    setPendingEngagementPreset(null);
  }, [pendingEngagementPreset, navigate]);

  const openEdit = (row: EngagementListItem) => {
    const code = (row.engagement_code ?? "").trim();
    if (code) {
      navigate(`/engagements/${encodeURIComponent(code)}/edit`);
      return;
    }
    void engagementsApi
      .get(row.engagement_id)
      .then((res) => {
        const resolved = (res.data.data.engagement_code ?? "").trim();
        if (resolved) navigate(`/engagements/${encodeURIComponent(resolved)}/edit`);
      })
      .catch((err) => setError(getApiError(err)));
  };

  const openChecklistForEngagementId = async (engagementId: number) => {
    setAddChecklistPromptBusy(true);
    setError(null);
    try {
      const res = await engagementsApi.get(engagementId);
      const e = res.data.data;
      openChecklistModal({
        engagement_id: e.engagement_id,
        engagement_name: e.engagement_name ?? "",
        engagement_code: e.engagement_code ?? "",
        engagement_type: (e.engagement_type as EngagementKind | undefined) ?? "bio_ai",
        organization_id: e.organization_id ?? 0,
        city: e.city ?? "",
        slot_duration: e.slot_duration ?? null,
        start_date: e.start_date ?? null,
        end_date: e.end_date ?? null,
        status: e.status ?? null,
        participant_count: e.participant_count ?? null,
        readiness: null,
      } as EngagementListItem);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setAddChecklistPromptBusy(false);
    }
  };

  useEffect(() => {
    const state = location.state as
      | {
          createEngagementFromOrg?: { organization_id: number; orgName?: string; city?: string };
          viewEngagementId?: number;
          openChecklistEngagementId?: number;
        }
      | null
      | undefined;
    if (state?.createEngagementFromOrg) {
      setPendingEngagementPreset(state.createEngagementFromOrg);
    }
    if (!state?.viewEngagementId && !state?.openChecklistEngagementId) {
      return;
    }
    const nextState = { ...(state ?? {}) };
    if (state.viewEngagementId) {
      const engagementId = state.viewEngagementId;
      delete nextState.viewEngagementId;
      void engagementsApi
        .get(engagementId)
        .then((res) => {
          const code = (res.data.data.engagement_code ?? "").trim();
          if (code) navigate(`/engagements/${encodeURIComponent(code)}`);
        })
        .catch((err) => setError(getApiError(err)));
    }
    if (state.openChecklistEngagementId) {
      const engagementId = state.openChecklistEngagementId;
      delete nextState.openChecklistEngagementId;
      void openChecklistForEngagementId(engagementId);
    }
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: Object.keys(nextState).length > 0 ? nextState : null,
    });
  }, [location.pathname, location.search, location.state, navigate]);

  const handleDelete = async (row: EngagementListItem) => {
    if (!deleteConfirm || deleteConfirm.engagement_id !== row.engagement_id) return;
    setSubmitting(true);
    try {
      await engagementsApi.delete(row.engagement_id, { force: deleteNeedsForce });
      closeDeleteConfirm();
      fetchList();
    } catch (err) {
      const details = getApiErrorDetails(err);
      if (details.code === "ACTIVE_LAB_BOOKINGS") {
        setDeleteNeedsForce(true);
        setDeleteDialogError(
          `${details.message} Deleting does not cancel those bookings at the lab.`
        );
      } else {
        setDeleteDialogError(details.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openStatusChange = useCallback((row: EngagementListItem) => {
    const normalized = (row.status ?? "draft").toLowerCase();
    const current = STATUS_OPTIONS.includes(normalized as (typeof STATUS_OPTIONS)[number])
      ? (normalized as EngagementStatus)
      : "draft";
    setStatusChangeNext(current);
    setStatusChangeError(null);
    setStatusChangeTarget(row);
  }, []);

  const handleStatusChange = async () => {
    if (!statusChangeTarget) return;
    const current = (statusChangeTarget.status ?? "").toLowerCase();
    if (current === statusChangeNext) {
      setStatusChangeTarget(null);
      return;
    }
    setStatusChangeSubmitting(true);
    setStatusChangeError(null);
    try {
      await engagementsApi.updateStatus(statusChangeTarget.engagement_id, statusChangeNext);
      setStatusChangeTarget(null);
      fetchList();
    } catch (err) {
      setStatusChangeError(getApiError(err));
    } finally {
      setStatusChangeSubmitting(false);
    }
  };

  const getOrgName = (id: number) => organizations.find((o) => o.organization_id === id)?.name ?? `#${id}`;

  // Types feed the "All types" filter; previously they only loaded after opening "Manage types".
  useEffect(() => {
    engagementTypesApi
      .list()
      .then((res) => setEngagementTypes(res.data.data ?? []))
      .catch(() => undefined);
  }, []);

  // The list returns organisation IDs only: fetch names for the rows on screen.
  useEffect(() => {
    const ids = new Set(data.map((r) => r.organization_id).filter((id): id is number => Boolean(id)));
    ids.forEach((id) => {
      if (!organizations.some((o) => o.organization_id === id)) void ensureOrgInList(id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const openOrgView = useCallback((organizationId: number) => {
    if (!organizationId) return;
    setOrgViewOpen(true);
    setOrgViewLoading(true);
    setOrgViewError(null);
    setOrgViewData(null);
    organizationsApi
      .get(organizationId)
      .then((res) => {
        setOrgViewData(res.data.data);
        void ensureOrgInList(organizationId);
      })
      .catch((err) => setOrgViewError(getApiError(err)))
      .finally(() => setOrgViewLoading(false));
  }, [ensureOrgInList]);

  const openParticipants = (row: EngagementListItem) => {
    setParticipantsSource({
      kind: "engagement-id",
      engagementId: row.engagement_id,
      name: row.engagement_name ?? row.engagement_code ?? undefined,
    });
  };

  const openOccupiedSlots = (row: EngagementListItem) => {
    if (row.engagement_code) {
      setOccupiedSlotsSource({
        kind: "engagement-code",
        code: row.engagement_code,
        name: row.engagement_name ?? row.engagement_code,
      });
    } else {
      setOccupiedSlotsSource({ kind: "public" });
    }
  };

  const columns: Column<EngagementListItem>[] = useMemo(() => {
    const base: Column<EngagementListItem>[] = [
      { key: "engagement_name", label: "Name", sortable: true, render: (r) => {
        const name = r.engagement_name || r.engagement_code || "—";
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openView(r);
            }}
            className="block max-w-[16rem] truncate text-left text-zinc-900 hover:underline focus:outline-none focus:underline"
            title={name}
          >
            {name}
          </button>
        );
      } },
    ];

    if (listTab === "organizations") {
      base.push({
        key: "organization_id",
        label: "Organisation",
        sortable: true,
        className: "max-w-[10rem] sm:max-w-[12rem]",
        render: (r) => {
          const orgId = r.organization_id;
          if (!orgId) return "—";
          const name = getOrgName(orgId);
          return (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openOrgView(orgId);
              }}
              className="block w-full max-w-[10rem] sm:max-w-[12rem] truncate text-left text-zinc-900 hover:underline focus:outline-none focus:underline"
              title={name}
            >
              {name}
            </button>
          );
        },
        hideOnMobile: true,
      });
    } else {
      base.push({
        key: "participant_count",
        label: "Participants",
        sortable: false,
        render: (r) => r.participant_count ?? 0,
        hideOnMobile: true,
      });
    }

    base.push(
      { key: "start_date", label: "Start", sortable: true, hideOnMobile: true, render: (r) => formatDate(r.start_date) },
      { key: "end_date", label: "End", sortable: true, hideOnTablet: true, render: (r) => formatDate(r.end_date) },
      {
        key: "status",
        label: "Status",
        sortable: true,
        render: (row) => {
          const normalized = (row.status ?? "").toLowerCase();
          const statusStyles: Record<string, string> = {
            draft: "bg-zinc-100 text-zinc-600",
            scheduled: "bg-blue-50 text-blue-700",
            running: "bg-emerald-50 text-emerald-700",
            completed: "bg-zinc-100 text-zinc-500",
            cancelled: "bg-red-50 text-red-600",
          };
          const cls = statusStyles[normalized] ?? "bg-zinc-100 text-zinc-500";
          return (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                openStatusChange(row);
              }}
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls} hover:ring-2 hover:ring-zinc-300 transition-shadow`}
              title={`Status: ${formatEngagementStatusLabel(row.status)} — click to change`}
            >
              {formatEngagementStatusLabel(row.status)}
            </button>
          );
        },
      },
      {
        key: "view_action",
        label: "View",
        sortable: false,
        render: (r) => (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              openView(r);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-200 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <Eye className="w-3.5 h-3.5" />
            View
          </button>
        ),
      },
      {
        key: "edit_action",
        label: "Edit",
        sortable: false,
        render: (r) =>
          mayEditEngagements ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                openEdit(r);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-200 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </button>
          ) : (
            <span className="text-zinc-400">—</span>
          ),
      }
    );

    return base;
  }, [listTab, organizations, openStatusChange, openOrgView, openView, openEdit, mayEditEngagements]);

  const handleSort = (key: string) => {
    setSortDir((d) => (sortKey === key ? (d === "asc" ? "desc" : "asc") : "asc"));
    setSortKey(key);
    setPage(1);
  };

  return (
    <>
      <div className={asModalForEngagementId ? "hidden" : ""}>
        {!asModalForEngagementId && (
          <PageHeaderActions>
            <PermissionGate category="engagements" taskKey="participants" action="edit">
              <HeaderActionButton
                label="Move participants"
                icon={ArrowRightLeft}
                variant="secondary"
                onClick={() => setManageParticipantsOpen(true)}
              />
            </PermissionGate>
            <PermissionGate category="platform_settings" taskKey="engagement_types" action="edit">
              <HeaderActionButton
                label="Engagement types"
                icon={Settings}
                variant="secondary"
                iconOnly
                onClick={() => setTypesModalOpen(true)}
              />
            </PermissionGate>
            <HeaderActionButton
              label="Data completeness"
              icon={Database}
              variant="secondary"
              iconOnly
              onClick={() => setCompletenessSummaryOpen(true)}
            />
            <PermissionGate category="engagements" taskKey="records" action="edit">
              {listTab === "organizations" ? (
                <HeaderActionButton label="New engagement" icon={Plus} onClick={() => void openAdd()} />
              ) : null}
            </PermissionGate>
          </PageHeaderActions>
        )}

      <div className="flex gap-1 mb-5 border-b border-zinc-200">
        <button
          type="button"
          onClick={() => setListTab("organizations")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
            listTab === "organizations"
              ? "border-zinc-900 text-zinc-900"
              : "border-transparent text-zinc-500 hover:text-zinc-700"
          }`}
        >
          Company camps (B2B)
        </button>
        <button
          type="button"
          onClick={() => setListTab("users")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
            listTab === "users"
              ? "border-zinc-900 text-zinc-900"
              : "border-transparent text-zinc-500 hover:text-zinc-700"
          }`}
        >
          Individual bookings (B2C)
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">
          {error}
        </div>
      )}

      <div className="mb-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
          <input
            type="search"
            placeholder="Search by name, code or city"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:border-transparent"
          />
        </div>
        <div className="flex flex-row gap-3 flex-wrap sm:flex-nowrap">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="flex-1 sm:flex-none sm:w-auto px-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
          >
            <option value="">All types</option>
            {engagementTypes
              .filter((t) => t.is_active)
              .map((t) => (
                <option key={t.code} value={t.code}>
                  {t.display_name}
                </option>
              ))}
          </select>
          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="flex-1 sm:flex-none sm:w-auto px-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
          >
            <option value="">All cities</option>
            {cityOptions.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
          <div className="relative flex-1 sm:flex-none sm:w-auto" ref={statusFilterRef}>
            <button
              type="button"
              onClick={() => setStatusFilterOpen((open) => !open)}
              className="w-full sm:w-auto min-w-[10rem] px-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 bg-white flex items-center justify-between gap-2"
            >
              <span className="truncate">{formatStatusFiltersLabel(statusFilters)}</span>
              <ChevronDown className="w-4 h-4 shrink-0 text-zinc-500" />
            </button>
            {statusFilterOpen && (
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-zinc-200 bg-white shadow-lg p-2">
                <button
                  type="button"
                  onClick={() => setStatusFilters([])}
                  className="w-full text-left px-2 py-1.5 text-sm rounded hover:bg-zinc-50 text-zinc-700"
                >
                  All statuses
                </button>
                <div className="my-1 border-t border-zinc-100" />
                {STATUS_OPTIONS.map((status) => {
                  const checked = statusFilters.includes(status);
                  return (
                    <label
                      key={status}
                      className="flex items-center gap-2 px-2 py-1.5 text-sm rounded hover:bg-zinc-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setStatusFilters((prev) =>
                            prev.includes(status)
                              ? prev.filter((value) => value !== status)
                              : [...prev, status]
                          );
                        }}
                        className="rounded border-zinc-300"
                      />
                      <span>{formatEngagementStatusLabel(status)}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
      {debouncedSearch ? (
        <p className="-mt-2 mb-3 text-xs text-zinc-500">
          Searching engagements of every status for “{debouncedSearch}”.
        </p>
      ) : statusFilters.length > 0 && statusFilters.length < STATUS_OPTIONS.length ? (
        <p className="-mt-2 mb-3 text-xs text-zinc-500">
          Showing only {statusFilters.map((s) => formatEngagementStatusLabel(s).toLowerCase()).join(" and ")} engagements.{" "}
          <button
            type="button"
            onClick={() => setStatusFilters([])}
            className="font-medium text-zinc-800 underline underline-offset-2 hover:text-zinc-950"
          >
            Show all, including drafts and past ones
          </button>
        </p>
      ) : null}

      <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={data}
            keyExtractor={(r) => r.engagement_id}
            manageActionPermissions
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={handleSort}
            onView={openView}
            onParticipants={mayEditParticipants ? openParticipants : undefined}
            onOccupiedSlots={openOccupiedSlots}
            onManageChecklists={mayEditChecklists ? (r) => openChecklistModal(r) : undefined}
            onDelete={
              mayEditEngagements
                ? (r) => {
                    setDeleteNeedsForce(false);
                    setDeleteDialogError(null);
                    setDeleteConfirm(r);
                  }
                : undefined
            }
            renderExtraMenuItems={mayEditEngagements ? (row, closeMenu) => (
              <button
                type="button"
                onClick={() => {
                  openStatusChange(row);
                  closeMenu();
                }}
                className="w-full px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-50 flex items-center gap-2"
              >
                <ArrowRightLeft className="w-4 h-4" /> Change status
              </button>
            ) : undefined}
            pagination={{
              page,
              limit,
              total,
              onPageChange: setPage,
            }}
          />
        )}
      </div>
      </div>

      {statusChangeTarget && (
        <Modal
          open={!!statusChangeTarget}
          onClose={() => {
            if (statusChangeSubmitting) return;
            setStatusChangeTarget(null);
            setStatusChangeError(null);
          }}
          title="Change engagement status"
          maxWidthClassName="max-w-md"
        >
          <p className="text-zinc-600 text-sm mb-4">
            Update status for &quot;
            {statusChangeTarget.engagement_name || statusChangeTarget.engagement_code}
            &quot;. Current status:{" "}
            <span className="font-medium text-zinc-800">
              {formatEngagementStatusLabel(statusChangeTarget.status)}
            </span>
            .
          </p>
          <label className="block text-sm font-medium text-zinc-700 mb-1.5" htmlFor="engagement-status-select">
            New status
          </label>
          <select
            id="engagement-status-select"
            value={statusChangeNext}
            onChange={(e) => setStatusChangeNext(e.target.value as EngagementStatus)}
            disabled={statusChangeSubmitting}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-zinc-400 disabled:opacity-50"
          >
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {formatEngagementStatusLabel(status)}
              </option>
            ))}
          </select>
          {statusChangeError ? (
            <p className="mt-3 text-sm text-red-600">{statusChangeError}</p>
          ) : null}
          <div className="flex flex-col-reverse sm:flex-row gap-3 mt-5">
            <button
              type="button"
              onClick={() => void handleStatusChange()}
              disabled={
                statusChangeSubmitting ||
                (statusChangeTarget.status ?? "").toLowerCase() === statusChangeNext
              }
              className="w-full sm:w-auto px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
            >
              {statusChangeSubmitting ? "Saving..." : "Save status"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusChangeTarget(null);
                setStatusChangeError(null);
              }}
              disabled={statusChangeSubmitting}
              className="w-full sm:w-auto px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </Modal>
      )}

      {deleteConfirm && (
        <Modal
          open={!!deleteConfirm}
          onClose={closeDeleteConfirm}
          title="Delete Engagement"
        >
          <p className="text-zinc-600 text-sm mb-2">
            Permanently delete engagement &quot;{deleteConfirm.engagement_name || deleteConfirm.engagement_code}&quot;?
          </p>
          <p className="text-zinc-500 text-xs mb-4">
            This removes the engagement and all data scoped to it: participants, assessment instances,
            questionnaire responses, reports, checklists, and camp crew assignments. User accounts
            are not deleted.
          </p>
          {deleteDialogError && <p className="text-sm text-red-600 mb-4">{deleteDialogError}</p>}
          <div className="flex flex-col-reverse sm:flex-row gap-3">
            <button
              onClick={() => deleteConfirm && handleDelete(deleteConfirm)}
              disabled={submitting}
              className="w-full sm:w-auto px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
            >
              {submitting ? "Deleting..." : deleteNeedsForce ? "Delete anyway" : "Delete"}
            </button>
            <button
              onClick={closeDeleteConfirm}
              className="w-full sm:w-auto px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50"
            >
              Cancel
            </button>
          </div>
        </Modal>
      )}

      {addChecklistPromptOpen && (
        <Modal
          open={addChecklistPromptOpen}
          onClose={() => {
            // Backdrop/X close — treat same as "No": open assistants directly.
            const id = pendingAssistantsEngagementId;
            setAddChecklistPromptOpen(false);
            setAddChecklistPromptEngagementId(null);
            setPendingAssistantsEngagementId(null);
            if (id != null) void navigateToAssistantsTab(id);
          }}
          title="Add a checklist?"
          maxWidthClassName="max-w-md"
        >
          <p className="text-zinc-600 text-sm mb-4">
            Do you want to add a checklist for this engagement?
          </p>
          <div className="flex flex-col-reverse sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => {
                const id = addChecklistPromptEngagementId;
                setAddChecklistPromptOpen(false);
                setAddChecklistPromptEngagementId(null);
                // pendingAssistantsEngagementId intentionally left set here.
                // closeChecklistModal will consume it and open the assistants panel
                // once the user closes the checklist modal.
                if (id != null) void openChecklistForEngagementId(id);
              }}
              disabled={addChecklistPromptBusy || addChecklistPromptEngagementId == null}
              className="w-full sm:w-auto px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-50"
            >
              {addChecklistPromptBusy ? "Opening..." : "Yes"}
            </button>
            <button
              type="button"
              onClick={() => {
                // "No" — skip checklist and open the Onboarding Assistants panel directly.
                const id = pendingAssistantsEngagementId;
                setAddChecklistPromptOpen(false);
                setAddChecklistPromptEngagementId(null);
                setPendingAssistantsEngagementId(null);
                if (id != null) void navigateToAssistantsTab(id);
              }}
              disabled={addChecklistPromptBusy}
              className="w-full sm:w-auto px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50"
            >
              No
            </button>
          </div>
        </Modal>
      )}

      {participantsSource && (
        <ParticipantsModal
          open={!!participantsSource}
          onClose={() => setParticipantsSource(null)}
          source={participantsSource}
        />
      )}

      {occupiedSlotsSource && (
        <OccupiedSlotsModal
          open={!!occupiedSlotsSource}
          onClose={() => setOccupiedSlotsSource(null)}
          source={occupiedSlotsSource}
        />
      )}

      <EngagementChecklistModal
        open={checklistModalOpen}
        onClose={closeChecklistModal}
        engagement={checklistEngagement}
        onChanged={() => void fetchList()}
      />

      <ManageEngagementParticipantsModal
        open={manageParticipantsOpen}
        onClose={() => setManageParticipantsOpen(false)}
        onChanged={() => void fetchList()}
      />

      <EngagementDataCompletenessSummaryModal
        open={completenessSummaryOpen}
        onClose={() => setCompletenessSummaryOpen(false)}
        tabLabel={listTab === "organizations" ? "Organizations" : "Users"}
        filters={{
          audience: listTab === "organizations" ? "b2b" : "b2c",
          search: search.trim() || undefined,
          engagement_type: typeFilter || undefined,
          city: cityFilter || undefined,
        }}
        onViewEngagement={(engagementId) => {
          setCompletenessSummaryOpen(false);
          void engagementsApi.get(engagementId).then((res) => {
            const code = (res.data.data.engagement_code ?? "").trim();
            if (code) navigate(`/engagements/${encodeURIComponent(code)}`);
          }).catch((err) => setError(getApiError(err)));
        }}
      />

      <EngagementTypesModal
        open={typesModalOpen}
        onClose={() => {
          setTypesModalOpen(false);
          engagementTypesApi
            .list()
            .then((res) => setEngagementTypes(res.data.data ?? []))
            .catch(() => {});
        }}
      />

      <Modal
        open={orgViewOpen}
        onClose={() => {
          setOrgViewOpen(false);
          setOrgViewData(null);
          setOrgViewError(null);
        }}
        title="View Organisation"
        maxWidthClassName="max-w-xl"
      >
        {orgViewLoading ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
          </div>
        ) : orgViewError ? (
          <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{orgViewError}</div>
        ) : orgViewData ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-zinc-500">Name:</span> {orgViewData.name ?? "—"}
            </div>
            <div>
              <span className="text-zinc-500">Type:</span> {orgViewData.organization_type ?? "—"}
            </div>
            <div>
              <span className="text-zinc-500">Industry:</span> {orgViewData.industry ?? "—"}
            </div>
            <div>
              <span className="text-zinc-500">Website:</span>{" "}
              {orgViewData.website_url ? (
                <a
                  href={orgViewData.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-zinc-900 underline break-all"
                >
                  {orgViewData.website_url}
                </a>
              ) : (
                "—"
              )}
            </div>
            <div className="md:col-span-2">
              <span className="text-zinc-500">Departments:</span>{" "}
              {(orgViewData.departments ?? []).length > 0 ? (
                <span className="inline-flex flex-wrap gap-1.5 mt-1">
                  {(orgViewData.departments ?? []).map((d) => (
                    <span
                      key={d.slug}
                      className="inline-flex items-center px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 text-xs"
                    >
                      {d.department}
                    </span>
                  ))}
                </span>
              ) : (
                "—"
              )}
            </div>
            <div className="md:col-span-2">
              <span className="text-zinc-500">Address:</span> {orgViewData.address ?? "—"}
            </div>
            <div>
              <span className="text-zinc-500">Pin Code:</span> {orgViewData.pin_code ?? "—"}
            </div>
            <div>
              <span className="text-zinc-500">City:</span> {orgViewData.city ?? "—"}
            </div>
            <div>
              <span className="text-zinc-500">State:</span> {orgViewData.state ?? "—"}
            </div>
            <div>
              <span className="text-zinc-500">Country:</span> {orgViewData.country ?? "—"}
            </div>
            <div>
              <span className="text-zinc-500">Status:</span> {orgViewData.status ?? "—"}
            </div>
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No organisation details available.</p>
        )}
      </Modal>

    </>
  );
}

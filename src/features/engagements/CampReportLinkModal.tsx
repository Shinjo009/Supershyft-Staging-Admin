import { useEffect, useMemo, useState } from "react";
import { FileText, Link2, Loader2 } from "lucide-react";
import {
  engagementsApi,
  getApiError,
  organizationsApi,
  type CampListItem,
  type Engagement,
} from "../../lib/api";
import { fetchAllPages } from "../../lib/fetchAllPages";
import { Modal } from "../../shared/ui/Modal";
import { CampReportInitMenu } from "../../shared/ui/CampReportInitMenu";
import { Callout, confirmDialog, toast } from "../../shared/ui/feedback";
import { EntityLink, entityPath } from "../../shared/ui/links";
import { pickCampReportCandidates, type CampReportCandidate } from "./campReportCandidates";

function formatDay(value: string): string {
  const d = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

type Props = {
  open: boolean;
  onClose: () => void;
  engagement: Engagement;
  /** Whether this engagement's own camp already has a report. */
  ownReportReady: boolean;
  onChanged: () => void;
};

export function CampReportLinkModal({ open, onClose, engagement, ownReportReady, onChanged }: Props) {
  const [camps, setCamps] = useState<CampListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linking, setLinking] = useState<number | null>(null);
  const [initOpen, setInitOpen] = useState(false);
  const orgId = engagement.organization_id ?? null;
  const ownCampNo = engagement.camp_no ?? null;
  const startDate = String(engagement.start_date ?? "");

  useEffect(() => {
    if (!open || !orgId) return;
    let cancelled = false;
    fetchAllPages((page, limit) =>
      organizationsApi
        .listCampsByOrganization(orgId, { page, limit, initialized_only: false })
        .then((r) => ({ data: r.data })),
    )
      .then((rows) => !cancelled && setCamps(rows))
      .catch((err) => {
        if (cancelled) return;
        setError(getApiError(err));
        setCamps([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, orgId]);

  const candidates = useMemo(
    () => (camps && startDate ? pickCampReportCandidates(camps, ownCampNo, startDate) : []),
    [camps, ownCampNo, startDate],
  );

  const joinCamp = async (camp: CampReportCandidate) => {
    const ok = await confirmDialog({
      title: `Add this engagement to “${camp.camp_name}”?`,
      message:
        "It will share that camp's report, so its participants show up there. The camp number changes from " +
        `${ownCampNo ?? "—"} to ${camp.camp_no}. You can change it back from the camp page.`,
      confirmLabel: "Add to this camp",
    });
    if (!ok) return;
    setLinking(camp.camp_no);
    setError(null);
    try {
      await engagementsApi.update(engagement.engagement_id, {
        engagement_code: engagement.engagement_code ?? undefined,
        engagement_type: engagement.engagement_type,
        start_date: String(engagement.start_date),
        end_date: String(engagement.end_date),
        slot_duration: Number(engagement.slot_duration),
        camp_no: camp.camp_no,
      } as Parameters<typeof engagementsApi.update>[1]);
      toast.success({
        title: "Linked to the camp report",
        description: `${engagement.engagement_name || engagement.engagement_code} now reports with ${camp.camp_name}.`,
        actions: [{ label: "Open camp", to: entityPath.camp(camp.camp_no) }],
      });
      onChanged();
      onClose();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLinking(null);
    }
  };

  return (
    <>
      <Modal open={open && !initOpen} onClose={onClose} title="Camp report" maxWidthClassName="max-w-2xl">
        <div className="space-y-4 text-sm">
          <p className="text-zinc-600">
            A camp report sums up results for everyone in a camp. Engagements with the same camp number share
            one report.
          </p>
          {ownReportReady ? (
            <Callout tone="success" title="This camp already has a report">
              <EntityLink to={ownCampNo != null ? `${entityPath.camp(ownCampNo)}/reports` : null}>
                Open the reports
              </EntityLink>
            </Callout>
          ) : null}
          {error ? <Callout tone="danger">{error}</Callout> : null}

          <section className="space-y-2">
            <h3 className="font-medium text-zinc-900">Part of an existing camp?</h3>
            <p className="text-xs text-zinc-500">
              Same organisation, with a report already set up — within 2 months of this engagement, or the
              same year.
            </p>
            {camps == null ? (
              <div className="flex items-center gap-2 text-zinc-500 py-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Looking for matching camps…
              </div>
            ) : candidates.length === 0 ? (
              <p className="text-zinc-500 py-1">No matching camps with a report.</p>
            ) : (
              <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
                {candidates.map((c) => (
                  <li key={c.camp_no} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-900 truncate">
                        <EntityLink to={entityPath.camp(c.camp_no)}>{c.camp_name || `Camp ${c.camp_no}`}</EntityLink>
                      </div>
                      <div className="text-xs text-zinc-500">
                        Starts {c.start_date ? formatDay(c.start_date) : "—"} ·{" "}
                        {c.engagement_ids.length} engagement{c.engagement_ids.length === 1 ? "" : "s"} ·{" "}
                        {c.near ? `${c.gapDays} days apart` : "same year"}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={linking != null}
                      onClick={() => void joinCamp(c)}
                      className="inline-flex items-center gap-1.5 shrink-0 px-3 py-1.5 rounded-lg border border-zinc-300 text-xs font-medium hover:bg-zinc-50 disabled:opacity-50"
                    >
                      {linking === c.camp_no ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      Add to this camp
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {!ownReportReady && ownCampNo != null ? (
            <section className="space-y-2 border-t border-zinc-100 pt-4">
              <h3 className="font-medium text-zinc-900">A camp of its own?</h3>
              <p className="text-xs text-zinc-500">Start a new report for camp {ownCampNo}.</p>
              <button
                type="button"
                onClick={() => setInitOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 text-white text-sm hover:bg-zinc-800"
              >
                <FileText className="w-4 h-4" /> Start a camp report
              </button>
            </section>
          ) : null}
        </div>
      </Modal>
      {ownCampNo != null ? (
        <CampReportInitMenu
          campNo={ownCampNo}
          open={initOpen}
          hideTrigger
          onClose={() => setInitOpen(false)}
          onFeedback={(message, isError) => (isError ? toast.error(message) : toast.success(message))}
          onInitialized={() => {
            setInitOpen(false);
            onChanged();
            onClose();
          }}
        />
      ) : null}
    </>
  );
}

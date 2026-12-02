import { act, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandDashboard } from "./CommandDashboard";
import { registerDashboardRefresh } from "../dashboardRefreshRegistry";

const overviewSummaryMock = vi.fn();
const serverHealthCurrentMock = vi.fn();

vi.mock("../../../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/api")>();
  return {
    ...actual,
    getApiError: (err: unknown) => String(err),
    commandDashboardApi: {
      ...actual.commandDashboardApi,
      overviewSummary: (...args: unknown[]) => overviewSummaryMock(...args),
    },
    serverHealthApi: {
      ...actual.serverHealthApi,
      current: (...args: unknown[]) => serverHealthCurrentMock(...args),
    },
  };
});

function summaryPayload() {
  return {
    data: {
      data: {
        notification_health: { sent: 1, failed: 0, pending: 0, total: 1 },
        people_registered: { total: 2 },
        tests_completed: { total: 0, b2b: 0, b2c: 0 },
        questionnaire_done: { total: 0, b2b: 0, b2c: 0 },
        blood_report_generated: { total: 0, b2b: 0, b2c: 0 },
        bioai_report_generated: { total: 0, b2b: 0, b2c: 0 },
        consultation_done: { total: 0, b2b: 0, b2c: 0 },
        open_engagements: { total: 0, b2b: 0, b2c: 0 },
        tickets: { open: 0, solved: 0, total: 0 },
        action_center: {
          upcoming_collections: 0,
          overdue_collections: 0,
          questionnaire_pending: 0,
          blood_reports_pending: 0,
          bio_ai_pending: 0,
          consultation_pending: 0,
        },
      },
      meta: { period: "this_week", cached: false, generated_at: "2026-01-01T00:00:00Z" },
    },
  };
}

describe("CommandDashboard Overview fetch", () => {
  beforeEach(() => {
    overviewSummaryMock.mockReset();
    serverHealthCurrentMock.mockReset();
    overviewSummaryMock.mockResolvedValue(summaryPayload());
    serverHealthCurrentMock.mockResolvedValue({
      data: { data: { latest_metrics: null, run: null } },
    });
    registerDashboardRefresh(null);
  });

  afterEach(() => {
    registerDashboardRefresh(null);
  });

  it("makes exactly one overviewSummary call on Overview mount", async () => {
    render(
      <MemoryRouter initialEntries={["/?tab=overview"]}>
        <CommandDashboard />
      </MemoryRouter>
    );
    await waitFor(() => expect(overviewSummaryMock).toHaveBeenCalledTimes(1));
    expect(overviewSummaryMock.mock.calls[0][0]).toMatchObject({ period: "this_week" });
  });

  it("aborts in-flight request on unmount and does not set load error", async () => {
    let rejectRequest: ((err: unknown) => void) | null = null;
    overviewSummaryMock.mockImplementation(
      (_params: unknown, config?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          rejectRequest = reject;
          config?.signal?.addEventListener("abort", () => {
            const err = new Error("canceled");
            (err as { code?: string; name?: string }).code = "ERR_CANCELED";
            (err as { name?: string }).name = "CanceledError";
            reject(err);
          });
        })
    );

    const { unmount, queryByText } = render(
      <MemoryRouter initialEntries={["/?tab=overview"]}>
        <CommandDashboard />
      </MemoryRouter>
    );

    await waitFor(() => expect(overviewSummaryMock).toHaveBeenCalled());
    unmount();
    await act(async () => {
      rejectRequest?.({ code: "ERR_CANCELED", name: "CanceledError" });
    });
    expect(queryByText(/canceled|failed|error/i)).toBeNull();
  });

  it("passes an AbortSignal and aborts it when the Overview effect cleans up", async () => {
    const signals: AbortSignal[] = [];
    overviewSummaryMock.mockImplementation(
      (_params: unknown, config?: { signal?: AbortSignal }) => {
        if (config?.signal) signals.push(config.signal);
        return new Promise(() => {
          /* never resolve */
        });
      }
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={["/?tab=overview"]}>
        <CommandDashboard />
      </MemoryRouter>
    );
    await waitFor(() => expect(signals.length).toBe(1));
    unmount();
    expect(signals[0]?.aborted).toBe(true);
  });

  it("Refresh aborts the prior in-flight summary and passes a new AbortSignal", async () => {
    const { runDashboardRefresh } = await import("../dashboardRefreshRegistry");
    const signals: AbortSignal[] = [];
    overviewSummaryMock.mockImplementation(
      (params?: { refresh?: boolean }, config?: { signal?: AbortSignal }) => {
        if (config?.signal) signals.push(config.signal);
        if (params?.refresh) {
          return Promise.resolve(summaryPayload());
        }
        return new Promise(() => {
          /* hang first load so Refresh can abort it */
        });
      }
    );

    render(
      <MemoryRouter initialEntries={["/?tab=overview"]}>
        <CommandDashboard />
      </MemoryRouter>
    );
    await waitFor(() => expect(signals.length).toBe(1));

    await act(async () => {
      runDashboardRefresh();
    });

    await waitFor(() => expect(signals.length).toBe(2));
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    expect(overviewSummaryMock.mock.calls.some((c) => c[0]?.refresh === true)).toBe(
      true
    );
  });
});

import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthContext";
import { clearEmployeeMeCache, setEmployeeMeCache } from "../lib/employeeMeCache";

const meMock = vi.fn();
const hasAccessTokenMock = vi.fn();
const getAccessTokenMock = vi.fn();
const getAuthKindMock = vi.fn();
const getProfileMock = vi.fn();
const setProfileMock = vi.fn();
const clearTokensMock = vi.fn();

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return {
    ...actual,
    employeesAuthApi: {
      ...actual.employeesAuthApi,
      me: (...args: unknown[]) => meMock(...args),
    },
  };
});

vi.mock("../lib/authStorage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/authStorage")>();
  return {
    ...actual,
    authStorage: {
      ...actual.authStorage,
      hasAccessToken: () => hasAccessTokenMock(),
      getAccessToken: () => getAccessTokenMock(),
      getAuthKind: () => getAuthKindMock(),
      getProfile: () => getProfileMock(),
      setProfile: (...args: unknown[]) => setProfileMock(...args),
      clearTokens: () => clearTokensMock(),
      setTokens: vi.fn(),
      getRefreshToken: () => null,
    },
  };
});

function Probe({ onReady }: { onReady: (api: ReturnType<typeof useAuth>) => void }) {
  const api = useAuth();
  onReady(api);
  return null;
}

describe("AuthContext employee me cache", () => {
  beforeEach(() => {
    clearEmployeeMeCache();
    sessionStorage.clear();
    meMock.mockReset();
    hasAccessTokenMock.mockReturnValue(true);
    getAccessTokenMock.mockReturnValue("access-token-1");
    getAuthKindMock.mockReturnValue("employee");
    getProfileMock.mockReturnValue({
      authKind: "employee",
      name: "Ada",
      role: "admin",
      employeeId: 11,
      partnerId: null,
      permissions: null,
      pendingTaskCount: null,
    });
    setProfileMock.mockReset();
    clearTokensMock.mockReset();
    meMock.mockResolvedValue({
      data: {
        data: {
          employee_id: 11,
          name: "Ada",
          role: "admin",
          permissions: { categories: {} },
          pending_task_count: 1,
        },
      },
    });
  });

  it("does not call /employees/auth/me twice within 5 minutes", async () => {
    setEmployeeMeCache("access-token-1", {
      employee_id: 11,
      name: "Ada",
      role: "admin",
      permissions: null,
      pending_task_count: 0,
    });

    let api: ReturnType<typeof useAuth> | null = null;
    render(
      <AuthProvider>
        <Probe
          onReady={(v) => {
            api = v;
          }}
        />
      </AuthProvider>
    );

    await waitFor(() => expect(api).not.toBeNull());
    expect(meMock).not.toHaveBeenCalled();

    await act(async () => {
      await api!.refreshProfile();
    });
    expect(meMock).not.toHaveBeenCalled();
  });

  it("calls /employees/auth/me again after cache clear (logout/login path)", async () => {
    setEmployeeMeCache("access-token-1", {
      employee_id: 11,
      name: "Ada",
      role: "admin",
      permissions: null,
      pending_task_count: 0,
    });

    let api: ReturnType<typeof useAuth> | null = null;
    render(
      <AuthProvider>
        <Probe
          onReady={(v) => {
            api = v;
          }}
        />
      </AuthProvider>
    );
    await waitFor(() => expect(api).not.toBeNull());
    expect(meMock).not.toHaveBeenCalled();

    clearEmployeeMeCache();
    await act(async () => {
      await api!.refreshProfile({ force: true });
    });
    expect(meMock).toHaveBeenCalledTimes(1);
  });
});

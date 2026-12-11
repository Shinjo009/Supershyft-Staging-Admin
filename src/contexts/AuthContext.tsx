import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  employeesAuthApi,
  partnersAuthApi,
  staffAuthApi,
  PERMISSIONS_STALE_EVENT,
  type StaffEligibleRole,
  type StaffLoginSelection,
} from "../lib/api";
import {
  authStorage,
  type AuthKind,
  type AuthSessionProfile,
  type SessionRole,
} from "../lib/authStorage";
import {
  clearEmployeeMeCache,
  getFreshEmployeeMe,
  setEmployeeMeCache,
} from "../lib/employeeMeCache";
import type { EmployeeRole } from "../auth/permissions";

interface AuthState {
  isAuthenticated: boolean;
  authKind: AuthKind | null;
  displayName: string | null;
  employeeId: number | null;
  partnerId: number | null;
  employeeRole: SessionRole | null;
  /** Permissions envelope for inferior_admin (same shape as legacy users/me employee.permissions). */
  permissions: unknown;
  pendingTaskCount: number | null;
  isLoading: boolean;
}

interface AuthContextValue extends AuthState {
  /** @deprecated Use displayName — kept for layout compatibility */
  userId: number | null;
  /** Synthetic profile for PermissionContext / layouts */
  userProfile: {
    first_name?: string | null;
    last_name?: string | null;
    employee?: {
      employee_id: number;
      role: EmployeeRole;
      permissions?: unknown;
    } | null;
  } | null;
  login: (
    phone: string,
    otp: string,
    selection: StaffLoginSelection
  ) => Promise<SessionRole | null>;
  logout: () => Promise<void>;
  refreshProfile: (opts?: { force?: boolean }) => Promise<void>;
  discoverEligibleRoles: (phone: string) => Promise<StaffEligibleRole[]>;
  sendOtp: (
    phone: string,
    selection: StaffLoginSelection
  ) => Promise<{ session_id: number }>;
  resendOtp: (
    phone: string,
    selection: StaffLoginSelection
  ) => Promise<{ session_id: number }>;
  error: string | null;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function profileToState(profile: AuthSessionProfile): Pick<
  AuthState,
  "authKind" | "displayName" | "employeeId" | "partnerId" | "employeeRole" | "permissions" | "pendingTaskCount"
> {
  return {
    authKind: profile.authKind,
    displayName: profile.name || null,
    employeeId: profile.employeeId ?? null,
    partnerId: profile.partnerId ?? null,
    employeeRole: profile.role,
    permissions: profile.permissions ?? null,
    pendingTaskCount: profile.pendingTaskCount ?? null,
  };
}

function buildUserProfile(
  state: Pick<AuthState, "authKind" | "displayName" | "employeeId" | "employeeRole" | "permissions">
): AuthContextValue["userProfile"] {
  const name = state.displayName ?? "";
  const parts = name.trim().split(/\s+/);
  const first_name = parts[0] || null;
  const last_name = parts.length > 1 ? parts.slice(1).join(" ") : null;
  if (state.authKind !== "employee" || !state.employeeId) {
    return { first_name, last_name, employee: null };
  }
  return {
    first_name,
    last_name,
    employee: {
      employee_id: state.employeeId,
      role: state.employeeRole as EmployeeRole,
      permissions: state.permissions,
    },
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(() => {
    const hasAccessToken = authStorage.hasAccessToken();
    const stored = authStorage.getProfile();
    if (hasAccessToken && stored) {
      return {
        isAuthenticated: true,
        ...profileToState(stored),
        isLoading: false,
      };
    }
    return {
      isAuthenticated: hasAccessToken,
      authKind: authStorage.getAuthKind(),
      displayName: null,
      employeeId: null,
      partnerId: null,
      employeeRole: null,
      permissions: null,
      pendingTaskCount: null,
      isLoading: hasAccessToken,
    };
  });
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const discoverEligibleRoles = useCallback(async (phone: string) => {
    setError(null);
    return staffAuthApi.discoverEligibleRoles(phone);
  }, []);

  const sendOtp = useCallback(async (phone: string, selection: StaffLoginSelection) => {
    setError(null);
    return staffAuthApi.sendOtp(phone, selection);
  }, []);

  const resendOtp = useCallback(async (phone: string, selection: StaffLoginSelection) => {
    setError(null);
    return staffAuthApi.resendOtp(phone, selection);
  }, []);

  const applyEmployeeProfile = useCallback((profile: AuthSessionProfile) => {
    authStorage.setProfile(profile);
    const nextPermissions = JSON.stringify(profile.permissions ?? null);
    setState((prev) => {
      if (
        prev.isAuthenticated &&
        !prev.isLoading &&
        prev.authKind === "employee" &&
        prev.displayName === profile.name &&
        prev.employeeId === profile.employeeId &&
        prev.employeeRole === profile.role &&
        prev.pendingTaskCount === profile.pendingTaskCount &&
        JSON.stringify(prev.permissions ?? null) === nextPermissions
      ) {
        return prev;
      }
      return {
        isAuthenticated: true,
        ...profileToState(profile),
        isLoading: false,
      };
    });
  }, []);

  const login = useCallback(async (phone: string, otp: string, selection: StaffLoginSelection) => {
    setError(null);
    clearEmployeeMeCache();
    const result = await staffAuthApi.verifyOtp(phone, otp, selection);
    const tokens = result.data.tokens;
    authStorage.setTokens(tokens.access_token, tokens.refresh_token);

    let profile: AuthSessionProfile;
    if (result.authKind === "employee") {
      profile = {
        authKind: "employee",
        name: result.data.name,
        role: result.data.role,
        employeeId: result.data.employee_id,
        partnerId: null,
        permissions: result.data.permissions,
        pendingTaskCount: null,
      };
      try {
        const res = await employeesAuthApi.me();
        const data = res.data.data;
        profile = {
          authKind: "employee",
          name: data.name,
          role: data.role,
          employeeId: data.employee_id,
          partnerId: null,
          permissions: data.permissions,
          pendingTaskCount:
            typeof data.pending_task_count === "number" ? data.pending_task_count : null,
        };
        setEmployeeMeCache(tokens.access_token, {
          employee_id: data.employee_id,
          name: data.name,
          role: data.role,
          permissions: data.permissions,
          pending_task_count: profile.pendingTaskCount ?? null,
        });
      } catch {
        // Keep verifyOtp profile if me fails.
      }
    } else {
      profile = {
        authKind: "partner",
        name: result.data.name,
        role: result.data.role,
        employeeId: null,
        partnerId: result.data.partner_id,
        permissions: null,
      };
    }
    authStorage.setProfile(profile);

    const next = profileToState(profile);
    setState({
      isAuthenticated: true,
      ...next,
      isLoading: false,
    });
    return profile.role;
  }, []);

  const logout = useCallback(async () => {
    const refresh = authStorage.getRefreshToken();
    const kind = authStorage.getAuthKind();
    if (refresh) {
      try {
        await staffAuthApi.logout(refresh, kind);
      } catch {
        // ignore
      }
    }
    clearEmployeeMeCache();
    authStorage.clearTokens();
    setState({
      isAuthenticated: false,
      authKind: null,
      displayName: null,
      employeeId: null,
      partnerId: null,
      employeeRole: null,
      permissions: null,
      pendingTaskCount: null,
      isLoading: false,
    });
  }, []);

  const refreshProfile = useCallback(async (opts?: { force?: boolean }) => {
    if (!authStorage.hasAccessToken()) return;
    const kind = authStorage.getAuthKind() ?? authStorage.getProfile()?.authKind;
    if (kind === "partner") {
      const res = await partnersAuthApi.me();
      const data = res.data.data;
      const profile: AuthSessionProfile = {
        authKind: "partner",
        name: data.name,
        role: data.role,
        employeeId: null,
        partnerId: data.partner_id,
        permissions: null,
        pendingTaskCount: null,
      };
      authStorage.setProfile(profile);
      setState((prev) => {
        if (
          prev.isAuthenticated &&
          !prev.isLoading &&
          prev.authKind === "partner" &&
          prev.displayName === profile.name &&
          prev.partnerId === profile.partnerId &&
          prev.employeeRole === profile.role
        ) {
          return prev;
        }
        return {
          isAuthenticated: true,
          ...profileToState(profile),
          isLoading: false,
        };
      });
      return;
    }
    if (kind === "employee") {
      const token = authStorage.getAccessToken();
      if (!token) return;

      const applyFromMePayload = (data: {
        employee_id: number;
        name: string;
        role: string;
        permissions?: unknown;
        pending_task_count?: number | null;
      }) => {
        const profile: AuthSessionProfile = {
          authKind: "employee",
          name: data.name,
          role: data.role as SessionRole,
          employeeId: data.employee_id,
          partnerId: null,
          permissions: data.permissions,
          pendingTaskCount:
            typeof data.pending_task_count === "number" ? data.pending_task_count : null,
        };
        setEmployeeMeCache(token, {
          employee_id: data.employee_id,
          name: data.name,
          role: data.role,
          permissions: data.permissions,
          pending_task_count: profile.pendingTaskCount ?? null,
        });
        applyEmployeeProfile(profile);
      };

      if (!opts?.force) {
        const cached = getFreshEmployeeMe(token);
        if (cached) {
          applyEmployeeProfile({
            authKind: "employee",
            name: cached.name,
            role: cached.role as SessionRole,
            employeeId: cached.employee_id,
            partnerId: null,
            permissions: cached.permissions,
            pendingTaskCount: cached.pending_task_count,
          });
          // Stale-while-revalidate: render from cache, refresh permissions in background.
          void employeesAuthApi
            .me()
            .then((res) => {
              if (authStorage.getAccessToken() !== token) return;
              applyFromMePayload(res.data.data);
            })
            .catch(() => {
              // Keep cached profile if background revalidate fails.
            });
          return;
        }
      }

      const res = await employeesAuthApi.me();
      applyFromMePayload(res.data.data);
      return;
    }
    clearEmployeeMeCache();
    authStorage.clearTokens();
    setState({
      isAuthenticated: false,
      authKind: null,
      displayName: null,
      employeeId: null,
      partnerId: null,
      employeeRole: null,
      permissions: null,
      pendingTaskCount: null,
      isLoading: false,
    });
  }, [applyEmployeeProfile]);

  useEffect(() => {
    const token = authStorage.getAccessToken();
    if (!token) {
      return;
    }

    const loadProfile = async () => {
      try {
        await refreshProfile();
      } catch {
        clearEmployeeMeCache();
        authStorage.clearTokens();
        setState({
          isAuthenticated: false,
          authKind: null,
          displayName: null,
          employeeId: null,
          partnerId: null,
          employeeRole: null,
          permissions: null,
          pendingTaskCount: null,
          isLoading: false,
        });
      }
    };

    loadProfile();
  }, [refreshProfile]);

  useEffect(() => {
    let refreshing = false;
    const handlePermissionsStale = () => {
      if (refreshing) return;
      refreshing = true;
      clearEmployeeMeCache();
      void refreshProfile({ force: true }).finally(() => {
        refreshing = false;
      });
    };
    window.addEventListener(PERMISSIONS_STALE_EVENT, handlePermissionsStale);
    return () => window.removeEventListener(PERMISSIONS_STALE_EVENT, handlePermissionsStale);
  }, [refreshProfile]);

  const value: AuthContextValue = {
    ...state,
    userId: state.employeeId ?? state.partnerId,
    userProfile: buildUserProfile(state),
    login,
    logout,
    refreshProfile,
    discoverEligibleRoles,
    sendOtp,
    resendOtp,
    error,
    clearError,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// This module intentionally co-locates the provider and its matching hook.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

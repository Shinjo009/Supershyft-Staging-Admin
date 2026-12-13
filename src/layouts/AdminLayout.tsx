import { useEffect, useMemo, useRef, useState } from "react";
import { Outlet, NavLink, useNavigate, useLocation, Link } from "react-router-dom";
import { ArrowLeft, Menu, LogOut, X, Inbox, RefreshCw, Search, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { usePermissions } from "../contexts/PermissionContext";
import { PageHeaderActionsProvider, usePageHeaderChrome } from "./PageHeaderActions";
import type { PermissionCategory } from "../auth/permissions";
import { runDashboardRefresh } from "../features/dashboard/dashboardRefreshRegistry";
import {
  adminNavGroups,
  authorNav,
  isNavItemActive,
  orgManagerNav,
  quickActions,
  type NavGroup,
  type NavItem,
} from "./navConfig";
import { CommandPalette, type PaletteEntry } from "./CommandPalette";
import { Tooltip } from "../shared/ui/feedback";

const SIDEBAR_KEY = "admin.sidebarCollapsed";

function pageTitleForPath(pathname: string): string {
  const exact: Record<string, string> = {
    "/": "Dashboard",
    "/users": "Users",
    "/experts": "Experts",
    "/organisations": "Organisations",
    "/engagements": "Engagements",
    "/engagements/console": "Engagement Console",
    "/support": "Support Tickets",
    "/server": "Server",
    "/integration-logs": "Integration logs",
    "/settings": "Settings",
    "/employees": "Employees",
    "/partners": "Partners",
    "/blog": "Blog Dashboard",
    "/blog/editor": "Write post",
    "/my-tasks": "My Tasks",
    "/assessments/packages": "Assessments",
    "/diagnostics/packages": "Diagnostics",
    "/discounts": "Discounts",
    "/payments/bookings": "Payments",
    "/checklists": "Checklist Templates",
    "/library/health-metrics": "Health Metrics",
    "/notifications/notifications": "Notifications",
    "/superclub": "Super Club",
  };
  if (exact[pathname]) return exact[pathname];

  if (pathname.startsWith("/users/")) return "Users";
  if (pathname.startsWith("/experts/")) return "Experts";
  if (pathname.startsWith("/organisations/")) return "Organisations";
  if (pathname.startsWith("/engagements/")) return "Engagements";
  if (pathname.startsWith("/assessments/")) return "Assessments";
  if (pathname.startsWith("/diagnostics/")) return "Diagnostics";
  if (pathname.startsWith("/payments/")) return "Payments";
  if (pathname.startsWith("/notifications/")) return "Notifications";
  if (pathname.startsWith("/superclub")) return "Super Club";
  if (pathname.startsWith("/checklists/")) return "Checklist templates";
  if (pathname.startsWith("/library/")) return "Health Metrics";
  if (pathname.startsWith("/server")) return "Server";
  if (pathname.startsWith("/integration-logs")) return "Integration logs";
  if (pathname.startsWith("/settings")) return "Settings";
  if (pathname.startsWith("/support")) return "Support Tickets";
  if (pathname.startsWith("/employees")) return "Employees";
  if (pathname.startsWith("/partners")) return "Partners";
  if (pathname.startsWith("/blog/view")) return "View post";
  if (pathname.startsWith("/blog/editor")) return "Write post";
  if (pathname.startsWith("/blog")) return "Blog Dashboard";
  if (pathname.startsWith("/discounts")) return "Discounts";
  if (pathname.startsWith("/checklists")) return "Checklist Templates";
  return "Admin";
}

export function AdminLayout() {
  return (
    <PageHeaderActionsProvider>
      <AdminLayoutView />
    </PageHeaderActionsProvider>
  );
}

function AdminLayoutView() {
  const { headerRef, titleRef, rightRef, setSlot, pageTitleOverride } = usePageHeaderChrome();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem(SIDEBAR_KEY) === "1",
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { logout, userProfile, userId, displayName, employeeRole, pendingTaskCount } = useAuth();
  const { canView } = usePermissions();
  const navigate = useNavigate();
  const location = useLocation();
  const pendingBadgeCount =
    employeeRole === "organization_manager" ? null : pendingTaskCount;
  const isOrgManager = employeeRole === "organization_manager";
  const isAuthor = employeeRole === "author";

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? "1" : "0");
  }, [sidebarCollapsed]);

  const navGroups: NavGroup[] = useMemo(() => {
    if (isAuthor) return [{ id: "author", label: null, items: authorNav }];
    if (isOrgManager) return [{ id: "org", label: null, items: orgManagerNav }];
    return adminNavGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => i.category === null || canView(i.category as PermissionCategory)),
      }))
      .filter((g) => g.items.length > 0);
  }, [isAuthor, isOrgManager, canView]);

  const paletteEntries: PaletteEntry[] = useMemo(() => {
    const pages = navGroups.flatMap((g) =>
      g.items.map((i) => ({
        id: `page:${i.to}`,
        label: i.label,
        hint: i.hint,
        to: i.to,
        icon: i.icon,
        group: "Go to",
        keywords: i.keywords,
      })),
    );
    const actions =
      isAuthor || isOrgManager
        ? []
        : quickActions
            .filter((a) => a.category === null || canView(a.category as PermissionCategory))
            .map((a) => ({ id: a.id, label: a.label, hint: a.hint, to: a.to, icon: a.icon, group: "Do", keywords: a.keywords }));
    return [...actions, ...pages];
  }, [navGroups, isAuthor, isOrgManager, canView]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pageTitle = useMemo(
    () => pageTitleOverride?.title ?? pageTitleForPath(location.pathname),
    [location.pathname, pageTitleOverride?.title],
  );
  const pageSubtitle = pageTitleOverride?.subtitle;
  const pageBackTo = pageTitleOverride?.backTo;
  const isDashboard = location.pathname === "/";
  const isSettings = location.pathname.startsWith("/settings");
  const isBlogWriter = location.pathname.startsWith("/blog/editor");

  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const profileLabel = String(
    displayName ||
      (userProfile?.first_name || userProfile?.last_name
        ? `${userProfile?.first_name ?? ""} ${userProfile?.last_name ?? ""}`.trim()
        : userId ?? "Account"),
  );
  const profileInitials = profileLabel
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "A";

  useEffect(() => {
    if (!profileOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (!profileRef.current?.contains(event.target as Node)) setProfileOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [profileOpen]);

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    navigate("/login", { replace: true });
  };

  const closeMobileMenu = () => setMobileMenuOpen(false);
  const toggleMobileMenu = () => setMobileMenuOpen((o) => !o);

  const renderNavItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = isNavItemActive(item, location.pathname);
    const link = (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end ?? false}
        onClick={closeMobileMenu}
        aria-current={active ? "page" : undefined}
        aria-label={sidebarCollapsed ? item.label : undefined}
        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
          sidebarCollapsed ? "justify-center" : ""
        } ${active ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"}`}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
      </NavLink>
    );
    return (
      <Tooltip
        key={item.to}
        placement="right"
        delay={sidebarCollapsed ? 0 : 600}
        content={
          <span>
            <span className="block font-semibold">{item.label}</span>
            {item.hint}
          </span>
        }
      >
        {link}
      </Tooltip>
    );
  };

  return (
    <div className={`flex bg-zinc-50 ${isBlogWriter ? "h-dvh overflow-hidden" : "min-h-screen"}`}>
      {/* Mobile overlay */}
      {!isBlogWriter && mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={closeMobileMenu}
          aria-hidden
        />
      )}

      {/* Sidebar: drawer on mobile, fixed on desktop */}
      {!isBlogWriter ? (
      <aside
        className={`
          fixed lg:static inset-y-0 left-0 z-50
          flex flex-col bg-white border-r border-zinc-200 transition-transform duration-200 ease-out
          ${sidebarCollapsed ? "w-16" : "w-60"}
          ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
        `}
      >
        <div className={`h-14 flex items-center px-4 border-b border-zinc-200 shrink-0 ${sidebarCollapsed ? "justify-center" : "justify-between"}`}>
          {sidebarCollapsed ? (
            <img src="/super-shyft.png" alt="Super Shyft" className="h-7 w-7 rounded-sm object-contain" />
          ) : (
            <div className="flex items-center gap-2">
              <img
                src="/super-shyft.png"
                alt="Super Shyft"
                className="h-7 w-7 rounded-sm object-contain"
              />
              <span className="font-semibold text-zinc-900 tracking-tight">
                {employeeRole === "inferior_admin" ? "Admin Workspace" : "Admin"}
              </span>
            </div>
          )}
          <div className="flex items-center gap-1">
            <button
              onClick={closeMobileMenu}
              className="lg:hidden p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        {!isAuthor ? (
          <div className="px-2 pt-2">
            <Tooltip content="Search and jump to (Ctrl K)" placement="right" disabled={!sidebarCollapsed}>
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className={`flex w-full items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-sm text-zinc-500 hover:bg-white hover:text-zinc-800 ${
                  sidebarCollapsed ? "justify-center" : ""
                }`}
                aria-label="Search and jump to (Ctrl K)"
              >
                <Search className="h-4 w-4 shrink-0" aria-hidden />
                {!sidebarCollapsed ? (
                  <>
                    <span className="flex-1 text-left">Search…</span>
                    <kbd className="rounded border border-zinc-200 bg-white px-1 text-[10px] font-medium text-zinc-400">Ctrl K</kbd>
                  </>
                ) : null}
              </button>
            </Tooltip>
          </div>
        ) : null}
        <nav className="flex-1 overflow-y-auto p-2" aria-label="Main">
          {navGroups.map((g, gi) => (
            <div key={g.id} className={gi > 0 ? "mt-3" : ""}>
              {g.label ? (
                sidebarCollapsed ? (
                  <div className="mx-3 mb-2 border-t border-zinc-200" aria-hidden />
                ) : (
                  <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {g.label}
                  </p>
                )
              ) : null}
              <div className="space-y-0.5">{g.items.map(renderNavItem)}</div>
            </div>
          ))}
        </nav>
        <div className="hidden border-t border-zinc-200 p-2 lg:block">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 ${
              sidebarCollapsed ? "justify-center" : ""
            }`}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
            {!sidebarCollapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>
      ) : null}

      <div className={`flex-1 flex flex-col min-w-0 ${isBlogWriter ? "min-h-0" : ""}`}>
        <header
          ref={headerRef}
          className="relative z-30 min-h-14 min-w-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-2 bg-white border-b border-zinc-200 shrink-0"
        >
          {!isBlogWriter ? (
          <button
            data-header-menu
            onClick={toggleMobileMenu}
            className="lg:hidden p-2 -ml-2 rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          ) : null}
          <div ref={titleRef} className="flex-1 min-w-0 flex items-center gap-2 min-w-0">
            {pageBackTo ? (
              <Link
                to={pageBackTo}
                className="shrink-0 p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
            ) : null}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold text-zinc-900 truncate">{pageTitle}</h1>
              {pageSubtitle ? (
                <p className="text-[11px] text-zinc-500 truncate leading-tight">{pageSubtitle}</p>
              ) : isDashboard ? (
                <p className="text-[11px] text-zinc-500 truncate leading-tight">
                  Overview of your admin panel
                </p>
              ) : isSettings ? (
                <p className="text-[11px] text-zinc-500 truncate leading-tight">
                  Onboarding defaults, notifications, and integrations.
                </p>
              ) : null}
            </div>
          </div>
          <div ref={rightRef} className="flex items-center gap-1 sm:gap-2 shrink-0">
            {isDashboard ? (
              <button
                type="button"
                onClick={() => runDashboardRefresh()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 transition-colors"
                aria-label="Refresh dashboard"
                title="Refresh"
              >
                <RefreshCw className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline text-xs font-medium">Refresh</span>
              </button>
            ) : null}
            <div ref={setSlot} className="flex items-center gap-1.5 empty:hidden" />
            {!isOrgManager && (
              <NavLink
                to="/my-tasks"
                className={({ isActive }) =>
                  `relative flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm font-medium transition-colors shrink-0 ${
                    isActive
                      ? "bg-zinc-100 text-zinc-900"
                      : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                  }`
                }
                title="My tasks"
                aria-label={
                  pendingBadgeCount != null && pendingBadgeCount > 0
                    ? `My tasks, ${pendingBadgeCount} pending`
                    : "My tasks"
                }
              >
                <Inbox className="w-5 h-5 shrink-0" />
                <span className="hidden sm:inline">Tasks</span>
                {pendingBadgeCount != null && pendingBadgeCount > 0 ? (
                  <span className="min-w-[1.125rem] h-5 px-1 rounded-full bg-zinc-900 text-white text-[11px] font-semibold flex items-center justify-center tabular-nums leading-none">
                    {pendingBadgeCount > 99 ? "99+" : pendingBadgeCount}
                  </span>
                ) : null}
              </NavLink>
            )}
            <div className="relative min-w-0" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((open) => !open)}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label="Profile"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-zinc-900 text-[11px] font-semibold text-white">
                  {profileInitials}
                </span>
                <span className="hidden max-w-[140px] truncate sm:inline">{profileLabel}</span>
              </button>
              {profileOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-1 w-56 rounded-lg border border-zinc-200 bg-white py-1 shadow-lg"
                >
                  <div className="truncate px-3 py-2 text-sm font-medium text-zinc-900">{profileLabel}</div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogout()}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                  >
                    <LogOut className="h-4 w-4" />
                    Logout
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main
          className={
            isBlogWriter
              ? "flex-1 min-h-0 min-w-0 flex flex-col p-0 overflow-hidden"
              : "flex-1 min-w-0 p-4 sm:p-6 overflow-auto"
          }
        >
          <Outlet key={location.pathname} />
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} entries={paletteEntries} />
    </div>
  );
}

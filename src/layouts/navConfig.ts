import {
  Activity,
  Bell,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FlaskConical,
  Handshake,
  LayoutDashboard,
  LifeBuoy,
  PenLine,
  Plus,
  ScrollText,
  Server,
  Settings,
  Stethoscope,
  Tag,
  Trophy,
  UserRound,
  Users,
  Inbox,
  type LucideIcon,
} from "lucide-react";
import type { PermissionCategory } from "../auth/permissions";

export type NavItem = {
  to: string;
  icon: LucideIcon;
  label: string;
  /** One short sentence: what you do on this page. Shown in tooltips and search. */
  hint: string;
  category: PermissionCategory | null;
  end?: boolean;
  /** Extra words people may type to find it. */
  keywords?: string;
  /** Other paths that should highlight this item. */
  matches?: string[];
};

export type NavGroup = { id: string; label: string | null; items: NavItem[] };

export const adminNavGroups: NavGroup[] = [
  {
    id: "home",
    label: null,
    items: [
      { to: "/", icon: LayoutDashboard, label: "Dashboard", hint: "Today's numbers and anything that needs attention.", category: null, end: true },
    ],
  },
  {
    id: "operations",
    label: "Run programs",
    items: [
      { to: "/engagements", icon: CalendarCheck, label: "Engagements", hint: "Health camps and programs: dates, packages, participants, reminders.", category: "engagements", keywords: "camp event program booking" },
      { to: "/organisations", icon: Building2, label: "Organisations", hint: "Client companies, their camps and contacts.", category: "organizations", keywords: "company client corporate camps" },
      { to: "/users", icon: UserRound, label: "Users", hint: "People who use the app or attend camps.", category: "users", keywords: "participants patients customers" },
      { to: "/experts", icon: Stethoscope, label: "Experts", hint: "Doctors and coaches, their availability and consultations.", category: "experts", keywords: "doctor nutritionist coach consultation" },
      { to: "/support", icon: LifeBuoy, label: "Support", hint: "Questions and complaints raised by users.", category: "support", keywords: "tickets help complaints" },
    ],
  },
  {
    id: "catalog",
    label: "What we offer",
    items: [
      { to: "/diagnostics/packages", icon: FlaskConical, label: "Diagnostics", hint: "Lab test packages from Healthians, Orange Health and Redcliffe.", category: "diagnostics", keywords: "lab blood tests packages healthians orange redcliffe", matches: ["/diagnostics"] },
      { to: "/assessments/packages", icon: ClipboardList, label: "Assessments", hint: "Health questionnaires participants fill in.", category: "assessments", keywords: "questionnaire questions survey", matches: ["/assessments"] },
      { to: "/library/health-metrics", icon: Activity, label: "Health metrics", hint: "Measurements and their normal ranges.", category: "diagnostics", keywords: "vitals ranges parameters" },
      { to: "/checklists", icon: ClipboardCheck, label: "Checklists", hint: "Task lists the team follows for each camp.", category: "checklists_tasks", keywords: "templates tasks sop" },
      { to: "/discounts", icon: Tag, label: "Discounts", hint: "Coupon codes and offers.", category: "discounts", keywords: "coupon promo offer code" },
      { to: "/superclub", icon: Trophy, label: "Super Club", hint: "Member rewards programme.", category: "superclub", keywords: "rewards loyalty" },
    ],
  },
  {
    id: "communicate",
    label: "Communicate",
    items: [
      { to: "/notifications/logs", icon: Bell, label: "Notifications", hint: "Automatic WhatsApp, SMS and email messages, and what was sent.", category: "notifications", keywords: "whatsapp sms email reminders messages alerts", matches: ["/notifications"] },
      { to: "/blog", icon: PenLine, label: "Blog", hint: "Write and publish articles.", category: "blog", keywords: "posts articles content" },
    ],
  },
  {
    id: "money",
    label: "Money",
    items: [
      { to: "/payments/bookings", icon: CreditCard, label: "Payments", hint: "Paid bookings and their payment status.", category: "payments_bookings", keywords: "orders bookings transactions razorpay", matches: ["/payments"] },
    ],
  },
  {
    id: "team",
    label: "Team & partners",
    items: [
      { to: "/employees", icon: Users, label: "Employees", hint: "Staff accounts and what each person can access.", category: "employees", keywords: "staff team roles permissions access", matches: ["/employees"] },
      { to: "/partners", icon: Handshake, label: "Partners", hint: "Partner organisations we work with.", category: "partners", keywords: "vendors" },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      { to: "/settings", icon: Settings, label: "Settings", hint: "Defaults for onboarding, notifications and integrations.", category: "platform_settings", keywords: "configuration preferences", matches: ["/settings"] },
      { to: "/integration-logs", icon: ScrollText, label: "Integration logs", hint: "Messages exchanged with lab partners and other services. For troubleshooting.", category: "system_monitoring", keywords: "api webhook errors sync" },
      { to: "/server", icon: Server, label: "Server health", hint: "Is the system up and running well.", category: "system_monitoring", keywords: "status uptime" },
    ],
  },
];

export const orgManagerNav: NavItem[] = [
  { to: "/organisations", icon: Building2, label: "Organisations", hint: "Your companies and their camps.", category: null },
  { to: "/engagements/console", icon: CalendarCheck, label: "Engagement console", hint: "Run a camp on the day: check people in, record results.", category: null },
];

export const authorNav: NavItem[] = [
  { to: "/blog", icon: PenLine, label: "Blog", hint: "Write and publish articles.", category: null },
];

export type QuickAction = {
  id: string;
  label: string;
  hint: string;
  to: string;
  icon: LucideIcon;
  category: PermissionCategory | null;
  keywords?: string;
};

/** "Do something" shortcuts offered in the search palette. */
export const quickActions: QuickAction[] = [
  { id: "new-engagement", label: "Create an engagement", hint: "Set up a new camp or program.", to: "/engagements/new", icon: Plus, category: "engagements", keywords: "new camp add" },
  { id: "new-package", label: "Add a diagnostic package", hint: "Add a lab test package to the catalogue.", to: "/diagnostics/packages/new", icon: Plus, category: "diagnostics", keywords: "new lab test" },
  { id: "new-notification", label: "Set up an automatic message", hint: "Choose when a WhatsApp/SMS/email goes out and to whom.", to: "/notifications/notifications/new", icon: Plus, category: "notifications", keywords: "new reminder whatsapp sms rule" },
  { id: "new-post", label: "Write a blog post", hint: "Open the editor.", to: "/blog/editor", icon: Plus, category: "blog", keywords: "new article" },
  { id: "my-tasks", label: "Open my tasks", hint: "Checklist items assigned to you.", to: "/my-tasks", icon: Inbox, category: null, keywords: "todo assigned" },
  { id: "console", label: "Open the engagement console", hint: "On-the-day camp operations.", to: "/engagements/console", icon: CalendarCheck, category: "engagement_console", keywords: "check in camp day scan" },
];

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to;
  const roots = [item.to, ...(item.matches ?? [])];
  return roots.some((r) => pathname === r || pathname.startsWith(r.endsWith("/") ? r : `${r}/`));
}

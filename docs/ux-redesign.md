# Admin panel UX redesign: what changed and what is next

Goal: a non-technical ops person can run engagements, diagnostics and notifications without help.
Principles: show only what applies, say it in plain words, confirm anything risky, and suggest the next step.

## Done in this pass

### Shared foundation (`src/shared/ui/feedback/`)
- `Tooltip`, `HelpTip` ("?" icon) and `FieldLabel` (label + optional hint + help). These replace the native `title=` tooltips, which are slow and invisible on touch.
- `toast.success/error/info/warning({ title, description, actions })`. Actions are next-step buttons, for example "Assign camp crew".
- `confirmDialog({ title, message, tone: "danger" })` returns a Promise. 26 of the 28 native `window.confirm` calls now use it.
- `Callout`, `NextSteps` (a checklist with progress) and `EmptyState`.
- Inter is now actually loaded (it was declared but never loaded). The app also has visible keyboard focus and respects reduced motion.

### Navigation (`src/layouts/navConfig.ts`, `AdminLayout.tsx`, `CommandPalette.tsx`)
- The sidebar is grouped by job: Run programs, What we offer, Communicate, Money, Team & partners, System. Every item has a one-line description, shown as a tooltip.
- The collapsed state is remembered.
- **Ctrl/⌘+K** opens a search to jump to any page or start a task ("Create an engagement", "Set up an automatic message", and so on).

### Engagements
- **Provider-aware form.** `getProviderGuide()` in `engagementProviderRules.ts` tells the admin, per lab partner and collection mode, what they need to provide and what happens automatically.
  - The Healthians area check now shows only for camp collection. The backend uses each participant's address for home collection.
  - The Healthians camp ID is marked "needed before camp day" and nags when empty. Camp-day booking fails without it.
  - "Camp Collection (Healthians packages only)" explains why it is disabled.
  - Helper text that was wrong or confusing is fixed: slot duration, auto booking, payment.
- "Camp days & cabins" is now its own card. It used to be hidden inside the collapsed "Integrations" card.
- No organisation is pre-selected anymore. A silent default could create the camp under the wrong client.
- The Review step shows the organisation name instead of its ID, and hides rows that do not apply.
- **The Overview tab has a setup checklist** (`EngagementSetupChecklist.tsx`). It covers package, collection mode, venue location, Healthians camp ID, camp days, camp crew, messages, participants and team checklist. Each item links to the fix.
- Finishing the wizard lands on Overview with a toast offering the next actions.
- Tabs have plain names and descriptions: "Messages", "Data & reports".
- The checklist opens in place; it used to bounce the user to the list page.
- Status labels for Draft and Cancelled are fixed.
- "Lab sync logs" opens the engagement's real provider; it was hard-coded to Healthians.
- Healthians-only wording is removed where the engagement could use any lab.
- List page:
  - The Type filter now loads (it was always empty).
  - The Organisation column shows names.
  - Buttons have labels.
  - "Showing only scheduled and running…" now has a "Show all" link.
- Confirmations added: sending a message to N people, removing camp crew, applying recommended messages, and stopping a message.

### Notifications
- Tabs renamed: **Sent messages**, **Automatic rules**, **Message templates**. Each has a one-line explanation.
- A dismissible "How automatic messages work" explainer (event → who → what) covers the copy-on-create behaviour.
- **Engagement messages now tell the truth.** When an engagement has no messages of its own, nothing is sent (the backend's default strict mode). The old label "Using platform default" hid that. Now:
  - A warning offers to "Turn on recommended messages".
  - Chips read On / Off / "Recommended · not on" / "Will be on".
  - A count shows "x of y messages are on".
- The wizard has a step indicator: When › Who gets it › What it says.
  - Events the backend never triggers are badged "Not live yet".
  - Reusing a template warns that edits change it everywhere.
- Logs default to the last 24h; 1h usually looked empty. The delete confirmation explains that duplicate reminders can follow.

### Diagnostics
- The provider filter no longer lists Healthians twice. The API now matches the provider case-insensitively (`dev-api/modules/diagnostics/repository.py`).
- Package form:
  - Plain option labels (Home collection, Men only, Company camps (B2B)).
  - "Lab partner" comes before the lab code, and the code field is disabled until a partner is chosen.
- Catalogue tabs have a one-line description. The team's "Profiles" and "Parameters" names are kept, as e2e enforces them.
- The delete button is red.

## Backend issues found (not changed: need a product or engineering decision)
1. **The `skipped` notification status is not in the status map** (`db/column_types.py:40-44`). With `NOTIFICATION_OUTBOUND_DISABLED` set, writing a log row would raise "Unknown status label".
2. **Camp collection = Healthians only is enforced only in the UI.** Create/update APIs accept camp collection with Orange Health or Redcliffe packages.
3. **Redcliffe tests read the Healthians parameter key** (`diagnostics/external_codes.py:36-52`). Redcliffe packages show tests as "mapped" when they are not.
4. **Wizard "reuse template" overwrites the shared service and re-activates it** (`binding_wizard_service.py:178-201`).
   - Engagement edits append services instead of replacing them, so both old and new send.
   - Engagement mode drops `emit_condition`.
5. **Notifications are seeded at the Basics step**, before the collection mode is chosen (`engagements/service.py:829-841`).
   - Later profile changes (camp ↔ home, auto booking) never add the newly relevant messages.
   - Suggestion: re-seed missing applicable events on update, or prompt in the UI.
6. **Deleting log rows removes the dedup history**, so reminder crons may re-send. Consider soft delete.
7. **The manual send counts failed sends as "already notified"**, so failed people are never offered a resend.
8. **`booker` is aliased to `user`** in `recipient_resolver.py:15`, so the booker branch is dead code.
9. **The "Delete empty engagement?" prompt in Move participants has no force path** for the `ACTIVE_LAB_BOOKINGS` error.

## Next (brainstorm, ordered by impact)
1. **Engagement status and delete on the detail page.** Today they are only on the list. Warn on Cancelled and Completed.
2. **"Add participants" on the Participants tab.** Today the CSV upload lives under Data & reports.
   - Add an empty state that says "Upload a CSV" with a template download.
3. **Inline edits in the participant roster save on blur with no undo.**
   - Add a toast with Undo for Paid, Booking ID, Collected at and Slot.
4. **Notifications:**
   - Logs: a row detail drawer with the full message and error, plus Retry; add an event filter.
   - Automatic rules: list every event, including ones with no rule, so silent events are visible.
   - Templates: a "Used by" panel; check that the template is APPROVED before saving; replace the "Template variables (JSON)" textarea with the slot editor.
   - Manual send: preview the message and allow "send a test to me".
5. **Dashboard:** lead with "Needs attention" (failed messages, camps missing a camp ID or crew, open tickets). Move server CPU, memory and storage to Server health.
6. **Diagnostics:**
   - Hide the Healthians- and Orange-specific parameter keys behind "Lab mappings".
   - Add a Redcliffe key once the backend supports it.
   - Show "Compare with lab" only for Healthians (done for the tab; also fix the empty-state copy).
7. **Shared primitives:** `Button`, `Input`, `Select`, `Tabs`, `Badge`. Tabs are hand-written in at least four places. A `DataTable` empty state with an action.
8. **Raw values still shown:**
   - Discounts "All package_for"
   - Integration logs (raw JSON only; add a plain "what failed / what to do" summary)
   - Experts type key
   - Assessments "Subscription ID"
9. **Replace the remaining two native confirms** (unsaved-changes guards in the provider switchers) once those handlers are made async.
10. **Housekeeping:** delete `src/shared/ui/DataTable.tsx.bak` and the root `rewrite_datatable.py`. `dashboard/operations/*` appears unused.

## Second pass

### Layout and lists
- The sidebar and the page scroll separately. A tall sidebar no longer leaves a blank main area.
- On Engagements, the B2B/B2C tab is in the URL (`?audience=b2c`).
  - Search covers every status. A note says so.
  - Search is debounced, and late responses are ignored.

### Creating an engagement (rebuilt: `EngagementCreatePage.tsx`, route `/engagements/new`)
- One screen with type cards, a searchable company list, dates with 1 day / 2 days / 1 week shortcuts, and a suggested name.
  - The engagement code is under "More options".
- The side panel, "Good to know":
  - same-day camp: "joins an existing camp"
  - camps within ±2 months
  - the company's recent engagements
  - what happens automatically after create
- It reuses `buildDefaultEngagementCreate` and `buildEngagementCreatePayload`, so the saved data is the same as the old Basics step.
- **Bug fixed:** `POST /engagements` returned only the id, so the wizard never reached the next step. The API now also returns `engagement_code`, and the UI falls back to a lookup.

### Engagement page
- "Get this engagement ready":
  - "Add participants" is removed.
  - New step, "Set up the camp report" (`CampReportLinkModal`). It offers same-company camps that have a report, within ±2 months or the same year (`campReportCandidates.ts`, unit tested).
    - "Add to this camp" sets `camp_no`.
    - Or "Start a camp report".
- The wizard no longer overwrites a hand-linked `camp_no` on non-Basics steps.
- **Faster load:**
  - The page shows once the engagement loads. Reference lists come from a 60s cache (`formBootstrapCached`). Checklists load alongside.
  - Participants:
    - The `source` prop is stable, which removes 2–3 duplicate bootstrap calls and table wipes per load.
    - Late responses are ignored.
    - Refreshes merge rows instead of duplicating them.
    - Selection survives infinite scroll.
    - `xlsx` loads only on export.
  - API:
    - Blood bookings come in one query per page (it was one per participant).
    - Questionnaire status and report flags are computed once per roster request (it was 3× and 2×).
- Camp days (wizard step 4):
  - a 3-step guide
  - "Copy to N other days" (`copyCabinsToDates`, unit tested)
  - "Pause/Allow booking"
  - "Close/Reopen this day"
  - date and cabin counts on the tabs
- Messages (step 5 and the tab): an All / On / Not on filter and "x of y on" per section.

### Notifications
- The duplicate "Add notification" button is removed. "Set up automatic message" is permission-gated.
- Wizard step 3, "What it says":
  - The options are cards ("Use an existing template" / "Write a new template").
  - A saved template is read-only with a preview. To change it, the user picks "Make a copy to change" (a new template, only this rule) or "Change it everywhere" (a warning shows, and the Save label says so).
- Log refresh recomputes "last N hours", so new rows show. Logs ignore late responses.

### Links between records (`shared/ui/links`: `EntityLink`, `entityPath`)
- Engagement view: camp no → camp page; diagnostic packages → package page.
- Participant names → journey.
- Bookings: member and payer → journey.
- Message logs: recipient → journey; engagement → engagement page.
- Org and camp engagement lists → engagement page. Camp lists → camp page.
- Camp page: "Engagements: N" opens the list.
- Support tickets: the contact links to the person's journey.

### Bugs fixed (from the scan)
- Console links by code failed after page 1 of engagements. "Open console" went to the generic list.
- The clinical drawer's journey link was a 404.
- Back button looped after "create engagement for this organisation".
- Dashboard rows:
  - ticket → ticket
  - payment → booking
  - failed message → failed logs
- Users list fetched twice after save.
- A ticket page crashed when its user could not be loaded.
- Missing error handling on engagement lookups.
- The default dates were UTC "today" (wrong before 05:30 IST).
- Bookings sort kept the current page.
- On expert requests, a stray row click accepted the request.

### Still open from the scan
- Same stale-page race (no debounce or guard) on Organisations, Bookings, Experts, Discounts and Users.
- Client-side search over one page on Support, Checklists, Health metrics and My tasks.
- Console pagination's first click is ignored.
- Discount dates are shown in UTC.
- Re-activating a user sends a partial PUT. Check whether the API replaces the whole record.
- Empty page after deleting the last row.
- Validation errors hidden behind modals.
- Organisations, partners and experts have no detail route, so they cannot be linked yet.
- Backend perf still open:
  - `current_blood_booking_subquery` scans the whole table
  - report flags pull JSONB blobs
  - bootstrap reruns for page ≥2
  - the clinical snapshot is engagement-wide

## How it was verified
- `tsc -b` is clean.
- Vitest: 196/196 pass (includes camp-report candidates and cabin copy).
- Playwright: full suite 154 passed, 0 failed (19 staging-only specs skipped).
- No new ESLint errors in any modified file (compared per file against HEAD).
- E2E specs were updated only where the wording or behaviour changed on purpose:
  - tab names
  - the 24h default
  - the styled confirm
  - the hidden home-collection area check

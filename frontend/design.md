# PulseOps Dashboard Redesign

## Purpose

This document defines a cohesive visual and interaction direction for every page in the authenticated dashboard. The target is a minimal Parisian editorial operations workspace with restrained glassmorphism: limestone and warm-ink surfaces, a distinctive burgundy accent, and color reserved for operational meaning.

## Design direction

- **Product feel:** precise, calm, dependable, and fast to scan.
- **Visual balance:** mostly solid, high-contrast surfaces; translucent glass is an accent for the app shell and a few floating elements.
- **Information priority:** current service health and actionable work first, configuration and historical detail second.
- **Density:** use compact tables where people compare many records; use whitespace around page titles, filters, forms, and important status summaries.

## Design principles

1. Make status and next actions obvious without relying on color alone.
2. Use consistent page headers, content widths, spacing, controls, and card styles across routes.
3. Keep data tables and long-form content on opaque surfaces for legibility.
4. Reserve animation for meaningful state changes, live updates, and navigation feedback.
5. Make the desktop shell efficient while providing a clear mobile navigation drawer and stacked page layouts.

## Visual system

### Color

Use a warm light palette inspired by Parisian limestone, ink, burgundy, and aged brass.

| Role | Direction |
|---|---|
| App canvas | Limestone #F3EFE7 |
| Main surface | Warm white #FFFDFA |
| Raised surface | Soft stone #EEE9E0 |
| Navigation | Warm ink #25231F |
| Primary text | Warm ink #25231F |
| Secondary text | Taupe #746D64 |
| Primary accent | Deep burgundy #6D2638 |
| Secondary accent | Muted brass #A88958 |
| Operational healthy | Green |
| Degraded / attention | Amber |
| Critical / down | Red |
| Informational | Burgundy or a restrained neutral |

Status colors must be used consistently and paired with labels or icons. Avoid orange-to-cyan gradients as a general-purpose brand decoration. Avoid using status colors for unrelated controls.

### Glass surfaces

Keep the fixed sidebar opaque warm ink for clear navigation contrast. Use glass on the compact top bar and occasional floating overlays such as command/search panels or menus. Suggested starting treatment:

```css
background: rgb(255 253 250 / 86%);
backdrop-filter: blur(16px);
border: 1px solid rgb(168 137 88 / 22%);
```

Keep table bodies, text-heavy panels, charts, forms, and modal content opaque. Avoid layering several translucent surfaces over each other. Glass should not reduce text contrast or obscure content while scrolling.

### Type and spacing

- Use the existing sans-serif family for controls and data. Use a restrained editorial serif for page and section headings.
- Page title: 24–30px, semibold; one per page.
- Section title: 15–18px, semibold.
- Body and controls: 14–16px.
- Metadata and table labels: 12–13px, with sufficient contrast.
- Use a 4px spacing base and favor 16/24/32px gaps for page composition.
- Use 8–12px corner radii for most controls and panels; reserve larger radii for special summary panels.
- Prefer subtle borders and elevation over strong shadows and glow effects.

### Motion

- Use short transitions (120–200ms) for hover, focus, and menu changes.
- Use restrained loading skeletons and small live-status indicators.
- Do not animate every metric, chart, or card on page load.
- Honor `prefers-reduced-motion` and do not make motion the only signal of a status change.

## Shared dashboard shell

### Sidebar and navigation

- Keep a fixed, collapsible desktop sidebar with the product mark, organization switcher, grouped navigation, and account controls.
- Use one clear active-item treatment: a tinted solid surface plus a slim accent marker. Remove the multi-color glow.
- Keep group labels quiet and navigation labels readable. Provide accessible tooltips in collapsed mode.
- On small screens, replace the fixed rail with a dismissible drawer and a clear menu button.
- Preserve navigation destinations while improving information architecture. The current nav repeats Incidents, On-call Schedules, and Status Pages in multiple groups; present each destination once under its most relevant group (for example: Monitoring, Alerting, Response, People, Support, Workspace) while retaining the same routes.
- Mark the active route exactly, rather than highlighting parent routes in a way that makes multiple items appear active.

### Top bar

Use a compact translucent bar for breadcrumb/page context, global search or command access, notification access, and the account menu. Keep organization context available without letting the header dominate the page. On narrow screens, collapse secondary controls into a menu.

### Page frame

Each page uses the same frame:

1. Breadcrumb where useful.
2. Page title and a short contextual description.
3. Primary action aligned to the title row when one exists.
4. Filters and time controls below the header.
5. Main content in a consistent max-width region with responsive columns.

Provide consistent loading, error, empty, and permission states. Keep success and error feedback near the action that caused it, with toast messages for brief confirmation.

## Navigation and page specifications

### Monitoring

#### Dashboard — `/dashboard`

- **Goal:** understand current platform health and find the next operational action quickly.
- **Layout:** title and time range; a compact health summary; KPI row for uptime, monitored APIs, active incidents, and open tickets; service health and incident activity as the primary content; recent alerts or activity below.
- **Visual treatment:** reserve one larger emphasis panel for overall health. Use compact opaque metric tiles and restrained charts. Keep the live indicator small and clearly labeled.
- **Avoid:** decorative network diagrams that displace useful data, randomly changing metrics, oversized numbers, and excessive motion.

#### APIs — `/dashboard/apis`

- **Goal:** review and manage monitored endpoints.
- **Layout:** title and “Add API” action; health totals; search and status filters; readable API table/list with name, endpoint, current state, latency, last check, and row actions; create/edit forms in a consistent dialog or side panel.
- **States:** empty state explains how to add an endpoint; paused and failing checks have explicit labels; loading state preserves table shape.

#### SLO Dashboard — `/dashboard/slo`

- **Goal:** track service objectives and error-budget risk.
- **Layout:** time window and service filter; summary of met, at-risk, and breached objectives; SLO list with target, current performance, budget remaining, and trend; detail chart on selection.
- **Visual treatment:** use clear threshold markers and status labels. Keep the chart and its axes legible on a solid surface.

#### Incidents — `/dashboard/incidents`

- **Goal:** triage active and recent incidents.
- **Layout:** active incident count and create action; severity/status filters; active incidents prioritized above resolved history; rows show severity, title, affected service, owner, duration, and update time.
- **Visual treatment:** critical items get a restrained red marker and explicit severity label, not a glowing red panel.

### Alerting and response

#### Alert Rules — `/dashboard/alerts/rules`

- **Goal:** understand when alerts fire and manage rule configuration.
- **Layout:** title and “Create rule” action; enabled/disabled summary; filterable table with rule name, condition, service, severity, destination, and status; create/edit flow grouped into short sections.
- **States:** explain missing configuration and validation inline; confirm destructive actions.

#### Alert History — `/dashboard/alerts/history`

- **Goal:** investigate alert events and outcomes.
- **Layout:** time range, severity/status/service filters; event table or timeline with alert, source, fired/resolved times, duration, and acknowledged-by; details panel for a selected event.
- **Visual treatment:** dense rows and clear timestamps; use color only for severity and lifecycle state.

#### On-call Schedules — `/dashboard/alerts/oncall`

- **Goal:** see coverage and manage rotations/escalations.
- **Layout:** current on-call summary; schedule selector and date navigation; rotation timeline/calendar; schedule list and escalation policy details; create/edit schedule flow.
- **Responsive behavior:** calendar becomes an agenda list on narrow screens.

#### Runbooks — `/dashboard/incidents/runbooks`

- **Goal:** locate reliable response procedures.
- **Layout:** title and “Create runbook” action; search/category filters; list or table with runbook title, service, owner, last updated, and action; readable step-by-step detail view.
- **Visual treatment:** prioritize scannable headings and numbered steps; keep execution actions visually distinct and confirm consequential actions.

#### Status Pages — `/dashboard/statuspages`

- **Goal:** publish and manage customer-facing service status.
- **Layout:** pages list with publication state, URL, component count, and last update; create action; preview/edit flow with a clear distinction between internal configuration and public preview.
- **Visual treatment:** preview should resemble the public page, not a glass dashboard panel. Show publish state and audience clearly.

### People and support

#### Team — `/dashboard/team`

- **Goal:** manage organization members and access.
- **Layout:** title and invite action; member/admin counts; search and role filters; member table with name, role, status, last active, and actions.
- **States:** show pending or suspended access with labels; role changes and removals require clear confirmation.

#### Invitations — `/dashboard/invitations`

- **Goal:** track and manage outstanding invitations.
- **Layout:** invitation status summary; filterable list with email, role, inviter, sent date, expiry, and status; invite action; resend/revoke actions grouped per row.
- **Visual treatment:** keep invitation links and sensitive actions out of prominent display unless explicitly requested.

#### Tickets — `/dashboard/tickets`

- **Goal:** triage customer support requests.
- **Layout:** compact ticket counts; search, status, priority, and assignee filters; table with subject, requester, priority, status, assignee, and updated time; ticket detail with conversation and an anchored reply composer.
- **Visual treatment:** use opaque message surfaces and differentiate internal notes from customer-visible replies with text labels and distinct styling.

#### Knowledge Base — `/dashboard/kb`

- **Goal:** find and maintain support documentation.
- **Layout:** search-first header; category navigation and article list; create/edit article actions; article detail with clear title, category, update date, and readable body.
- **Responsive behavior:** category navigation becomes a select or drawer on mobile.

### Account and workspace

#### Profile — `/dashboard/profile`

- **Goal:** update personal details and preferences.
- **Layout:** profile identity block; grouped forms for personal details, preferences, and security where available; save controls adjacent to each group.
- **Visual treatment:** use calm form sections with clear labels, help text, validation, and save feedback.

#### Notifications — `/dashboard/notifications`

- **Goal:** choose which events generate which notifications.
- **Layout:** grouped event types by incidents, alerts, tickets, and product updates; delivery channel controls by category; save or immediate-save behavior stated clearly; recent notification preview/history if available.
- **Accessibility:** switches have visible labels and explain channel implications.

#### Activity Log — `/dashboard/activity`

- **Goal:** audit changes and operational actions.
- **Layout:** date range and actor/action filters; chronological list or table with actor, action, target, timestamp, and relevant detail; expandable details for long metadata.
- **Visual treatment:** maintain high information density with quiet separators and monospaced styling only for IDs or technical values.

#### Settings — `/dashboard/settings`

- **Goal:** configure organization-wide properties.
- **Layout:** settings navigation or tabs for organization, integrations, and other existing categories; forms grouped by purpose; destructive organization actions isolated in a clearly labeled danger area.
- **Visual treatment:** make save state and unsaved changes clear; use strong confirmation for irreversible actions.

## Shared interaction patterns

- **Tables:** consistent row height, column alignment, sorting indicators, filter chips, pagination, and empty states. On mobile, show a concise card row or allow horizontal scrolling with clear affordance.
- **Forms:** persistent labels, inline validation, grouped fields, keyboard-accessible controls, and clear pending/success/error states.
- **Dialogs and drawers:** use opaque content with a dimmed backdrop; glass may be used only in the backdrop or shell. Trap focus and support Escape when appropriate.
- **Status:** pair badge color with readable text/icon; use the same semantics throughout the product.
- **Focus and hover:** visible keyboard focus, subtle hover surface, and no color-only distinction.
- **Search and filters:** preserve selected filters when practical and make active filters easy to clear.

## Responsive behavior

- **Large desktop:** fixed collapsible sidebar; multi-column dashboards; tables show full detail.
- **Tablet:** sidebar may collapse; summary cards wrap; charts use fewer columns; filters can wrap to a second row.
- **Mobile:** drawer navigation; single-column page content; title actions may stack; tables become focused cards or horizontally scrollable regions; dialogs become full-height sheets where appropriate.
- Prevent page-level horizontal overflow. Keep touch targets comfortably large and avoid relying on hover.

## Accessibility and resilience

- Meet WCAG AA contrast for text and controls, including translucent surfaces.
- Support keyboard navigation, visible focus, semantic headings, accessible names, and screen-reader status announcements for live changes.
- Never convey severity or state through color alone.
- Respect reduced-motion preferences.
- Provide readable fallbacks when blur/transparency is unsupported; content must remain legible if backdrop filters are disabled.

## Rollout order

1. Establish tokens, page frame, sidebar, top bar, and shared control styles.
2. Redesign the Dashboard, APIs, Incidents, and Alert History to validate monitoring and triage patterns.
3. Apply shared table, filter, form, and dialog patterns across alerting, people, and support pages.
4. Finish account/settings routes and responsive/accessibility refinement.

## Definition of done

- All routes listed above use the shared shell and page-header structure.
- Navigation shows each destination once and marks the current page accurately.
- Glass appears only on designated shell/floating surfaces and keeps text readable.
- Each page has coherent loading, empty, error, and responsive states.
- Status colors, actions, filters, tables, forms, and focus styles behave consistently.
- Mobile layouts remain usable without hidden actions or page-level horizontal overflow.

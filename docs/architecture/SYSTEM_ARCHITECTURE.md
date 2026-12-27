# System architecture

How the parts of EduCentral work together. Where files belong is in [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md). The files
and tables of each feature are in [MODULES.md](MODULES.md).

## Overview

```text
Browser                                          Supabase
┌─────────────────────────────────────┐          ┌──────────────────────────────────────┐
│ index.html                          │ sign-in  │ Auth                                 │
│   src/app       switching pages     │ ───────▶ │                                      │
│   src/features  the pages           │ data     │ PostgreSQL: tables, functions,       │
│   src/shared    helpers             │ ◀──────▶ │ triggers, row level security         │
│   assets/ui     dashboard (React)   │ files    │                                      │
│                                     │ ◀──────▶ │ Storage: private buckets             │
│ localStorage, sessionStorage        │ accounts │                                      │
│                                     │ ───────▶ │ manage-students (server function)    │
└─────────────────────────────────────┘          └──────────────────────────────────────┘
      ▲ HTML, CSS, scripts, pictures
      │
   Vercel (static files only)
```

There is no server of our own between the browser and the database. The browser talks to Supabase directly, and Supabase
decides what each account may read and change.

## The website

`index.html` is one page that holds the welcome and sign-in screens, the side menu, the top bar and an empty
`<main id="main-content">`. Each feature draws its page into that element.

The scripts are ordinary `<script>` files. They are not modules: nothing is imported, and all of them share one global
scope. `index.html` loads them in order: helpers, connections, shared services, page switching, features, and the side menu
last.

### Opening the portal

1. A short script at the top of `index.html` sets the saved theme and notes whether this browser holds a session, so a
   refresh does not flash the wrong colours or the sign-in screen.
2. `restoreSession()` in `src/features/auth/session.js` asks Supabase for the session and loads the profile.
3. `openPortal()` in `src/features/auth/guidelines.js` checks that the database holds this account's acceptance of the
   current user agreement. If not, the agreement is shown first.
4. `enterPortal()` hides the menu entries the account may not use, starts the notifications and shows the page that was
   open before the refresh, or the dashboard. An account with a temporary password is asked for a new one.

### Switching pages

`showPage(name)` in `src/app/navigation.js` checks `canOpenPage()`, marks the menu entry, sets the title and calls the
page's function from `PAGE_RENDERERS`. Pages have no web address of their own; the open page is kept in `sessionStorage`,
so a refresh returns to it.

### The dashboard

The dashboard is the only page drawn with React. `ui/src/main.tsx` puts one object on the page, `window.educentralUi`, with
`showDashboard`, `refresh` and `unmount`. The plain scripts call those three. In the other direction, the React code calls
the portal's global functions, which `ui/src/portal.d.ts` lists.

`assets/ui/ui.css` also styles the other pages: `ui/src/portal.css` gives the portal's own buttons, cards and tables the
shadcn/ui look.

### Light and dark mode

`src/shared/ui/theme.js` sets `data-theme` on the page to `light` or `dark`. Every colour is a variable with a value for
each, in `src/styles/theme.css`; the campus map has its own list in `campus-map.css`. The React page uses the same
variables.

## The backend

### Who decides what is allowed

The rules are in the database: row level security on the tables, and checks inside the database functions. The website
hides what an account cannot use, but only to be tidy. Anyone can call the database with the public key in
`src/config/supabase.js`, so a rule that exists only in the website does not protect anything.

Permissions are listed twice and must stay in step: `PERMISSIONS` in `src/shared/utils/logic.js`, and `perm_default` and
`admin_update_user` in the migrations. A test compares them. Administrators have every permission.

### Database functions and triggers

- **Functions** answer questions that need more than one table or that must hide something, such as `report_list`, which
  leaves out the name on an anonymous report.
- **Triggers** write the notifications and the activity log, and guard fields that users may not set themselves.

### The server function

`supabase/functions/manage-students` creates, resets and removes accounts and changes usernames. This needs administrator
rights that the browser must never have. It checks the caller for every action. It returns a new password once, and does not
store or log it.

### Files

Pictures and files are in private buckets: `id-photos`, `lost-found-photos`, `report-evidence` and `post-files`. The website
shows them through temporary links.

### Live updates

The bell and the open offices on the campus map update by themselves through Supabase Realtime. Both also ask once a minute,
in case the live connection fails.

## Other services

| Service | Used for | Loaded |
|---|---|---|
| jsDelivr | The Supabase library | Always |
| Google Fonts | Zilla Slab and Source Sans 3 | Always |
| jsDelivr | three.js, for the 3D campus map | When the 3D map is opened |
| jsDelivr | jsPDF and its table plugin | At the first PDF |
| Google Identity Services, Google Sheets | Export to Google Sheets | At the first export |

The versions are fixed in `index.html` and `src/shared/services/pdf.js`.

## What the browser keeps

| Where | Name | Content |
|---|---|---|
| `localStorage` | `sb-<project>-auth-token` | The session, kept by the Supabase library |
| `localStorage` | `theme`, `sidebar` | Light or dark mode, and whether the side menu is open |
| `localStorage` | `guidelines-accepted` | The version of the user agreement accepted on this browser |
| `localStorage` | `planner-events-<account>` | The personal calendar. It exists only here |
| `localStorage` | `study-sets-…`, `study-history-…`, `study-learning-…` | Flashcard sets (a copy of the ones in the account), quiz history and cards still being learned |
| `sessionStorage` | `page`, `reportTab`, `guidelines-accepted` | The open page and tab, and an acceptance not yet saved to an account |

## Known limits

- **The SQL files cannot rebuild the database.** 17 of the tables the website uses, among them `profiles`, `classes`,
  `events` and `schedules`, and 6 functions were made in Supabase itself and have no file here. The first migration already
  needs one of these tables.
- **There is one database.** A local copy of the website works with the same data as the published one.
- **Some things stay in one browser:** the personal calendar, the quiz history and the cards marked as still being learned.
  They are not saved to the account.
- **The tests cover rules, not pages.** Page behaviour has to be checked in a browser.

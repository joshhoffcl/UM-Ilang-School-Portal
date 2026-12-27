# Project structure

EduCentral is plain HTML, CSS and JavaScript with a Supabase backend. Files are grouped by feature: the scripts and the
styles of one part of the portal are together in one folder under `src/features/`.

[SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md) explains how the parts work together. [MODULES.md](MODULES.md) lists the
files, tables and connections of each feature.

## Folders

```text
school-portal-v2/
├── README.md
├── index.html                  The portal. Loads every stylesheet and script, in order
├── privacy.html                Public privacy page, linked from Google's sign-in window for Google Sheets
├── assets/
│   ├── images/                 Pictures the site uses: logo, welcome photo, announcement banners
│   └── ui/                     The built dashboard, made from ui/. Never edit it by hand
├── src/                        The website
│   ├── app/                    Switching between pages (navigation.js), and the side menu
│   ├── config/                 The connections to Supabase (supabase.js) and Google (google.js)
│   ├── features/
│   │   ├── admin/              User Management, teacher accounts, Activity Logs
│   │   ├── announcements/      Feed, school banner, "Make a post" dialog, class announcements
│   │   ├── assignments/        List, details, status, scores
│   │   ├── attendance/         Attendance sheet
│   │   ├── auth/               User agreement, sign-in, session, new password
│   │   ├── campus-map/         The official campus layout drawn in 2D and 3D, rooms, open offices
│   │   ├── classes/            Class list, workspace, overview, officers, co-teachers, class reports
│   │   ├── dashboard/          Data and page frame of the dashboard
│   │   ├── events/             Event Calendar
│   │   ├── lost-and-found/     Lost and Found
│   │   ├── notifications/      Bell and panel, system notices
│   │   ├── planner/            To-do list, cork board, personal calendar
│   │   ├── profile/            Picture, name, username, password
│   │   ├── reports/            Reports and Suggestions
│   │   ├── schedules/          Class schedules, categories, exams, rooms, changes, My Schedule
│   │   ├── settings/           Settings page and its Privacy section
│   │   ├── students/           Student Accounts
│   │   ├── study/              Flashcards & Quiz, sharing and folders
│   │   ├── subjects/           A teacher's subjects, class subjects, subject workspace
│   │   └── tutoring/           Tutoring
│   ├── shared/                 Code that several features use
│   │   ├── services/           People's names, photos, files on posts, PDF files, CSV and Google Sheets export
│   │   ├── ui/                 Messages, dialogs, forms, theme, activity table, list-and-detail pages
│   │   └── utils/              Building HTML, times and dates, CSV, tested rules (logic.js)
│   └── styles/                 Styles that several features use (see Styles below)
├── ui/                         Source of the dashboard: React, Tailwind CSS and shadcn/ui
├── supabase/                   The backend
│   ├── functions/manage-students/index.ts    Account work that needs administrator rights
│   ├── migrations/             Database changes, in date order
│   └── setup/tutoring.sql      Tutoring table, run by hand before the migrations
├── tests/
│   ├── logic.test.js           Rules in logic.js, some database rules, the wording of the privacy page
│   └── campus-map.test.js      Places, buildings, scenery, offices and colours of the campus map
├── docs/                       This documentation
└── references/design/          Full-size originals of the campus photo and the logo. Not published
```

Private or made by tools, and not in git: `.vercel/`, `.env.local`, `supabase/.temp/`, `ui/node_modules/`.

## Styles

`index.html` loads the stylesheets in this order. When two rules have the same weight the later one wins, so the order
matters.

1. **`src/styles/`**, shared by the whole portal:

   | File | Holds |
   |---|---|
   | `theme.css` | Colours, sizes, fonts and shadows as variables, for light and dark mode |
   | `base.css` | Plain elements: page, headings, links, icons, main area |
   | `motion.css` | Transitions and animations, and less motion for people who ask for it |
   | `layout.css` | Side menu, top bar, bottom bar, page header, split pages |
   | `forms.css` | Buttons, fields and forms |
   | `components.css` | Parts several pages share: messages, tables, badges, tabs, panels, list-and-detail pages, posts |
   | `dialogs.css` | Short messages, the yes/no question, form dialogs |

2. **`src/features/<name>/<name>.css`**, one for each feature. Two have none: `profile` is styled in `settings.css` and
   `subjects` mostly in `classes.css`, because they only appear on those pages.
3. **`src/styles/phones.css`**, sizes for phones and touch screens that apply on top of everything before it.
4. **`assets/ui/ui.css`**, which gives all pages the shadcn/ui look. It always comes last.

`privacy.html` needs only `theme.css`, `base.css` and `motion.css`.

## Names

- Files and folders: lower case with hyphens, `campus-map-2d.js`. Documents: capitals, `MODULES.md`.
- A feature's stylesheet is named after its folder: `events/events.css`.
- Functions and variables: `camelCase`. Fixed lists and settings: `UPPER_CASE`, such as `PERMISSIONS`.
- React components: `PascalCase` names in hyphenated files, as shadcn/ui makes them.
- Tests: the name of what they check, `campus-map.test.js`.
- Database changes: date and time first, `20261228000000_computer_lab_and_offices.sql`.

Every script and stylesheet starts with a comment that says what it holds.

## Rules

- **Adding a script:** put it in its feature folder and add a `<script>` line to the matching group in `index.html`. All
  scripts share one global scope, so names must be unique and nothing is imported.
- **Order of scripts:** code that runs while loading may only use files listed above it. Code inside functions may use any
  file.
- **Adding styles:** use the feature's own stylesheet. Move a rule to `src/styles/` when a second feature needs it. A new
  stylesheet needs a `<link>` line in `index.html`, before `phones.css`.
- **Colours** come from the variables in `theme.css`. The campus map keeps its own list in `campus-map.css`. A new colour
  needs a value for light and for dark mode.
- **Adding a page:** give it a folder with a function that draws it, then add it to `PAGE_TITLES` and `PAGE_RENDERERS` in
  `src/app/navigation.js` and to the side menu in `index.html`.
- **User text** must go through `safe()` or `safeAttr()` (`src/shared/utils/html.js`) before it is put into HTML.
- **Pages in `ui/`:** edit `ui/src`, then build. Never edit `assets/ui` by hand. The global functions these pages use are
  listed in `ui/src/portal.d.ts`; keep that list in step.
- **Pictures:** put a small version for the web in `assets/images/` and the original in `references/`.
- **Database changes** are new files in `supabase/migrations/`. Never edit one that has been applied.
- **What gets published** is listed in `.vercelignore`. A new page or folder at the top level needs a line there, or it
  will not be on the site.
- **Sections** have no folder: a section is a class with a level (`classes/class-list.js`) or text on a profile.

## Folders you may expect, and why they are not here

| Folder | Reason |
|---|---|
| `public/`, `api/` | Vercel gives both names a special meaning, and `public/` could replace the whole site. Pictures are in `assets/images/` |
| `backend/`, `database/` | The backend is Supabase. Its command-line tool expects functions and migrations in `supabase/` |
| `src/components/`, `src/hooks/`, `src/types/` | These are for React code, which only `ui/` has: `ui/src/components/` |
| `package.json` at the top | The website has no packages. The dashboard's are in `ui/package.json` |
| `.env.example` | The website reads no environment variables. The addresses and public keys it needs are in `src/config/` |

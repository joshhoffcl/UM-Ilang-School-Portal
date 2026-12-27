# EduCentral Folder Structure

EduCentral is plain HTML, CSS and JavaScript with a Supabase backend. There is no framework, build step or package manager, so files are grouped by feature without React-style `components`, `hooks` or `types` folders.

```text
school-portal-v2/
├── index.html                  The portal. Loads every script, in order.
├── privacy.html                Public privacy page, linked from Google's sign-in window for Google Sheets
├── assets/
│   ├── images/                 Images the site uses
│   ├── originals/              Full-size originals (not published)
│   └── styles/style.css        All styles, light and dark
├── ui/                         Pages drawn with React and shadcn/ui (the dashboard so far). npm run build here writes assets/ui/
├── src/
│   ├── app/                    Page switching (navigation.js) and side menu
│   ├── config/                 The connection to Supabase, and the Google client ID for Google Sheets (google.js)
│   ├── shared/                 Used by several features
│   │   ├── services/           People's names, photos, files on posts, PDF files, CSV and Google Sheets export
│   │   ├── ui/                 Messages, dialogs, forms, theme, activity table
│   │   └── utils/              Text escaping, times, CSV, tested rules (logic.js)
│   └── features/
│       ├── admin/              User Management, Activity Logs
│       ├── announcements/      Feed, school banner, "Make a post" dialog, class announcements
│       ├── assignments/        List, details, status, scores
│       ├── attendance/         Attendance sheet
│       ├── auth/               Guidelines, sign-in, session, new password
│       ├── campus-map/         The official campus layout drawn in 2D and 3D, with markers, search and open offices
│       ├── classes/            Class list, workspace, overview, officers, PDF reports
│       ├── co-teachers/        Adding and removing co-teachers
│       ├── dashboard/          Dashboard
│       ├── events/             Event calendar
│       ├── lost-and-found/     Lost and Found
│       ├── notifications/      Bell and panel, system notices
│       ├── planner/            To-do list, cork board, personal calendar
│       ├── profile/            Picture, name, username, password
│       ├── reports/            Reports and suggestions
│       ├── schedules/          Class schedules, categories, exams, rooms, changes, My Schedule
│       ├── settings/           Settings page and its Privacy section
│       ├── students/           Student accounts
│       ├── study/              Flashcards & Quiz, sharing and folders
│       ├── subjects/           My subjects, class subjects, subject workspace
│       ├── teachers/           Creating teacher accounts
│       └── tutoring/           Tutoring
├── supabase/
│   ├── functions/manage-students/index.ts    Account work that needs administrator rights
│   ├── migrations/             Database changes, in date order. Never edit an applied one.
│   └── setup/tutoring.sql      Tutoring table setup, run by hand before the migrations
└── tests/logic.test.js         Run with: node --test tests/logic.test.js
```

Generated or private: `.vercel/`, `supabase/.temp/`, `.env.local`.

## Rules

- **Adding a script:** put it in its feature folder and add a `<script>` line to the matching group in `index.html`. All scripts share one global scope, so names must be unique and nothing is imported.
- **Order:** code that runs while loading may only use files listed above it. Code inside functions may use any file.
- **Sections** have no folder: a section is a class with a level (`classes/class-list.js`) or text on a profile.
- **Do not add a root folder named `public` or `api`.** Vercel gives both a special meaning, and `public` could replace the whole site.
- **What gets published** is listed in `.vercelignore`. A new page or folder at the top level needs a line there, or it will not be on the site.
- **Pages in `ui/`:** edit `ui/src`, then run `npm install` (first time) and `npm run build` in `ui`. Never edit `assets/ui` by hand. `ui/src/portal.css` gives the pages in `src/` the shadcn/ui look; it loads after `assets/styles/style.css` and wins over it. The global functions they use are listed in `ui/src/portal.d.ts`.
- **User text** must go through `safe()` or `safeAttr()` (`shared/utils/html.js`) before it is put into HTML.

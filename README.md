# EduCentral

EduCentral is the web portal of UM Ilang High School. Students and teachers use one website for announcements, classes,
assignments, schedules, the event calendar, the campus map and more. Administrators manage the accounts.

- **Website:** https://um-ilang-school-portal.vercel.app
- **What each page does:** [docs/features/FEATURE_DOCUMENTATION.md](docs/features/FEATURE_DOCUMENTATION.md)

## What it is built with

| Part | Technology |
|---|---|
| Website | Plain HTML, CSS and JavaScript, without a framework or build step |
| Dashboard page | React, Tailwind CSS and shadcn/ui, built from `ui/` into `assets/ui/` |
| Accounts, data and files | Supabase: PostgreSQL, sign-in, file storage and one server function |
| 3D campus map, PDF reports | three.js and jsPDF, loaded only when someone uses them |
| Hosting | Vercel, as static files |

## Quick start

You need [Node.js](https://nodejs.org) for the tests, and Python or any other simple web server to see the site.

```bash
node --test                    # runs all tests
python -m http.server 8000     # then open http://localhost:8000
```

> **A local copy works with the school's real database.** Read [Development setup](docs/setup/DEVELOPMENT_SETUP.md)
> before you sign in with it.

## Where things are

```text
index.html, privacy.html    The two pages of the website
src/
├── app/                    Switching between pages, and the side menu
├── features/               One folder for each feature, with its scripts and its styles
├── shared/                 Code that several features use
├── styles/                 Colours, layout and other styles that several features use
└── config/                 The connections to Supabase and Google
assets/                     Pictures, and the built dashboard
ui/                         Source of the dashboard
supabase/                   Database changes and the server function
tests/                      Automatic tests
docs/                       Documentation
references/                 Original pictures, not published
```

## Where do I change...

| To change | Go to |
|---|---|
| A page | Its folder in `src/features/`. [Modules](docs/architecture/MODULES.md) says what each file does |
| How a page looks | The `.css` file in the same folder |
| The colours of light and dark mode | `src/styles/theme.css` |
| Buttons, forms, tables, dialogs | `forms.css`, `components.css` and `dialogs.css` in `src/styles/`, and `ui/src/portal.css` |
| The dashboard | `ui/src/pages/dashboard.tsx` for the page, `src/features/dashboard/dashboard.js` for its data |
| The menu or the list of pages | The side menu in `index.html`, and `src/app/navigation.js` |
| Who may do what | `PERMISSIONS` in `src/shared/utils/logic.js`, together with the rules in the database |
| The campus map | `src/features/campus-map/campus-places.js` for where things are, `campus-buildings.js` for how they look |
| The database | A new file in `supabase/migrations/` |

## Documentation

| Document | Answers |
|---|---|
| [Project structure](docs/architecture/PROJECT_STRUCTURE.md) | Where does a file belong, and how is it named? |
| [System architecture](docs/architecture/SYSTEM_ARCHITECTURE.md) | How do the parts work together? |
| [Modules](docs/architecture/MODULES.md) | Which files and tables belong to a feature? |
| [Features](docs/features/FEATURE_DOCUMENTATION.md) | What can students, teachers and administrators do? |
| [Development setup](docs/setup/DEVELOPMENT_SETUP.md) | How do I run, test and change it? |
| [Deployment guide](docs/deployment/DEPLOYMENT_GUIDE.md) | How does a change reach the website? |

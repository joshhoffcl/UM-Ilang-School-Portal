# Development setup

How to run, test and change EduCentral on your own computer. Publishing is in
[DEPLOYMENT_GUIDE.md](../deployment/DEPLOYMENT_GUIDE.md).

> **There is no test database.** A local copy works with the school's real data. Whatever you post, change or delete after
> signing in happens for everyone. Tests and builds do not touch the database.

## What you need

| Tool | For | Needed |
|---|---|---|
| Git | Getting the code | Always |
| Node.js 22.12 or newer | Tests, and building the dashboard | Always |
| Python 3, or another simple web server | Seeing the site | Always |
| Supabase CLI | Database changes and the server function | Only for those |
| Vercel CLI | Publishing | Only for that |

The website needs no installation and no environment variables. The addresses and public keys it uses are in `src/config/`.
A key with administrator rights must never be put in the website; only the server function has one, and Supabase gives it
that key itself.

## See the site

```bash
python -m http.server 8000
```

Run this in the project folder and open http://localhost:8000. After a change, refresh the page. If you still see the old
version, refresh with Ctrl + F5.

Export to Google Sheets does not work in a local copy, because Google accepts the sign-in only from the published address.

## Test

```bash
node --test
```

This runs both files in `tests/` in about a second. They check the rules in `logic.js`, some rules in the database files, the
wording of the privacy page, and the places and colours of the campus map. They do not open pages, so check a changed page in
the browser too: in light and dark mode, on a wide and a narrow window, and for each role that can open it.

## Change the dashboard

The dashboard is the only part with a build step.

```bash
cd ui
npm install          # the first time, and when package.json changes
npm run lint
npm run build        # checks the types and writes assets/ui/ui.js and ui.css
```

Then refresh the local site. `npm run dev` shows nothing useful, because `ui/` has no page of its own. Keep the new files in
`assets/ui/` together with the change in `ui/src/`: Vercel does not build them.

`ui/src/portal.css` also gives the other pages their shadcn/ui look, so a change there needs a build too.

## Add a feature

1. Make a folder in `src/features/` with a script and, if needed, a stylesheet of the same name.
2. Add the `<script>` line to the matching group in `index.html`, and the `<link>` line before `phones.css`.
3. For a new page, add it to `PAGE_TITLES` and `PAGE_RENDERERS` in `src/app/navigation.js`, and to the side menu in
   `index.html`.
4. For new data, add a file in `supabase/migrations/` with the table, its row level security and its functions.
5. For a new permission, add it to `PERMISSIONS` in `src/shared/utils/logic.js`, and to `perm_default` and
   `admin_update_user` in a new migration.
6. Put rules without page code in `logic.js`, with a test in `tests/`.
7. Add the feature to [PROJECT_STRUCTURE.md](../architecture/PROJECT_STRUCTURE.md),
   [MODULES.md](../architecture/MODULES.md) and [FEATURE_DOCUMENTATION.md](../features/FEATURE_DOCUMENTATION.md).

The rules for names, order and styles are in [PROJECT_STRUCTURE.md](../architecture/PROJECT_STRUCTURE.md).

## Change the database

Make an empty file with `supabase migration new <name>` and write the change in it. How to apply it is in
[DEPLOYMENT_GUIDE.md](../deployment/DEPLOYMENT_GUIDE.md).

The files in this project cannot build a new, empty database: 17 tables and 6 functions were made in Supabase itself. For a
test database, the structure of the real one has to be saved first, for example with `supabase db dump`.

## When something goes wrong

| What you see | What to check |
|---|---|
| `... is not defined` in the browser's console | The script's line in `index.html`: is it there, and in the right group? |
| `Identifier ... has already been declared` | Two scripts use the same name. All scripts share one global scope |
| "Could not connect" | The internet connection, and whether the Supabase project is running |
| A style has no effect | A later stylesheet may win. The order is in [PROJECT_STRUCTURE.md](../architecture/PROJECT_STRUCTURE.md) |
| The dashboard did not change | Was `npm run build` run in `ui/`? |

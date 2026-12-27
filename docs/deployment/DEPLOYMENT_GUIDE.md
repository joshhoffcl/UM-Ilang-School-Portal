# Deployment guide

How a change reaches the website and the database.

- The website is hosted on Vercel, project `school-portal`: https://um-ilang-school-portal.vercel.app
- **Pushing to GitHub does not publish anything.** The website changes only with `vercel deploy --prod`.
- Vercel only serves the files. It runs no build and no server code for this project.

## What gets published

`.vercelignore` leaves out everything and then names what the website needs: `index.html`, `privacy.html`, `src/` and
`assets/`. Whatever is uploaded can be read by anyone, so documents, tests, database files and references stay out. A new
page or folder at the top level needs its own line there.

## Publish the website

1. **Check.** All of these must pass:

   ```bash
   node --test
   cd ui
   npm run lint
   npm run build
   cd ..
   git status            # assets/ui/ must be up to date
   ```

2. **Database first.** If the website needs a new table, column or function, apply that change before publishing (below).
3. **Look at what would be uploaded.** Nothing is published yet:

   ```bash
   vercel deploy --prod --dry
   ```

4. **Publish:**

   ```bash
   vercel deploy --prod
   ```

5. **Check the live website.** Open it, sign in and look at the pages you changed, in light and dark mode, as each role that
   can open them. Check `/privacy.html` too, which must open without signing in.

On a new computer, run `vercel login` and `vercel link` first, and choose the project `school-portal`.

### Go back to an earlier version

Vercel keeps earlier versions. `vercel rollback <address of the earlier deployment>` puts one back; `vercel ls` shows the
addresses. This does not undo database changes.

## Change the database

Database changes are the files in `supabase/migrations/`, applied in the order of their dates.

```bash
supabase migration list        # which files are applied
supabase db push --dry-run     # what would be applied
supabase db push               # applies it to the real database
```

- This changes the school's real data at once, and there is no test database. Read the file again before the last command.
- Never edit a file that has been applied. Correct it with a new one.
- The published website keeps running while you do this, so a change must also work with the version that is online.
- `supabase/setup/tutoring.sql` is not part of this. It is run by hand, once, in the Supabase SQL editor.

On a new computer, run `supabase login` and `supabase link` first.

## Change the server function

```bash
supabase functions deploy manage-students
```

Supabase gives the function its address and keys. There is nothing to set.

## Special cases

- **New website address:** add it in the Google Cloud console, project "EduCentral", client "EduCentral website", under
  Authorized JavaScript origins. Otherwise the export to Google Sheets stops working. `src/config/google.js` explains it.
- **Privacy text:** the section "Privacy and Data Protection" is in `src/features/auth/guidelines.js` and in `privacy.html`.
  Change both; a test compares them.
- **New version of the user agreement:** change the version in `src/features/auth/guidelines.js`, and add a migration that
  repeats `current_agreement_version()` with the same version. Everyone is then asked to accept it again.

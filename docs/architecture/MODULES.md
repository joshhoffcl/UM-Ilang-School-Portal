# Modules

What each folder in `src/features/` holds, which data it works with, and which other features it needs. What people can do
with a feature is in [FEATURE_DOCUMENTATION.md](../features/FEATURE_DOCUMENTATION.md).

Every feature may use `src/shared/`, the database connection (`supabaseClient`), the signed-in user (`currentRole`,
`currentUserId`, `currentProfile` from `auth`) and the page switching in `src/app/`. The lists below leave those out.

"Data" names tables, then database functions with `()`. The rules for who may read and change them are in the database.

## Accounts

### `auth`: sign-in

- **Files:** `guidelines.js` (the user agreement and who accepted it), `sign-in.js` (welcome screen and form), `session.js`
  (who is signed in, opening the portal, signing out), `new-password.js` (replaces a temporary password).
- **Data:** `profiles`, `agreement_acceptances`, `accept_agreement()`, and Supabase sign-in.
- **Needs:** `profile` for the name in the top bar, `notifications`, and `reports`, whose drafts it clears on signing out.
- **Keep in step:** the section "Privacy and Data Protection" is also in `privacy.html`. A test compares them.

### `profile`: the user's own details

- **Files:** `id-photos.js` (picture links, name and picture in the top bar), `profile-settings.js` (changing the picture,
  name, username and password, on the Settings page).
- **Data:** `profiles`, the bucket `id-photos`, and the server function `manage-students` for a new username.
- **Needs:** `students` for calling the server function.

### `students`: Student Accounts

- **Files:** `student-accounts.js` (the page, and the dialog that generates accounts).
- **Data:** `student_directory()`, `section_options()`, `move_student()`, and the server function `manage-students`.
- **Needs:** `profile` for pictures.

### `admin`: administrators only

- **Files:** `users.js` (User Management), `teacher-accounts.js` (adding a teacher), `activity-logs.js` (Activity Logs).
- **Data:** `activity_log`, `admin_user_list()`, `admin_update_user()`, `move_student()`, `section_options()`,
  `clear_activity_log()`, and the server function `manage-students`.
- **Needs:** `students` for generating accounts, `notifications` for system notices, `profile` for pictures.

### `settings`: Settings

- **Files:** `settings.js` (the page), `privacy-settings.js` (the Privacy section).
- **Data:** `report_recipients()`. The rest belongs to `profile`.
- **Needs:** `profile`, `notifications`, and `reports` for writing to the administrators.
- **Keep in step:** each line under "Who sees what" describes a rule in the database. Change both together.

## Communication

### `announcements`: Announcements

- **Files:** `announcements.js` (the page and its feed), `school-banner.js` (school photos), `post-dialog.js` ("Make a post"),
  `post-sections.js` (one post to several classes), `class-announcements.js` (the announcements of a class or subject).
- **Data:** `announcements`, `assignments`, `schedule_changes`, `classes`, `subject_classes`, `teaching_classes()`, and the
  bucket `post-files`.
- **Needs:** `classes`, `subjects`, `assignments`, and `schedules` for the schedule-change form.

### `notifications`: bell and system notices

- **Files:** `notifications.js` (bell, panel, and the "new" badges everywhere), `system-notice.js` (notices written by an
  administrator).
- **Data:** `notifications`, `admin_broadcast()`. Only the database writes notifications; users read them and mark them read.
- **Needs:** `admin` for the list of accounts. Opening a notification tells its feature what to show, through variables such
  as `pendingEventOpen`.

### `reports`: Reports and Suggestions

- **Files:** `reports.js` (page and tabs), `report-form.js` (sending), `my-reports.js` (the sender's own), `report-cases.js`
  (reading and answering, for staff).
- **Data:** `reports`, `report_list()`, `update_report()`, `delete_report()`, `report_recipients()`, `share_report_name()`, and
  the bucket `report-evidence`.
- **Needs:** nothing from other features.

## Classes

### `classes`: Class Management

- **Files:** `class-state.js` (what is loaded and open, shared with the next three features), `class-list.js` (list, new class,
  joining), `class-workspace.js` (one class and its sections), `class-overview.js`, `class-officers.js`, `co-teachers.js`,
  `class-reports.js` (PDF, CSV and Google Sheets), `class-helpers.js`, `class-actions.js` (the one click handler of the page).
- **Data:** `classes`, `class_members`, `subjects`, `subject_classes`, `assignment_completions`, `assignment_scores`,
  `attendance`, `announcements`, `active_schedules`, `activity_log`, `join_class()`, `class_roster()`,
  `class_teacher_list()`, `class_teacher_subjects()`, `add_co_teacher()`, `remove_class_teacher()`.
- **Needs:** `subjects`, `assignments`, `attendance` and `announcements` for its sections, `schedules` for room names, and
  `notifications` for badges.

### `subjects`, `assignments`, `attendance`: sections of a class

They draw parts of the Class Management page and share its state in `class-state.js`.

| Feature | Files | Data |
|---|---|---|
| `subjects` | `my-subjects.js` (a teacher's own), `class-subjects.js` (in one class), `subject-workspace.js` (one subject across classes) | `subjects`, `subject_classes`, `assignments`, `announcements` |
| `assignments` | `assignment-list.js`, `assignment-details.js`, `assignment-scores.js`, `assignment-status.js` | `assignments`, `assignment_completions`, `assignment_scores`, `class_members`, `subject_classes`, `class_roster()`, `class_completion_counts()` |
| `attendance` | `attendance.js` | `attendance`, `class_roster()`, `class_attendance_dates()` |

- **Needs:** `classes`; `subjects` and `assignments` also use `announcements` and each other.

## Time and place

### `schedules`: Class Schedules and My Schedule

- **Files:** `class-schedules.js` (the staff page), `schedule-categories.js` (Regular, Shortened and so on, and downloads),
  `exams.js`, `rooms.js`, `schedule-changes.js` (suspensions and time changes, and today's timetable), `my-schedule.js`.
- **Data:** `schedules`, `active_schedules`, `schedule_categories`, `schedule_changes`, `exam_assignments`, `rooms`, `events`,
  `activate_schedule_category()`, `room_availability()`, `section_options()`, `teacher_directory()`.
- **Needs:** `planner` for the personal calendar, `classes`, `events` for weekday names, `announcements`, and `campus-map`,
  which it redraws after a change.
- `active_schedules` is a view: the schedules of the one category in use. My Schedule, the dashboard and the map read it.

### `events`: Event Calendar

- **Files:** `events.js`.
- **Data:** `events`, `event_managers`, `can_manage_events()`, `event_manager_list()`, `grant_event_access()`,
  `room_availability()`.
- **Needs:** `schedules` for rooms, `announcements` for the choice of audience, `notifications` for badges.

### `campus-map`: Campus Map

- **Files:** `campus-map.js` (the page and Room Availability), `campus-map-2d.js` (the flat map), `campus-map-3d.js` and
  `campus-map-3d-model.js` (the 3D view), `campus-offices.js` (offices that open and close).
- **What the maps draw**, shared by both views: `campus-places.js` (where every place is, with the rows of rooms in
  `MAP_WINGS` and the buildings without a name in `MAP_UNNAMED`), `campus-buildings.js` (roofs, walls, doors) and
  `campus-scenery.js` (ground, trees, benches).
- **Data:** `rooms`, `offices`, `active_schedules`, `exam_assignments`, `events`, `schedule_changes`, `room_availability()`.
- **Needs:** `schedules` for rooms, categories and changes, `events` for weekday names, `notifications` for how often to refresh.
- **Good to know:** positions follow the official campus layout. Heights, doors and windows are estimates, for looks only.
  A building with several rooms has one roof in `MAP_ROOFS`; the rooms are separate places under it. In the 3D view a name
  stands on one point over its building and never moves: where it would cover another name, only its marker shows
  (`map3dPlaceNames`). The colour and the width of the line around the selected place are set once in `campus-map.css`
  (`--selected`), for both views, the legend and the room list.

## Personal tools

### `dashboard`: Dashboard

- **Files:** `dashboard.js` (its data) and `ui/src/pages/dashboard.tsx` (the page).
- **Data:** `events`. The rest comes from the features it needs.
- **Needs:** `planner`, `schedules` for today's classes, `announcements` for the feed.

### `planner`: to-do list, cork board, personal calendar

- **Files:** `planner-data.js`, `todo-list.js` and `cork-board.js` (shown on the dashboard), `personal-calendar.js` (shown on
  My Schedule).
- **Data:** `planner_items`, `events`. The personal calendar is kept in the browser.
- **Needs:** `schedules`, which it redraws after a change.

### `study`: Flashcards & Quiz

- **Files:** `study-data.js` (saving and syncing), `study-home.js` (sets, shared sets, history), `study-sets.js` (making and
  editing), `study-folders.js`, `study-review.js`, `study-quiz.js`, `study-actions.js` (the one click handler of the page).
- **Data:** `study_sets`, `study_shares`, `study_folders`, `study_folder_sets`, `share_study_set()`, `study_share_targets()`.
  Sets are saved in the browser first and then in the account.
- **Needs:** `notifications` for badges.

### `lost-and-found` and `tutoring`

| Feature | Files | Data | Needs |
|---|---|---|---|
| `lost-and-found` | `lost-and-found.js` | `lost_found`, the bucket `lost-found-photos` | `announcements`, `notifications` |
| `tutoring` | `tutoring.js` | `tutoring_listings` | `notifications` |

## Shared code

| File in `src/shared/` | Holds |
|---|---|
| `utils/html.js` | `safe`, `safeAttr`, tables, icons, message boxes, placeholders, initials, plurals |
| `utils/time.js` | Reading, comparing and showing times and dates |
| `utils/logic.js` | Rules without page code: permissions, usernames, due dates, today's class, search. Tested |
| `utils/csv.js` | CSV lines and file downloads |
| `ui/dialogs.js` | Yes/no questions (`askConfirm`) and form dialogs (`openAppDialog`) |
| `ui/notices.js` | Short messages in the middle of the screen (`toast`) |
| `ui/forms.js` | Labels, field values, status messages, busy buttons |
| `ui/theme.js` | Light and dark mode |
| `ui/workspace.js` | Arrow keys in list-and-detail pages |
| `ui/activity-table.js` | The activity log as a table |
| `services/people.js` | Names and roles by account |
| `services/photos.js` | Shrinking, uploading and showing pictures |
| `services/post-files.js` | Pictures and files on posts |
| `services/pdf.js` | PDF reports |
| `services/export.js` | CSV files and Google Sheets |

Some helpers in `html.js` and `time.js` have names that start with `class`, such as `classIcon` and `classNiceDate`. They
came from Class Management and are now used everywhere.

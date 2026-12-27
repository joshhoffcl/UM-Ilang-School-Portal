# Features

What people can do on each page of EduCentral, and who may do it. The files behind a feature are in
[MODULES.md](../architecture/MODULES.md).

## Who uses the portal

- **Students** see what is meant for their class, section and level.
- **Teachers** post, run their classes and keep the schedules.
- **Administrators** are teachers with full access. They also manage the accounts and read the Activity Logs.
- **Moderators** are teachers who also handle escalated reports.

The school makes the accounts; the website has no sign-up page.

### Permissions

An administrator can switch each permission on or off for one account, in User Management. The table shows what an account
may do as long as nobody changes it. "–" means that the role can never have it. Administrators have every permission.

| Area | Permission | Teachers | Students |
|---|---|---|---|
| Announcements | Post announcements for the whole school | Yes | – |
| Announcements | Post and edit class announcements. Students: also assignments, for their own class only | Yes | No |
| Announcements | Post schedule changes. Students: for their own section only | Yes | No |
| Campus Map | Open and close the Registrar, SAO and Cashier offices | No | – |
| Class Management | Open and use Class Management | Yes | Yes |
| Event Calendar | Add and edit school events | Yes | No |
| Lost and Found | Report a lost or found item | Yes | Yes |
| Lost and Found | Review and approve reported items | No | – |
| Reports and Suggestions | Send reports and suggestions | Always | Yes |
| Reports and Suggestions | Review and answer reports | No | – |
| Schedules and Rooms | Add, change and remove class schedules, rooms and exams | Yes | – |
| Student Accounts | Create, reset and remove student accounts | Yes | – |
| Tutoring | Offer tutoring sessions | Yes | Yes |
| Tutoring | Approve or reject tutoring offers | No | – |

## Signing in

- Everyone signs in with an email address or username, and a password.
- Before the first visit, and after every new version, people read and accept the user agreement.
- An account with a temporary password is asked to choose a new one.

## Main pages

### Dashboard

The first page after signing in: the day in one sentence, the next class, the next event, today's classes and the latest
announcements. Everyone also has a private to-do list with due dates and a private cork board for notes.

### Announcements

- One list of school announcements, class announcements, assignments and schedule changes, with filters. Pinned posts come
  first. Teachers can pin a post.
- "Make a post" offers only the kinds of post the account may make. School announcements go to everyone, Junior High or
  Senior High. A class post can go to several classes at once.
- A post can hold up to 10 pictures or files of 10 MB each.

### Event Calendar

- Events, club days and holidays in a month view, for everyone, Junior High or Senior High.
- An event can use a room. The Campus Map then shows that room as occupied.
- Teachers can let single students add events, with "Student access".

## Classes

### Class Management

Teachers create classes and share the class code. A student joins with that code and can be in only one class. The teacher
who created a class is its owner and can add other teachers. A class has these sections:

| Section | Who sees it | What it is for |
|---|---|---|
| Overview | Everyone in the class | Deadlines, progress, today's attendance and announcements |
| Assignments | Everyone in the class | Assignments, activities, practice quizzes, reviewers and performance tasks. Students mark them as completed; teachers follow the progress and enter scores |
| Subjects | Everyone in the class | The subjects of the class, with their teachers |
| Attendance | Teachers, and officers allowed to take it | One sheet for each day: Present, Late, Absent or Excused |
| Students & Officers | Teachers | Naming officers, letting one take attendance, removing a student |
| Teachers | The owner | Adding and removing other teachers, and choosing their subjects |
| Activity log | Teachers | Who changed what in this class |

Downloads for teachers: the class overview as PDF; attendance as PDF, CSV or Google Sheets; progress and scores as CSV or
Google Sheets.

### My Schedule

What is on right now, today's classes, changes, exam rooms and the week. Below it is a personal calendar for the user's own
activities.

### Class Schedules (teachers)

- The timetable of each section, with rooms and teachers. A room, teacher or section that is already busy cannot be used
  twice at the same time.
- Exam rooms, and changes such as a suspended class or another time.
- Schedule categories, such as Regular and Shortened. Exactly one is in use, and it decides what My Schedule, the dashboard
  and the Campus Map show. Only administrators manage the categories.
- Downloads as CSV or Google Sheets.

### Student Accounts (teachers)

- Generate 1 to 100 accounts for a section at once. The passwords are shown only once, with a CSV download.
- Move a student to another section, reset a password, or remove an account.

## Campus

### Campus Map

- The campus as a flat map and in 3D, with search. Places can be opened for details, such as their rooms.
- Room Availability shows for a chosen date and time whether a room is Free, Occupied, Suspended, Not open to students or
  Not set up yet.
- Accounts with the permission open and close the Registrar, SAO and Cashier offices; everyone sees it at once.
- Positions follow the official campus layout. Heights, doors and windows are estimates.
- Where the school asked for something other than the layout prints, the map follows the school: the long classroom building
  has nine rooms of equal width, with the Extension as the fifth; the POD Office is now the OSA Office; and a building without
  a name stands between the Restroom and the Industrial Building.
- A room, also the Extension, is Not set up yet until staff add its record with the button in its details.

### Lost and Found

Everyone can report a lost or found item, with an optional photo. A reviewer approves it before others see it; items from
reviewers appear at once. Every teacher can mark an item as returned.

## Study

### Flashcards & Quiz

- Make sets of cards, put them in folders, review them and sort them into "Got it" and "Still learning".
- Take a quiz on all cards or a part of them: multiple choice, typed answers or both. Earlier results stay in the history.
- Share a set with people, with whole sections, or with everyone. For students, "everyone" is their own grade level. Others
  can review, quiz and copy a shared set, but not change it.

### Tutoring

Students and teachers offer to tutor a subject. A reviewer approves an offer before others see it. Reviewers can mark any
offer as full, and teachers their own.

## Feedback

### Reports and Suggestions

- Send a report or a suggestion to one member of staff, to the administrators, or to any staff who review reports. A photo
  can be added.
- The sender can stay anonymous. They can share their name later, but cannot take that back.
- Staff answer and set the status: New, In review, Resolved. An escalated report is only for guidance and administrative
  staff.
- The page asks people in danger to tell an adult in person first. It is not an emergency service.

## Account

### Settings

Name, picture, username, password, theme, and what the account may do. The Privacy section says who sees what.

### Notifications

The bell shows what is new for the user, such as announcements, assignments, schedule changes, and answers to their reports
and Lost and Found items. Administrators can send a system notice to everyone, to teachers, to students or to chosen people.

### User Management (administrators)

Search accounts, change names, titles, sections and permissions, make someone an administrator or moderator, add teachers,
and generate student accounts.

### Activity Logs (administrators)

Who did what, and when, with filters and a CSV download. Administrators can also clear the logs.

## Limits to know

- **Google Sheets export works only on the published website.** Google accepts the sign-in from no other address.
- **The personal calendar and the quiz history stay in one browser.** They are not saved to the account.
- **Notifications appear only inside the portal.** It sends no email and no messages to the phone.
- **There are no private messages** between users.
- **Two clocks.** Today's classes, schedule changes and whether work is late follow the school's clock (Asia/Manila). The
  attendance sheet, the calendars and the Campus Map take today's date from the device, so its date and time zone must be
  right.

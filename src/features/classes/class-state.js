// class-state.js: what the Classes page has loaded and has open, shared by the classes, subjects, assignments,
// attendance and co-teachers files.

// ======================================================================
// 1. Settings and page state
// ======================================================================
// Attendance choices, in the order they appear on the attendance sheet.
const ATTENDANCE_STATUS = ["Present", "Late", "Absent", "Excused"];
// Number of colour themes for class cards (ctone-0 to ctone-4 in style.css).
const CLASS_TONES = 5;
// Short month names for the date blocks on tasks.
const CLASS_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// [stored value, label]; values match what the earlier version saved in assignments.task_type.
const TASK_TYPES = [["Assignment", "Assignment"], ["Activity", "Activity"], ["Quiz", "Practice quiz"], ["Exam", "Exam reviewer"], ["Performance Task", "Performance task"]];
// Suggested officer titles. Teachers can still type any title.
const OFFICER_TITLES = ["President", "Vice President", "Secretary", "Treasurer", "Auditor", "Public Information Officer", "Sergeant-at-Arms"];

// Class list page: the classes this user can see, and how the list is searched, filtered and sorted.
let classCache = [];
// Student only: their class_members row per class id (officer status and permissions).
let classMemberships = {};
let classQuery = "";
let classFilter = "all";
let classSort = "newest";

// Class workspace: the open class, what this user may do in it, and the visible section.
let openClass = null;
let classAccess = null;
let classSection = "overview";
// Tasks of the open class (null until loaded) and this student's scores by task id.
let classTasks = null;
let classScores = {};
// An assignment to open once the list has loaded (from the Announcements feed).
let classOpenTask = "";
// Search, due-date filter and subject filter on the Assignments section.
let classTaskFilter = "all";
let classTaskQuery = "";
let classTaskSubject = "all";
// Subjects linked to the open class.
let classSubjects = [];
let classDone = null;        // student: Set of assignment ids they submitted; null = could not load
let classStarted = null;     // student: Set of assignment ids they started but not submitted (completed_at null)
// Set by a notification (notifications.js): the class and tab to open once the class list has loaded.
let pendingClassOpen = null;
let classDoneCounts = null;  // teacher: { assignment_id: students done }; null = could not load
// Teacher: number of students in the open class, used for completion percentages.
let classStudentCount = 0;
// Announcements currently on screen, kept so one can be edited.
let classAnnRows = [];

// Subjects: the teacher's own subjects, the open subject workspace, and its visible section.
let mySubjects = [];
let openSubject = null;
let subjectSection = "overview";

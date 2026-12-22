// The portal's plain scripts (../src) that these pages use. They load first and share one global scope.
type Room = { name: string; building?: string | null } | null
type Task = { id: string; title: string; due_date: string | null; done: boolean; created_at: string }
type Note = { id: string; title: string; body: string | null }
type SchoolEvent = { title: string; event_date: string }
type TodayClass = { id: string; subject: string; section: string; room: Room; start_time: string; end_time: string; suspended: boolean; reason: string; changed: boolean; note: string }
type Today = { classes: TodayClass[] | null; closed: string | null; closures: string[]; changesFailed: boolean }
type FeedItem = {
  key: string; kind: "announcement" | "assignment" | "change"; title: string; body: string; by: string; sections: string[]
  row: { created_at: string; pinned?: boolean; class_id?: string | null; audience?: string; subjects?: { name: string } | null }
}

declare const currentRole: string
declare const currentProfile: { full_name?: string } | null
declare const plannerTasks: Task[]
declare const plannerNotes: Note[]
declare const plannerItemsState: "" | "loading" | "ready" | "error"
declare const FEED_BADGES: Record<FeedItem["kind"], string>
declare const SCHOOL_TIME_ZONE: string

declare function showPage(page: string): void
declare function greetingWord(): string
declare function firstName(name?: string): string
declare function schoolNow(): { date: string; day: string; minutes: number }
declare function daySummary(classes: TodayClass[] | null, closed: string | null, openTodos: number | null, minutes: number): string
declare function nextClass(rows: TodayClass[], minutes: number): { row: TodayClass; now: boolean } | null
declare function dueTodos(tasks: Task[], today: string): { due: string; late: string }
declare function time12(value: string): string
declare function plannerNiceDate(value: string): string
declare function postedAt(value: string): string
declare function isNewPost(value: string): boolean
declare function audienceLabel(value?: string): string
declare function openFeedItem(key: string): void
declare function openNoteEditor(note: Note | null): void
declare function loadPlannerItems(): Promise<void>
declare function addTask(title: string, due: string | null): Promise<boolean>
declare function setTask(id: string, change: Partial<Task>): Promise<void>
declare function deleteTask(id: string): Promise<void>
declare function loadTodaySchedule(): Promise<Today>
declare function loadNextEvent(): Promise<SchoolEvent | null | false>
declare function loadFeedItems(): Promise<FeedItem[] | null>

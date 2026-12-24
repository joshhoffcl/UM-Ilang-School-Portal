import { useEffect, useState, type ReactNode } from "react"
import { CloudAlertIcon, FilterIcon, PinIcon, PlusIcon, XIcon } from "lucide-react"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

// In this file undefined means still loading, and null (false for the next event) means it could not be loaded.

const SCROLL = "min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin] max-[1100px]:max-h-[360px]"
// Short lists show in full on phones, so the page is the only thing that scrolls.
const SCROLL_SHORT = SCROLL + " max-[760px]:max-h-none"
const CLICK = matchMedia("(pointer: coarse)").matches ? "Tap" : "Click"

export function Dashboard() {
  const [today, setToday] = useState<Today>()
  const [event, setEvent] = useState<SchoolEvent | null | false>()
  const [feed, setFeed] = useState<FeedItem[] | null>()
  const [, tick] = useState(0)

  const loadToday = () => { setToday(undefined); loadTodaySchedule().then(setToday) }
  const loadFeed = () => { setFeed(undefined); loadFeedItems().then(setFeed) }
  useEffect(() => {
    loadToday()
    loadFeed()
    loadNextEvent().then(setEvent)
    // Keep "Now" and "Next class" right while the page stays open.
    const timer = setInterval(() => tick((n) => n + 1), 60000)
    return () => clearInterval(timer)
  }, [])

  return (
    <>
      <DayHeader today={today} event={event} feed={feed} />
      <div className="grid min-h-0 min-w-0 flex-1 gap-4 min-[900px]:grid-cols-2">
        <Column>
          <TodoCard />
          <Panel title="Today's Classes" action={<More page="my-schedule">My schedule</More>}>
            <TodayClasses today={today} retry={loadToday} />
          </Panel>
        </Column>
        <Column>
          <CorkBoard />
          <Panel title="Latest Announcements" action={<More page="announcements">See all</More>}>
            <Feed items={feed} retry={loadFeed} />
          </Panel>
        </Column>
      </div>
    </>
  )
}

function Column({ children }: { children: ReactNode }) {
  return <div className="grid min-h-0 min-w-0 content-start gap-4 min-[1101px]:grid-rows-[minmax(0,1.4fr)_minmax(0,1fr)] min-[1101px]:content-stretch">{children}</div>
}

function Panel({ title, action, children, id }: { title: string; action: ReactNode; children: ReactNode; id?: string }) {
  return (
    <Card id={id} tabIndex={id ? -1 : undefined} role="region" aria-label={title} className="min-h-0 min-w-0 gap-2">
      <CardHeader className="items-center">
        <CardTitle><h3 className="m-0 text-lg leading-snug font-semibold">{title}</h3></CardTitle>
        <CardAction className="row-span-1 self-center">{action}</CardAction>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col">{children}</CardContent>
    </Card>
  )
}

function More({ page, children }: { page: string; children: ReactNode }) {
  return <Button variant="outline" className="max-sm:h-11" onClick={() => showPage(page)}>{children}</Button>
}

function Rows({ n }: { n: number }) {
  return (
    <div className="grid gap-2.5" role="status" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-12" />)}
    </div>
  )
}

function Failed({ children, retry }: { children: ReactNode; retry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-2 text-muted-foreground" role="alert">
      <CloudAlertIcon className="size-5" aria-hidden />{children}
      <Button variant="outline" className="max-sm:h-11" onClick={retry}>Try again</Button>
    </div>
  )
}

const Empty = ({ children }: { children: ReactNode }) => <p className="m-0 py-3 text-sm text-muted-foreground">{children}</p>

// ---------------------------------------------------------------- Today's sentence and the four stat cards

function DayHeader({ today, event, feed }: { today?: Today; event?: SchoolEvent | null | false; feed?: FeedItem[] | null }) {
  const date = new Date().toLocaleDateString("en-US", { timeZone: SCHOOL_TIME_ZONE, weekday: "long", month: "long", day: "numeric" })
  const hello = `${greetingWord()}, ${firstName(currentProfile?.full_name)}.`
  const loading = !today || event === undefined || feed === undefined || !["ready", "error"].includes(plannerItemsState)

  let summary = hello
  let tiles: ReactNode = null
  if (!loading) {
    const now = schoolNow()
    const tasks = plannerItemsState === "ready" ? plannerTasks : null
    summary += " " + daySummary(today.classes, today.closed, tasks && tasks.filter((t) => !t.done).length, now.minutes)

    const next = today.closed === null ? nextClass((today.classes || []).filter((c) => !c.suspended), now.minutes) : null
    const row = next?.row
    const classDetails = row && [currentRole === "teacher" && row.section, next.now ? "until " + time12(row.end_time) : time12(row.start_time), row.room ? row.room.name : "room to be announced"].filter(Boolean).join(", ")
    const open = tasks && tasks.filter((t) => !t.done).length
    const due = dueTodos(tasks || [], now.date)
    const fresh = feed && feed.filter((item) => isNewPost(item.row.created_at)).length
    tiles = (
      <>
        <Tile label={next?.now ? "Now" : "Next class"} name={row ? row.subject : !today.classes ? "Not available" : "None left today"} onClick={() => showPage("my-schedule")}>
          {classDetails || (today.closed !== null ? "Classes are suspended" : today.classes ? "See the week" : FAILED)}
        </Tile>
        <Tile label="Next event" name={event ? event.title : event === null ? "None coming up" : "Not available"} onClick={() => showPage("calendar")}>
          {!event ? (event === null ? "Open the calendar" : FAILED) : event.event_date === now.date ? "Today" : plannerNiceDate(event.event_date)}
        </Tile>
        <Tile label="To-dos" name={open === null ? "Not available" : open ? open + " to do" : "All done"} onClick={focusTodos}>
          {due.late ? <strong className="font-semibold text-destructive">{due.late}</strong> : due.due || (open === null ? FAILED : open ? "None due today" : "Nothing left on your list")}
        </Tile>
        <Tile label="Announcements" name={fresh == null ? "Not available" : fresh ? fresh + " new" : "Nothing new"} onClick={() => showPage("announcements")}>
          {fresh == null ? FAILED : "In the last 3 days"}
        </Tile>
      </>
    )
  }

  return (
    <header className="day-head">
      <h2>{date}</h2>
      <p id="day-summary" aria-live="polite">{summary}</p>
      <ul id="day-facts" aria-busy={loading} className="m-0 mt-2 grid list-none grid-cols-2 gap-2 p-0 min-[1001px]:grid-cols-4 min-[1001px]:gap-3">
        {loading ? [1, 2, 3, 4].map((n) => <li key={n} aria-hidden><Skeleton className="h-[88px] rounded-xl" /></li>) : tiles}
      </ul>
    </header>
  )
}

const FAILED = "Could not be loaded"

function focusTodos() {
  const box = document.getElementById("dashboard-todo")
  box?.scrollIntoView({ behavior: "smooth", block: "nearest" })
  box?.focus({ preventScroll: true })
}

function Tile({ label, name, onClick, children }: { label: string; name: string; onClick: () => void; children: ReactNode }) {
  return (
    <li className="m-0 grid min-w-0 p-0">
      <Button variant="outline" onClick={onClick} className="grid h-full min-h-[88px] w-full content-center justify-stretch gap-0.5 rounded-xl bg-card px-4 py-2.5 text-left leading-snug font-normal whitespace-normal max-sm:px-3">
        <span className="text-muted-foreground">{label}</span>
        <strong className="line-clamp-2 text-base leading-snug font-semibold break-words" title={name}>{name}</strong>
        <span className="line-clamp-2 text-muted-foreground">{children}</span>
      </Button>
    </li>
  )
}

// ---------------------------------------------------------------- To-do list

const FILTERS = { all: "All", active: "Active", overdue: "Overdue", completed: "Completed" }
type Filter = keyof typeof FILTERS
const NO_TASKS: Record<Filter, string> = {
  all: "No tasks yet. Use Add to write your first one.",
  active: "Nothing left to do. Nice work!",
  overdue: "No overdue tasks.",
  completed: "No completed tasks yet.",
}

function TodoCard() {
  const [filter, setFilter] = useState<Filter>("all")
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState("")

  const now = schoolNow().date
  const overdue = (t: Task) => !t.done && !!t.due_date && t.due_date < now
  // Active first (nearest due date first, then undated), completed last.
  const shown = plannerTasks
    .filter((t) => filter === "all" || (filter === "active" ? !t.done : filter === "overdue" ? overdue(t) : t.done))
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.due_date || "9999").localeCompare(b.due_date || "9999") || a.created_at.localeCompare(b.created_at))

  const actions = (
    <div className="flex items-center gap-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant={filter === "all" ? "ghost" : "secondary"} size="icon" className="max-sm:size-11 pointer-coarse:size-11" aria-label="Filter tasks" title="Filter tasks"><FilterIcon /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuRadioGroup value={filter} onValueChange={(value) => setFilter(value as Filter)}>
            {Object.entries(FILTERS).map(([key, label]) => <DropdownMenuRadioItem key={key} value={key} className="py-1.5">{label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button className="max-sm:h-11" aria-expanded={adding} onClick={() => setAdding(!adding)}><PlusIcon />Add</Button>
    </div>
  )

  return (
    <Panel id="dashboard-todo" title="To-Do List" action={actions}>
      <p aria-live="polite" className="m-0 text-sm text-muted-foreground">{filter !== "all" && `Showing: ${FILTERS[filter]}`}</p>
      {adding && (
        <TaskForm
          onSave={async (title, due) => {
            const saved = await addTask(title, due)
            // A new task would be hidden by these two filters.
            if (saved && (filter === "completed" || filter === "overdue")) setFilter("all")
            return saved
          }}
        />
      )}
      <div className={SCROLL}>
        {plannerItemsState === "error" ? <Failed retry={loadPlannerItems}>Could not load your tasks.</Failed>
          : plannerItemsState !== "ready" ? <Rows n={3} />
          : !shown.length ? <Empty>{NO_TASKS[filter]}</Empty>
          : (
            <ul className="m-0 list-none p-0">
              {shown.map((task) => (
                <li key={task.id} className="m-0 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b px-1 py-1.5 last:border-b-0">
                  {task.id === editing ? (
                    <TaskForm
                      task={task}
                      onCancel={() => setEditing("")}
                      onSave={async (title, due) => { setEditing(""); await setTask(task.id, { title, due_date: due }); return true }}
                    />
                  ) : (
                    <>
                      <Checkbox id={"task-" + task.id} className="size-5 after:-inset-x-[13px] after:-inset-y-[13px]" checked={task.done} onCheckedChange={(done) => setTask(task.id, { done: done === true })} />
                      <div className="flex min-w-0 flex-[1_1_140px] flex-wrap items-center gap-x-2.5 max-sm:basis-24 max-sm:flex-col max-sm:items-start">
                        <label htmlFor={"task-" + task.id} className={"m-0 min-w-0 flex-[1_1_140px] cursor-pointer py-1 text-base font-semibold break-words max-sm:flex-none max-sm:pb-0 " + (task.done ? "text-muted-foreground line-through" : "text-foreground")}>{task.title}</label>
                        {task.due_date && (
                          <span className={"text-xs " + (overdue(task) ? "font-semibold text-destructive" : "text-muted-foreground")}>{overdue(task) && "Overdue · "}{plannerNiceDate(task.due_date)}</span>
                        )}
                      </div>
                      <span className="ml-auto flex gap-0.5 text-muted-foreground">
                        <Button variant="ghost" size="sm" className="max-sm:h-11" aria-label={`Edit "${task.title}"`} onClick={() => setEditing(task.id)}>Edit</Button>
                        <Button variant="ghost" size="icon-sm" className="max-sm:size-11 pointer-coarse:size-11" aria-label={`Delete "${task.title}"`} onClick={() => deleteTask(task.id)}><XIcon /></Button>
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
      </div>
    </Panel>
  )
}

// Adds a task, or edits one when it is given.
function TaskForm({ task, onSave, onCancel }: { task?: Task; onSave: (title: string, due: string | null) => Promise<boolean>; onCancel?: () => void }) {
  const [invalid, setInvalid] = useState(false)
  const [saving, setSaving] = useState(false)
  return (
    <form
      noValidate
      className="m-0 mb-2 flex w-full max-w-none flex-wrap gap-1.5 px-1 pt-1"
      onSubmit={async (event) => {
        event.preventDefault()
        const form = event.currentTarget
        const name = form.elements.namedItem("name") as HTMLInputElement
        const title = name.value.trim()
        setInvalid(!title)
        if (title) {
          setSaving(true)
          const saved = await onSave(title, (form.elements.namedItem("deadline") as HTMLInputElement).value || null)
          setSaving(false)
          if (saved) form.reset()
        }
        name.focus()
      }}
    >
      <Input name="name" autoFocus required maxLength={200} autoComplete="off" className="h-9 flex-[1_1_180px] max-sm:h-11" placeholder="What do you need to do?" aria-label={task ? "Task" : "New task"} aria-invalid={invalid} defaultValue={task?.title} />
      <Input name="deadline" type="date" className="h-9 w-auto flex-[0_1_150px] max-sm:h-11" aria-label="Due date (optional)" title="Due date (optional)" defaultValue={task?.due_date || ""} />
      <Button type="submit" size="lg" className="max-sm:h-11" disabled={saving}>Save</Button>
      {onCancel && <Button variant="outline" size="lg" className="max-sm:h-11" onClick={onCancel} type="button">Cancel</Button>}
    </form>
  )
}

// ---------------------------------------------------------------- Today's classes

function TodayClasses({ today, retry }: { today?: Today; retry: () => void }) {
  if (!today) return <Rows n={2} />
  if (!today.classes) return <Failed retry={retry}>Could not load today's classes.</Failed>
  const teacher = currentRole === "teacher"
  return (
    <div className={SCROLL_SHORT}>
      {today.changesFailed && <Empty>Could not check for suspensions or room changes.</Empty>}
      {today.closures.map((reason, i) => (
        <Alert key={i} variant="destructive" className="mb-2"><AlertTitle>Classes are suspended today{reason ? ": " + reason : "."}</AlertTitle></Alert>
      ))}
      {!today.classes.length ? <Empty>No classes today.</Empty> : (
        <Table className="max-sm:block">
          <TableHeader className="max-sm:sr-only">
            <TableRow>
              <TableHead className="pl-1">Time</TableHead><TableHead>Subject</TableHead>{teacher && <TableHead>Section</TableHead>}<TableHead>Room</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="max-sm:block">
            {today.classes.map((c) => {
              const cut = c.suspended ? "text-muted-foreground line-through" : ""
              return (
                <TableRow key={c.id} className="max-sm:block max-sm:py-2.5">
                  <TableCell className={"py-2.5 pl-1 tabular-nums max-sm:block max-sm:p-0 max-sm:text-muted-foreground " + cut}>{time12(c.start_time)} to {time12(c.end_time)}</TableCell>
                  <TableCell className="py-2.5 whitespace-normal max-sm:block max-sm:p-0 max-sm:text-base max-sm:font-semibold">
                    <span className={"mr-1.5 " + cut}>{c.subject}</span>
                    {c.suspended ? <Badge variant="destructive">Suspended</Badge> : c.changed && <Badge variant="secondary">Changed</Badge>}
                    {c.reason && <span className="ml-1.5 text-muted-foreground">{c.reason}</span>}
                  </TableCell>
                  {teacher && <TableCell className="py-2.5 max-sm:inline max-sm:p-0 max-sm:after:content-['_·_']">{c.section}</TableCell>}
                  <TableCell className={"py-2.5 max-sm:inline max-sm:p-0 " + cut}>{c.room ? c.room.name + (c.room.building ? ` (${c.room.building})` : "") : "To be announced"}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Cork board: the portal's own look and note dialog

function CorkBoard() {
  const message = plannerItemsState === "error" ? "Could not load your notes."
    : plannerItemsState !== "ready" ? "Loading your notes..."
    : !plannerNotes.length ? `No notes yet. ${CLICK} anywhere on the board to pin one.` : ""
  const hint = <span className="flex items-center gap-1 text-xs text-muted-foreground"><PlusIcon className="size-3.5" aria-hidden />{CLICK} the board to pin a note</span>
  return (
    <Panel title="Cork Board" action={hint}>
      <div
        id="cork-notes"
        className="cork-surface min-h-[180px] flex-1"
        role="button"
        tabIndex={0}
        aria-label="Cork board. Press Enter to pin a new note."
        onClick={() => openNoteEditor(null)}
        onKeyDown={(event) => {
          if ((event.key === "Enter" || event.key === " ") && event.target === event.currentTarget) {
            event.preventDefault()
            openNoteEditor(null)
          }
        }}
      >
        {message ? <p className="cork-empty">{message}</p> : plannerNotes.map((note, i) => (
          <button
            key={note.id}
            type="button"
            className={"cork-paper tone-" + (i % 4)}
            style={{ "--tilt": [-2, 1.5, -1, 2.5][i % 4] + "deg" } as React.CSSProperties}
            aria-label={`Note: ${note.title}. Open to edit.`}
            onClick={(event) => { event.stopPropagation(); openNoteEditor(note) }}
          >
            <span className="cork-pin" aria-hidden />
            <strong>{note.title}</strong>
            {note.body && <span className="cork-text">{note.body}</span>}
          </button>
        ))}
      </div>
    </Panel>
  )
}

// ---------------------------------------------------------------- Latest announcements

function Feed({ items, retry }: { items?: FeedItem[] | null; retry: () => void }) {
  if (items === undefined) return <Rows n={3} />
  if (!items) return <Failed retry={retry}>Could not load announcements.</Failed>
  if (!items.length) return <Empty>No announcements yet.</Empty>
  return (
    <div className={SCROLL_SHORT}>
      {items.slice(0, 3).map(({ key, kind, title, body, by, sections, row }) => (
        <article key={key} className="grid gap-1 border-b px-1 py-2.5 last:border-b-0">
          <div className="flex flex-wrap gap-1.5">
            {isNewPost(row.created_at) && <Badge className="bg-(--sky) text-(--on-primary)">New</Badge>}
            <Badge variant="outline">{FEED_BADGES[kind]}</Badge>
            {row.pinned && <Badge variant="secondary"><PinIcon aria-hidden />Pinned</Badge>}
            {kind === "announcement" && !row.class_id && <Badge variant="secondary">{row.audience && row.audience !== "all" ? audienceLabel(row.audience) : "School-wide"}</Badge>}
            {sections.map((name) => <Badge key={name} variant="secondary">{name}</Badge>)}
            {row.subjects && <Badge variant="secondary" className="h-auto max-w-full whitespace-normal">{row.subjects.name}</Badge>}
          </div>
          <h4 className="m-0">
            <Button variant="link" className="h-auto justify-start p-0 text-left text-base leading-snug font-semibold whitespace-normal text-foreground max-sm:-my-[11px] max-sm:py-[11px]" onClick={() => openFeedItem(key)}>{title}</Button>
          </h4>
          <p className="m-0 text-sm text-muted-foreground"><time dateTime={row.created_at}>{postedAt(row.created_at)}</time>{by && " · " + by}</p>
          <p className="m-0 line-clamp-1 text-sm">{body}</p>
        </article>
      ))}
    </div>
  )
}

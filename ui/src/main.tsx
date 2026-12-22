import { flushSync } from "react-dom"
import { createRoot, type Root } from "react-dom/client"
import { Dashboard } from "@/pages/dashboard"
import "./index.css"

let root: Root | null = null

function draw() {
  root?.render(<Dashboard />)
}

function unmount() {
  root?.unmount()
  root = null
}

// Called by the portal's plain scripts. refresh() redraws after they change the planner's tasks or notes.
declare global {
  interface Window {
    educentralUi: { showDashboard: (box: HTMLElement) => void; refresh: () => void; unmount: () => void }
  }
}
window.educentralUi = {
  showDashboard(box) {
    unmount()
    root = createRoot(box)
    // At once, because showPage() moves focus to the page heading straight after.
    flushSync(draw)
  },
  refresh: draw,
  unmount,
}

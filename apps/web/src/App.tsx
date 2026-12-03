import { lazy } from "react"
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom"
import { ThemeProvider } from "./components/ui/theme-provider"
import { Toaster } from "./components/ui/toaster"
import { AuthProvider } from "./contexts/AuthContext"
import { Login } from "./pages/Login"
import { InviteAccept } from "./pages/InviteAccept"
import { ProtectedRoute } from "./components/ProtectedRoute"
import { AppShell, RequireRole } from "./shell/AppShell"

// Each page loads the first time it's opened (AppShell shows a blank page meanwhile), so signing
// in doesn't wait for every page's code.
const Home = lazy(() => import("./pages/Home").then((m) => ({ default: m.Home })))
const Devices = lazy(() => import("./pages/Devices").then((m) => ({ default: m.Devices })))
const History = lazy(() => import("./pages/History").then((m) => ({ default: m.History })))
const Bills = lazy(() => import("./pages/Bills").then((m) => ({ default: m.Bills })))
const Inbox = lazy(() => import("./pages/Inbox").then((m) => ({ default: m.Inbox })))
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })))


// Addresses from before P4-02: /dashboard/<page> is now /<page>.
const OLD_PATHS: Record<string, string> = { "": "/", live: "/", monitoring: "/devices", alerts: "/inbox", optimization: "/inbox" }
export function FromDashboard() {
  const { pathname, search } = useLocation()
  const rest = pathname.replace(/^\/dashboard\/?/, "")
  return <Navigate to={`${OLD_PATHS[rest] ?? `/${rest}`}${search}`} replace />
}

function App() {
  return (
    <AuthProvider>
      <ThemeProvider defaultTheme="dark" storageKey="ui-theme">
        <Router>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/invite/:token" element={<InviteAccept />} />
            <Route path="/dashboard/*" element={<FromDashboard />} />
            <Route path="/" element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
              <Route index element={<Home />} />
              <Route path="devices" element={<Devices />} />
              <Route path="history" element={<History />} />
              <Route
                path="bills"
                element={
                  <RequireRole roles={["owner", "manager"]}>
                    <Bills />
                  </RequireRole>
                }
              />
              <Route path="inbox" element={<Inbox />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Router>
        <Toaster />
      </ThemeProvider>
    </AuthProvider>
  )
}

export default App

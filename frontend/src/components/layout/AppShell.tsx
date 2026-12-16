import React, { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  Inbox,
  LogOut,
  MapPin,
  Menu,
  Package,
  Shield,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { SimulatedBadge } from "../ui/Badges";
import { ThemeToggle } from "../ui/ThemeToggle";

export const AppShell: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: "/", label: "Dashboard", icon: Activity, end: true },
    { to: "/map", label: "Industrial Network", icon: MapPin },
    { to: "/inventory", label: "Inventory", icon: Package },
    { to: "/inventory/upload", label: "CSV / Excel Import", icon: FileSpreadsheet },
    { to: "/breakdowns", label: "Breakdowns & Discovery", icon: AlertOctagon },
    { to: "/rfqs", label: "RFQs & Quotations", icon: Inbox },
    { to: "/sourcing", label: "Sourcing & History", icon: ClipboardCheck },
    { to: "/factory", label: "Factory & Verification", icon: Building2 },
    { to: "/plans", label: "Subscription Plans", icon: CreditCard },
  ];
  if (user?.role === "PLATFORM_ADMIN") {
    navItems.push({ to: "/admin", label: "Admin & Demo Controls", icon: Shield });
  }

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-navy-900 border-r border-slate-800/90">
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-electric-600/20 border border-electric-500/40 text-electric-400">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">ClusterRescue</div>
            <div className="text-[10px] font-medium tracking-wide text-slate-400">
              INDUSTRIAL RECOVERY NETWORK
            </div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {user?.factory && (
        <div className="mx-3 mt-4 rounded-lg border border-slate-800 bg-navy-950/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Active Facility
            </span>
            {user.factory.is_simulated && <SimulatedBadge />}
          </div>
          <div className="mt-1 truncate text-xs font-semibold text-slate-100">{user.factory.name}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            {user.factory.city}, {user.factory.state}
          </div>
        </div>
      )}

      <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-electric-600/15 text-electric-400 border border-electric-500/30"
                    : "text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-slate-100">{user?.full_name}</div>
            <div className="truncate font-mono text-[11px] text-electric-400">
              {user?.role.replace(/_/g, " ")}
            </div>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            className="rounded-lg border border-slate-700/80 bg-slate-800/60 p-2 text-slate-300 hover:border-slate-600 hover:text-white transition"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-navy-950 text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-68 lg:w-[272px] shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-navy-950/90 px-4 py-3 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="font-medium text-slate-300">Find the Part.</span>
              <span>Verify the Fit.</span>
              <span className="text-electric-400 font-medium">Recover Production.</span>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-400">
            {user?.factory?.is_simulated && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-amber-300/90">
                <SimulatedBadge /> Demo Cluster Session
              </span>
            )}
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

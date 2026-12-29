"use client";

import {
  Bell,
  Bookmark,
  Compass,
  LayoutDashboard,
  LogOut,
  MapPin,
  User as UserIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/discover", label: "Discover", icon: LayoutDashboard },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/deadlines", label: "Deadlines", icon: Bell },
  { href: "/saved", label: "Saved", icon: Bookmark },
  { href: "/profile", label: "Profile", icon: UserIcon },
];

const MOBILE_NAV = [
  { href: "/discover", label: "Home", icon: LayoutDashboard },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/saved", label: "Saved", icon: Bookmark },
  { href: "/profile", label: "Profile", icon: UserIcon },
];

function Logo() {
  return (
    <Link href="/discover" className="flex items-center gap-2">
      <span className="app-icon h-9 w-9 rounded-2xl">
        <MapPin className="h-4 w-4" aria-hidden />
      </span>
      <span className="font-display text-lg font-semibold tracking-tight">HackRadar</span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();

  function handleLogout() {
    logout();
    router.push("/");
  }

  return (
    <div className="min-h-screen">
      <header className="glass-bar sticky top-0 z-30">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Logo />
          <nav
            aria-label="Primary"
            className="glass ml-6 hidden items-center gap-1 rounded-full p-1 md:flex"
          >
            {NAV.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-sm font-medium transition-all",
                    active
                      ? "bg-primary text-primary-fg shadow-[0_6px_18px_-6px_rgb(var(--primary)/0.8)]"
                      : "text-muted hover:text-fg",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <Link href="/notifications" className="btn btn-ghost h-9 w-9 !px-0" aria-label="Notifications">
              <Bell className="h-4 w-4" aria-hidden />
            </Link>
            <div className="mx-2 hidden h-6 w-px bg-border/60 sm:block" aria-hidden />
            <span className="hidden max-w-[160px] truncate text-sm text-muted sm:block">{user?.full_name}</span>
            <button type="button" onClick={handleLogout} className="btn btn-ghost h-9 w-9 !px-0" aria-label="Log out" title="Log out">
              <LogOut className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-7xl px-4 pb-32 pt-6 sm:px-6 md:pb-12">
        {children}
      </main>

      <nav
        aria-label="Mobile"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
      >
        <div className="glass-float pointer-events-auto grid w-full max-w-md grid-cols-4 gap-1 rounded-[28px] p-1.5">
          {MOBILE_NAV.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-0.5 rounded-3xl py-2 text-[10px] font-semibold transition-colors",
                  active ? "bg-primary/15 text-primary" : "text-muted hover:text-fg",
                )}
              >
                <Icon className="h-5 w-5" aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

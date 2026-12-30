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

import { BrowserAlerts } from "@/components/browser-alerts";
import { LiquidTabs } from "@/components/liquid-tabs";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/lib/auth";

const NAV = [
  { value: "/discover", href: "/discover", label: "Discover" },
  { value: "/explore", href: "/explore", label: "Explore" },
  { value: "/deadlines", href: "/deadlines", label: "Deadlines" },
  { value: "/saved", href: "/saved", label: "Saved" },
  { value: "/profile", href: "/profile", label: "Profile" },
];

const MOBILE_NAV = [
  { value: "/discover", href: "/discover", label: "Home", icon: LayoutDashboard },
  { value: "/explore", href: "/explore", label: "Explore", icon: Compass },
  { value: "/saved", href: "/saved", label: "Saved", icon: Bookmark },
  { value: "/profile", href: "/profile", label: "Profile", icon: UserIcon },
];

function activeHref(pathname: string, hrefs: string[]): string {
  const match = hrefs.find((href) => pathname === href || pathname.startsWith(`${href}/`));
  return match ?? "";
}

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
      <BrowserAlerts />
      <header className="glass-bar sticky top-0 z-30">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Logo />
          <LiquidTabs
            ariaLabel="Primary"
            items={NAV}
            value={activeHref(pathname, NAV.map((item) => item.value))}
            layout="row"
            className="glass ml-6 hidden items-center gap-1 rounded-full p-1 md:inline-flex"
          />
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <Link href="/notifications" className="btn btn-ghost h-9 w-9 !px-0" aria-label="Notifications">
              <Bell className="h-4 w-4" aria-hidden />
            </Link>
            {user ? (
              <>
                <div className="mx-2 hidden h-6 w-px bg-border/60 sm:block" aria-hidden />
                <span className="hidden max-w-[160px] truncate text-sm text-muted sm:block">{user.full_name}</span>
                <button type="button" onClick={handleLogout} className="btn btn-ghost h-9 w-9 !px-0" aria-label="Log out" title="Log out">
                  <LogOut className="h-4 w-4" aria-hidden />
                </button>
              </>
            ) : (
              <>
                <div className="mx-2 hidden h-6 w-px bg-border/60 sm:block" aria-hidden />
                <Link href="/signup" className="btn btn-ghost btn-sm hidden sm:inline-flex">
                  Sign up
                </Link>
                <Link href="/login" className="btn btn-primary btn-sm">
                  Log in
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-7xl px-4 pb-32 pt-6 sm:px-6 md:pb-12">
        <div className="animate-fade-up">{children}</div>
      </main>

      <nav
        aria-label="Mobile"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
      >
        <LiquidTabs
          ariaLabel="Mobile"
          items={MOBILE_NAV}
          value={activeHref(pathname, MOBILE_NAV.map((item) => item.value))}
          layout="column"
          className="glass-float pointer-events-auto grid w-full max-w-md grid-cols-4 gap-1 rounded-[28px] p-1.5"
        />
      </nav>
    </div>
  );
}

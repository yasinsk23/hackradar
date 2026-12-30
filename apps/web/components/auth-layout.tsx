import { MapPin } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { ThemeToggle } from "@/components/theme-toggle";

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col px-3 sm:px-6">
      <header className="glass-float mx-auto mt-4 flex h-14 w-full max-w-5xl items-center justify-between rounded-full px-3 sm:px-4">
        <Link href="/" className="flex items-center gap-2 pl-1">
          <span className="app-icon h-9 w-9 rounded-2xl">
            <MapPin className="h-4 w-4" aria-hidden />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight">HackRadar</span>
        </Link>
        <ThemeToggle />
      </header>
      <main id="main" className="flex flex-1 items-start justify-center py-10 sm:items-center">
        <div className="w-full max-w-md">
          <div className="card animate-fade-up p-6 sm:p-8">
            <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-1.5 text-sm text-muted">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </div>
          <p className="mt-5 text-center text-sm text-muted">{footer}</p>
        </div>
      </main>
    </div>
  );
}

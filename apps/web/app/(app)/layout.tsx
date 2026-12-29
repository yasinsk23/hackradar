"use client";

import { AppShell } from "@/components/app-shell";

export default function AppGroupLayout({ children }: { children: React.ReactNode }) {
  // Log in is optional. Guests can browse every opportunity and log in only for
  // saved events, reminders and personal matches.
  return <AppShell>{children}</AppShell>;
}

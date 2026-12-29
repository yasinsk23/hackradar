"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

export function ThemeToggle() {
  const [light, setLight] = useState(false);

  useEffect(() => {
    setLight(document.documentElement.classList.contains("light"));
  }, []);

  function toggle() {
    const next = !light;
    setLight(next);
    document.documentElement.classList.toggle("light", next);
    try {
      window.localStorage.setItem("hr_theme", next ? "light" : "dark");
    } catch {
      // Ignore storage errors.
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="glass relative h-8 w-14 shrink-0 rounded-full p-1 transition-colors"
      aria-label={light ? "Switch to dark mode" : "Switch to light mode"}
      title={light ? "Switch to dark mode" : "Switch to light mode"}
      aria-pressed={light}
    >
      <Sun
        className={cn(
          "pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 transition-colors duration-300",
          light ? "text-muted" : "text-white",
        )}
        aria-hidden
      />
      <Moon
        className={cn(
          "pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 transition-colors duration-300",
          light ? "text-white" : "text-muted",
        )}
        aria-hidden
      />
      <span
        aria-hidden
        className={cn("liquid-thumb block h-6 w-6 rounded-full", light ? "translate-x-6" : "translate-x-0")}
      />
    </button>
  );
}

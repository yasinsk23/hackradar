import {
  ArrowRight,
  Bell,
  Compass,
  MapPin,
  Shield,
  Sparkles,
  Target,
  Trophy,
  User as UserIcon,
} from "lucide-react";
import Link from "next/link";

import { ThemeToggle } from "@/components/theme-toggle";

const FEATURES = [
  {
    icon: Target,
    title: "Match, not just listings",
    text: "Every opportunity gets an explainable match score based on your skills, interests, goals and location.",
  },
  {
    icon: Sparkles,
    title: "Grow your skills",
    text: "See beginner-friendly events and stretch opportunities that help you learn new technologies.",
  },
  {
    icon: Compass,
    title: "Nearby and online",
    text: "Find offline events within your travel radius, and online events you can join from anywhere.",
  },
  {
    icon: Shield,
    title: "Verified sources",
    text: "Listings show their source, verification status and last check date. Unclear listings go to review.",
  },
  {
    icon: Bell,
    title: "Deadline Radar",
    text: "Track what closes today, this week or opens soon. Save events and come back when it matters.",
  },
  {
    icon: ArrowRight,
    title: "Official registration",
    text: "Go straight to the official registration page. HackRadar never asks for your passwords.",
  },
];

const CATEGORIES = [
  { label: "Hackathons", href: "/explore?event_type=hackathon" },
  { label: "Technical festivals", href: "/explore?event_type=tech_fest" },
  { label: "Coding competitions", href: "/explore?event_type=coding_competition" },
  { label: "Workshops", href: "/explore?event_type=workshop" },
  { label: "Bootcamps", href: "/explore?event_type=bootcamp" },
  { label: "Innovation challenges", href: "/explore?event_type=innovation_challenge" },
  { label: "Conferences", href: "/explore?event_type=conference" },
];

const STEPS = [
  {
    icon: UserIcon,
    title: "Build your profile",
    text: "Add your interests, skills and what you want to learn. Skip anything you are not ready to share.",
  },
  {
    icon: Target,
    title: "Get your matches",
    text: "See best skill matches, growth opportunities and nearby events - each with a clear reason.",
  },
  {
    icon: Bell,
    title: "Never miss a deadline",
    text: "Save events, follow the Deadline Radar and register on the official page when you are ready.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <MapPin className="h-4 w-4" aria-hidden />
            </span>
            <span className="font-display text-lg font-semibold tracking-tight">HackRadar</span>
          </Link>
          <nav aria-label="Primary" className="ml-6 hidden items-center gap-1 md:flex">
            <a href="#features" className="btn btn-ghost btn-sm">
              Features
            </a>
            <a href="#categories" className="btn btn-ghost btn-sm">
              Categories
            </a>
            <a href="#how" className="btn btn-ghost btn-sm">
              How it works
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Link href="/login" className="btn btn-ghost btn-sm">
              Log in
            </Link>
            <Link href="/signup" className="btn btn-primary btn-sm">
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-16 sm:px-6 sm:pt-24">
          <div className="max-w-3xl">
            <span className="badge border border-border bg-surface text-secondary">
              <Sparkles className="h-3 w-3" aria-hidden />
              Student opportunity intelligence
            </span>
            <h1 className="mt-5 font-display text-4xl font-semibold leading-[1.1] tracking-tight sm:text-6xl">
              Discover opportunities.
              <br />
              Build your future.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
              HackRadar finds hackathons, technical festivals, coding competitions and workshops for students. It
              matches each opportunity to your skills, interests and goals, explains why it fits, and takes you to the
              official registration page.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="btn btn-primary">
                Build your student profile
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link href="/login" className="btn btn-secondary">
                I already have an account
              </Link>
            </div>
            <p className="mt-4 text-xs text-muted">
              Free for students. You choose what to share. You can skip any profile question.
            </p>
          </div>

          <div className="mt-14 grid gap-4 sm:grid-cols-3">
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <div key={step.title} className="card p-5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="font-mono text-xs text-muted">STEP {index + 1}</span>
                  </div>
                  <h2 className="mt-4 font-display text-base font-semibold">{step.title}</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.text}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section id="features" className="border-y border-border bg-surface/40">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
              A radar for your next opportunity
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              HackRadar is not a list of links. It understands what you know, what you want to learn and where you
              are, then helps you decide what is worth your time.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div key={feature.title} className="card p-5">
                    <Icon className="h-5 w-5 text-secondary" aria-hidden />
                    <h3 className="mt-3 font-display text-base font-semibold">{feature.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{feature.text}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section id="categories" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Browse by category</h2>
              <p className="mt-2 text-sm text-muted">From first hackathon to national-level competitions.</p>
            </div>
            <Trophy className="h-6 w-6 text-primary" aria-hidden />
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {CATEGORIES.map((category) => (
              <Link key={category.label} href={category.href} className="chip">
                {category.label}
              </Link>
            ))}
          </div>
          <div id="how" className="card mt-12 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold">Ready to find your next opportunity?</h2>
              <p className="mt-1 text-sm text-muted">
                It takes about two minutes to set up your profile. You can change everything later.
              </p>
            </div>
            <Link href="/signup" className="btn btn-primary shrink-0">
              Get started free
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-primary" aria-hidden />
            <span className="font-display font-semibold text-fg">HackRadar</span>
            <span className="text-xs">Discover opportunities. Build your future.</span>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <Link href="/login" className="hover:text-fg">
              Log in
            </Link>
            <Link href="/signup" className="hover:text-fg">
              Create account
            </Link>
            <span>© 2026 HackRadar</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

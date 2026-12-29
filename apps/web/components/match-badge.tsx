import { Target } from "lucide-react";

import { cn } from "@/lib/utils";

export function MatchBadge({ score, className }: { score: number; className?: string }) {
  const tone =
    score >= 80 ? "text-success" : score >= 60 ? "text-primary" : score >= 40 ? "text-warning" : "text-muted";
  return (
    <span
      className={cn("badge border border-border bg-surface-2/80 font-mono", tone, className)}
      title="Match score from your profile"
    >
      <Target className="h-3 w-3" aria-hidden />
      {Math.round(score)}% match
    </span>
  );
}

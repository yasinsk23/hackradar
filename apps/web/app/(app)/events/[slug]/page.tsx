"use client";

import { useParams } from "next/navigation";

import { EventDetailView } from "@/components/event-detail";

export default function EventPage() {
  const params = useParams<{ slug: string }>();
  const slug = typeof params.slug === "string" ? params.slug : "";
  if (!slug) return null;
  return <EventDetailView slug={slug} />;
}

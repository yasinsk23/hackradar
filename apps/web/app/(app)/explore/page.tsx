import { ExploreClient } from "@/components/explore-client";

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ event_type?: string; category?: string }>;
}) {
  const params = await searchParams;
  return <ExploreClient initialEventType={params.event_type ?? ""} initialCategory={params.category ?? ""} />;
}

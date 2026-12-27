import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getSchedulePage } from "@/features/scheduling/models/access";
import { dateKey, period, validDate, views } from "@/features/scheduling/models/calendar";
import { sampleSchedule } from "@/features/scheduling/models/preview";
import { Schedule } from "@/features/scheduling/views/schedule";
import { ModuleLoading } from "@/shared/ui/module-loading";
import { isDashboardPreview } from "@/shared/supabase/config";

export const metadata: Metadata = { title: "Scheduling | JetOrganizer" };
type Props = { searchParams: Promise<{ date?: string; view?: string }> };

async function CalendarContent({ searchParams }: Props) {
  const page = await getSchedulePage(true);
  if (!page && !isDashboardPreview()) notFound();
  const params = await searchParams;
  const today = dateKey(new Date());
  const date =
    typeof params.date === "string" &&
    validDate(params.date) &&
    params.date > "0001-01-06" &&
    params.date < "9999-11-20"
      ? params.date
      : today;
  const preference = params.view ?? (await cookies()).get("schedule-view")?.value;
  const view = views.find((v) => v === preference) ?? "Month";
  if (page?.mode !== "live") {
    return <Schedule {...sampleSchedule(today)} today={today} date={date} view={view} preview />;
  }
  const { session } = page;
  const result = await session.client.rpc("read_schedule", { first_day: period(date, view)[0] });
  if (result.error)
    return (
      <p role="alert" className="p-6">
        Scheduling could not be loaded. Reload the calendar to try again.
      </p>
    );
  return (
    <Schedule
      access={session.access}
      entries={result.data ?? []}
      today={today}
      date={date}
      view={view}
    />
  );
}
export default function SchedulingPage(props: Props) {
  return (
    <Suspense fallback={<ModuleLoading label="Loading schedule" />}>
      <CalendarContent {...props} />
    </Suspense>
  );
}

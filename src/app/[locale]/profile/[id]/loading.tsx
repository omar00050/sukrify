import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container max-w-6xl py-6 sm:py-8">
      <Skeleton className="h-5 w-24" />
      <Skeleton className="mt-4 h-36 w-full rounded-2xl" />
      <Skeleton className="mt-5 h-44 w-full rounded-2xl" />
      <Skeleton className="mt-5 h-24 w-full rounded-2xl" />
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="mt-5 h-80 w-full rounded-2xl" />
    </div>
  );
}

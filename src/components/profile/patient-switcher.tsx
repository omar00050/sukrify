"use client";

import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { Check, ChevronsUpDown, UserRound, UsersRound } from "lucide-react";
import type { PatientSummary } from "@/types/domain";
import { navigateAfterOverlayCleanup } from "@/lib/overlay-history";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function PatientSwitcher({
  patients,
  currentId,
}: {
  patients: PatientSummary[];
  currentId: string;
}) {
  const t = useTranslations("Dashboard");
  const router = useRouter();
  const current = patients.find((patient) => patient.id === currentId);

  if (patients.length < 2) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-10 gap-2 bg-card">
          <UsersRound />
          <span className="hidden max-w-[130px] truncate sm:inline">
            {current?.fullName ?? t("switchPatient")}
          </span>
          <span className="sm:hidden">{t("switchPatient")}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>{t("switchPatient")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {patients.map((patient) => (
          <DropdownMenuItem
            key={patient.id}
            onSelect={() =>
              navigateAfterOverlayCleanup(() => router.push(`/profile/${patient.id}`))
            }
            className="gap-2.5"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary">
              {patient.fullName.slice(0, 1)}
            </span>
            <span className="min-w-0 flex-1 truncate">{patient.fullName}</span>
            {patient.id === currentId ? <Check className="text-primary" /> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => navigateAfterOverlayCleanup(() => router.push("/dashboard"))}
          className="gap-2.5"
        >
          <UserRound />
          {t("title")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

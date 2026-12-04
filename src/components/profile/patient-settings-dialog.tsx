"use client";

import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { Archive, ArchiveRestore, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type {
  InsulinKind,
  InsulinTypeDTO,
  OwnerPatient,
  PatientSummary,
} from "@/types/domain";
import { INSULIN_KINDS } from "@/types/domain";
import type { DataRepository } from "@/lib/data/repository";
import { DataError } from "@/lib/data/errors";
import { useErrorMessage } from "@/hooks/use-error-message";
import { PatientFormDialog } from "@/components/patients/patient-form-dialog";
import { ContributorAccessSection } from "@/components/contributors/contributor-access-section";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";

function mergeSummary(patient: OwnerPatient, summary: PatientSummary): OwnerPatient {
  return { ...patient, ...summary, readings: patient.readings };
}

export function PatientSettingsDialog({
  open,
  onOpenChange,
  patient,
  repository,
  onPatientChange,
  onPatientDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: OwnerPatient;
  repository: DataRepository;
  onPatientChange: (patient: OwnerPatient) => void;
  onPatientDeleted: () => void;
}) {
  const t = useTranslations("Settings");
  const tPatient = useTranslations("Patient");
  const tCommon = useTranslations("Common");
  const tKind = useTranslations("InsulinKind");
  const tDiabetes = useTranslations("DiabetesType");
  const tOfflineTypes = useTranslations("Offline");
  const getErrorMessage = useErrorMessage();

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [publicPending, setPublicPending] = useState(false);
  const [insulinDialog, setInsulinDialog] = useState<
    { mode: "create" } | { mode: "edit"; type: InsulinTypeDTO } | null
  >(null);
  const [deleteType, setDeleteType] = useState<InsulinTypeDTO | null>(null);
  const [deleteTypePending, setDeleteTypePending] = useState(false);
  const [restorePending, setRestorePending] = useState<string | null>(null);
  const [deletePatientOpen, setDeletePatientOpen] = useState(false);
  const [deletePatientPending, setDeletePatientPending] = useState(false);

  async function togglePublic(next: boolean) {
    setPublicPending(true);
    try {
      const summary = await repository.updatePatient(patient.id, { isPublic: next });
      onPatientChange(mergeSummary(patient, summary));
      toast.success(t("saved"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setPublicPending(false);
    }
  }

  async function archiveInsulinType() {
    if (!deleteType) return;
    setDeleteTypePending(true);
    try {
      const archived = await repository.updateInsulinType(patient.id, deleteType.id, {
        archived: true,
      });
      onPatientChange({
        ...patient,
        insulinTypes: patient.insulinTypes.map((type) =>
          type.id === archived.id ? archived : type,
        ),
      });
      toast.success(tPatient("insulinArchived"));
      setDeleteType(null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setDeleteTypePending(false);
    }
  }

  async function restoreInsulinType(type: InsulinTypeDTO) {
    setRestorePending(type.id);
    try {
      const restored = await repository.updateInsulinType(patient.id, type.id, {
        archived: false,
      });
      onPatientChange({
        ...patient,
        insulinTypes: patient.insulinTypes.map((item) =>
          item.id === restored.id ? restored : item,
        ),
      });
      toast.success(tPatient("insulinRestored"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setRestorePending(null);
    }
  }

  async function deletePatient() {
    setDeletePatientPending(true);
    try {
      await repository.deletePatient(patient.id);
      toast.success(tPatient("deleted"));
      setDeletePatientOpen(false);
      onOpenChange(false);
      onPatientDeleted();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setDeletePatientPending(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-primary" />
              {t("title")}
            </DialogTitle>
            <DialogDescription>{t("desc")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <section className="rounded-xl border border-border/75 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold">{tPatient("editTitle")}</h3>
                  <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                    {tPatient("editDesc")}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{patient.preferredUnit}</Badge>
                    <Badge variant="secondary">{patient.timezone}</Badge>
                    <Badge variant="secondary">
                      {patient.dateFormat === "DM" ? "D-M" : "M-D"}
                    </Badge>
                    {patient.birthYear ? <Badge variant="secondary">{patient.birthYear}</Badge> : null}
                    {patient.diabetesType ? (
                      <Badge variant="secondary">{tDiabetes(patient.diabetesType)}</Badge>
                    ) : null}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => setDetailsOpen(true)}>
                  <Pencil />
                  {tCommon("edit")}
                </Button>
              </div>
            </section>

            <section className="rounded-xl border border-border/75 p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold">{t("shareSection")}</h3>
                  {repository.mode === "remote" ? (
                    <>
                      <p className="mt-1 text-[12px] font-medium">{t("publicToggle")}</p>
                      <p className="mt-0.5 max-w-xs text-[11px] leading-5 text-muted-foreground">
                        {t("publicToggleDesc")}
                      </p>
                      <p className="mt-2 max-w-xs text-[10px] leading-5 text-muted-foreground/80">
                        {t("shareInfo")}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                      {t("localShareNote")}{" "}
                      <Link href="/signup" className="font-medium text-primary hover:underline">
                        {tCommon("createAccount")}
                      </Link>
                    </p>
                  )}
                </div>
                {repository.mode === "remote" ? (
                  <Switch
                    checked={patient.isPublic}
                    onCheckedChange={togglePublic}
                    disabled={publicPending}
                    aria-label={t("publicToggle")}
                  />
                ) : null}
              </div>
            </section>

            <ContributorAccessSection
              active={open}
              patient={patient}
              repository={repository}
              onPatientChange={onPatientChange}
            />

            <section className="rounded-xl border border-border/75 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">{tPatient("insulinTypes")}</h3>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {tPatient("insulinTypesDesc")}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setInsulinDialog({ mode: "create" })}>
                  <Plus />
                  {tPatient("addInsulin")}
                </Button>
              </div>
              {patient.insulinTypes.length === 0 ? (
                <p className="mt-3 rounded-lg bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                  {tPatient("noInsulinTypes")}
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  <ul className="space-y-1.5">
                    {patient.insulinTypes
                      .filter((type) => !type.archived && !type.proposed)
                      .map((type) => (
                        <li
                          key={type.id}
                          className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-medium">{type.name}</p>
                            <p className="text-[10px] text-muted-foreground">{tKind(type.kind)}</p>
                            {type.pendingSync ? (
                              <span className="mt-1 inline-flex items-center gap-1 text-[9px] text-muted-foreground">
                                <span aria-hidden="true">⏳</span>
                                {tOfflineTypes("pendingBadge")}
                              </span>
                            ) : null}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={tCommon("edit")}
                            onClick={() => setInsulinDialog({ mode: "edit", type })}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={tPatient("archiveInsulin")}
                            onClick={() => setDeleteType(type)}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </Button>
                        </li>
                      ))}
                  </ul>
                  {patient.insulinTypes.some((type) => !type.archived && !type.proposed) ? null : (
                    <p className="rounded-lg bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                      {tPatient("noActiveInsulinTypes")}
                    </p>
                  )}
                  {patient.insulinTypes.some((type) => type.archived) ? (
                    <div>
                      <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                        {tPatient("archivedInsulinTypes")}
                      </p>
                      <ul className="space-y-1.5">
                        {patient.insulinTypes
                          .filter((type) => type.archived)
                          .map((type) => (
                            <li
                              key={type.id}
                              className="flex items-center gap-2 rounded-lg border border-border/50 bg-muted/10 px-3 py-2 opacity-80"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <p className="truncate text-[13px] font-medium">{type.name}</p>
                                  <Badge variant="secondary">{tPatient("archivedBadge")}</Badge>
                                </div>
                                <p className="text-[10px] text-muted-foreground">{tKind(type.kind)}</p>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={tPatient("restoreInsulin")}
                                onClick={() => restoreInsulinType(type)}
                                disabled={restorePending === type.id}
                              >
                                {restorePending === type.id ? (
                                  <Spinner />
                                ) : (
                                  <ArchiveRestore className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-destructive/20 bg-destructive/[0.025] p-4">
              <h3 className="text-sm font-semibold text-destructive">{tPatient("dangerZone")}</h3>
              <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                {tPatient("deleteDesc")}
              </p>
              <Button
                variant="destructive"
                size="sm"
                className="mt-3"
                onClick={() => setDeletePatientOpen(true)}
              >
                <Trash2 />
                {tPatient("deleteButton")}
              </Button>
            </section>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {tCommon("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PatientFormDialog
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        repository={repository}
        mode="edit"
        patient={patient}
        onSaved={(summary) => onPatientChange(mergeSummary(patient, summary))}
      />

      <InsulinTypeDialog
        open={Boolean(insulinDialog)}
        onOpenChange={(next) => {
          if (!next) setInsulinDialog(null);
        }}
        mode={insulinDialog?.mode === "edit" ? "edit" : "create"}
        insulinType={insulinDialog?.mode === "edit" ? insulinDialog.type : undefined}
        patient={patient}
        repository={repository}
        onSaved={(saved) => {
          const exists = patient.insulinTypes.some((type) => type.id === saved.id);
          const insulinTypes = exists
            ? patient.insulinTypes.map((type) => (type.id === saved.id ? saved : type))
            : [...patient.insulinTypes, saved];
          const readings = patient.readings.map((reading) => ({
            ...reading,
            insulinDoses: reading.insulinDoses.map((dose) =>
              dose.insulinTypeId === saved.id
                ? {
                    ...dose,
                    insulinType: { id: saved.id, name: saved.name, kind: saved.kind },
                  }
                : dose,
            ),
          }));
          onPatientChange({ ...patient, insulinTypes, readings });
          setInsulinDialog(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteType)}
        onOpenChange={(next) => {
          if (!next && !deleteTypePending) setDeleteType(null);
        }}
        title={tPatient("archiveInsulinTitle")}
        description={tPatient("archiveInsulinDesc")}
        confirmLabel={tPatient("archiveInsulin")}
        onConfirm={archiveInsulinType}
        pending={deleteTypePending}
      />

      <ConfirmDialog
        open={deletePatientOpen}
        onOpenChange={(next) => {
          if (!deletePatientPending) setDeletePatientOpen(next);
        }}
        title={tPatient("deleteTitle")}
        description={tPatient("deleteDesc")}
        confirmLabel={tPatient("deleteConfirm")}
        onConfirm={deletePatient}
        pending={deletePatientPending}
      />
    </>
  );
}

function InsulinTypeDialog({
  open,
  onOpenChange,
  mode,
  insulinType,
  patient,
  repository,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  insulinType?: InsulinTypeDTO;
  patient: OwnerPatient;
  repository: DataRepository;
  onSaved: (type: InsulinTypeDTO) => void;
}) {
  const t = useTranslations("Patient");
  const tCommon = useTranslations("Common");
  const tKind = useTranslations("InsulinKind");
  const getErrorMessage = useErrorMessage();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<InsulinKind>("rapid");
  const [submitting, setSubmitting] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const initialRef = useRef<{ name: string; kind: InsulinKind } | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(insulinType?.name ?? "");
    setKind(insulinType?.kind ?? "rapid");
    setSubmitting(false);
    setDiscardOpen(false);
    initialRef.current = {
      name: insulinType?.name ?? "",
      kind: insulinType?.kind ?? "rapid",
    };
  }, [open, insulinType]);

  const dirty =
    initialRef.current !== null &&
    (name !== initialRef.current.name || kind !== initialRef.current.kind);

  function handleOpenChange(next: boolean) {
    if (next) {
      onOpenChange(true);
      return;
    }
    if (submitting) return;
    if (dirty) {
      setDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const saved =
        mode === "edit" && insulinType
          ? await repository.updateInsulinType(patient.id, insulinType.id, { name, kind })
          : await repository.addInsulinType(patient.id, { name, kind });
      toast.success(mode === "edit" ? tCommon("saveChanges") : t("insulinAdded"));
      onSaved(saved);
    } catch (error) {
      if (error instanceof DataError && error.code === "conflict") {
        toast.error(t("duplicateInsulin"));
      } else {
        toast.error(getErrorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-sm" guarded={dirty || submitting}>
        <DialogHeader>
          <DialogTitle>{mode === "edit" ? tCommon("edit") : t("addInsulin")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="insulin-name">{t("insulinName")}</Label>
            <Input
              id="insulin-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("insulinNamePlaceholder")}
              maxLength={60}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="insulin-kind">{t("insulinKind")}</Label>
            <Select value={kind} onValueChange={(value) => setKind(value as InsulinKind)}>
              <SelectTrigger id="insulin-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INSULIN_KINDS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {tKind(option)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Spinner /> : null}
              {tCommon("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <ConfirmDialog
      open={discardOpen}
      onOpenChange={setDiscardOpen}
      title={tCommon("discardChangesTitle")}
      description={tCommon("discardChangesDesc")}
      confirmLabel={tCommon("discardChangesConfirm")}
      cancelLabel={tCommon("keepEditing")}
      onConfirm={() => {
        setDiscardOpen(false);
        onOpenChange(false);
      }}
    />
    </>
  );
}

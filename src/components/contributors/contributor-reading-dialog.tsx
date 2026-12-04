"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { Camera, Images, ListPlus, PencilLine, Plus, Syringe } from "lucide-react";
import { toast } from "sonner";
import type { InsulinKind, InsulinTypeDTO, OwnerPatient } from "@/types/domain";
import { INSULIN_KINDS } from "@/types/domain";
import { proposeInsulinType } from "@/lib/data/external";
import { useErrorMessage } from "@/hooks/use-error-message";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function ContributorReadingDialog({
  open,
  onOpenChange,
  patient,
  onManual,
  onProposedType,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: OwnerPatient;
  onManual: () => void;
  onProposedType: (type: InsulinTypeDTO) => void;
}) {
  const t = useTranslations("Contributor");
  const tCommon = useTranslations("Common");
  const tKind = useTranslations("InsulinKind");
  const getErrorMessage = useErrorMessage();
  const [showInsulinForm, setShowInsulinForm] = useState(false);
  const [insulinName, setInsulinName] = useState("");
  const [insulinKind, setInsulinKind] = useState<InsulinKind>("rapid");
  const [addingType, setAddingType] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  const dirty =
    insulinName.trim() !== "" || (showInsulinForm && insulinKind !== "rapid");

  function handleOpenChange(next: boolean) {
    if (next) {
      onOpenChange(true);
      return;
    }
    if (addingType) return;
    if (dirty) {
      setDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  }

  async function addInsulinType(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!insulinName.trim() || addingType) return;
    setAddingType(true);
    try {
      const type = await proposeInsulinType(patient.id, {
        name: insulinName,
        kind: insulinKind,
      });
      onProposedType(type);
      toast.success(t("insulinProposed", { name: type.name }));
      setInsulinName("");
      setShowInsulinForm(false);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setAddingType(false);
    }
  }

  const options = [
    {
      key: "manual",
      icon: PencilLine,
      title: t("optionManualTitle"),
      desc: t("optionManualDesc"),
      action: () => {
        onOpenChange(false);
        onManual();
      },
    },
    {
      key: "camera",
      icon: Camera,
      title: t("optionCameraTitle"),
      desc: t("optionCameraDesc"),
      href: `/profile/${patient.id}/batch?mode=camera`,
    },
    {
      key: "upload",
      icon: Images,
      title: t("optionUploadTitle"),
      desc: t("optionUploadDesc"),
      href: `/profile/${patient.id}/batch?mode=upload`,
    },
    {
      key: "batch",
      icon: ListPlus,
      title: t("optionBatchTitle"),
      desc: t("optionBatchDesc"),
      href: `/profile/${patient.id}/batch?mode=manual`,
    },
  ] as const;

  return (
    <>
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md" guarded={dirty || addingType}>
        <DialogHeader>
          <DialogTitle>{t("addTitle", { name: patient.displayName })}</DialogTitle>
          <DialogDescription>{t("addDesc")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-2">
          {options.map((option) => {
            const Icon = option.icon;
            const content = (
              <>
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="mt-2 block text-[13px] font-medium">{option.title}</span>
                <span className="mt-0.5 block text-[10px] leading-4 text-muted-foreground">
                  {option.desc}
                </span>
              </>
            );
            return "href" in option ? (
              <Link
                key={option.key}
                href={option.href}
                className="rounded-xl border border-border/75 bg-card p-3 text-start transition-colors hover:border-primary/25 hover:bg-muted/25"
              >
                {content}
              </Link>
            ) : (
              <button
                key={option.key}
                type="button"
                onClick={option.action}
                className="rounded-xl border border-border/75 bg-card p-3 text-start transition-colors hover:border-primary/25 hover:bg-muted/25"
              >
                {content}
              </button>
            );
          })}
        </div>

        <div className="rounded-xl border border-border/70 bg-muted/20 p-3">
          {showInsulinForm ? (
            <form onSubmit={addInsulinType} className="space-y-3">
              <div className="flex items-center gap-2 text-[12px] font-medium">
                <Syringe className="h-3.5 w-3.5 text-primary" />
                {t("newInsulinTitle")}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contributor-insulin-name">{t("insulinName")}</Label>
                <Input
                  id="contributor-insulin-name"
                  value={insulinName}
                  onChange={(event) => setInsulinName(event.target.value)}
                  maxLength={60}
                  placeholder={t("insulinNamePlaceholder")}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contributor-insulin-kind">{t("insulinKind")}</Label>
                <Select
                  value={insulinKind}
                  onValueChange={(value) => setInsulinKind(value as InsulinKind)}
                >
                  <SelectTrigger id="contributor-insulin-kind" className="bg-card">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INSULIN_KINDS.map((kind) => (
                      <SelectItem key={kind} value={kind}>
                        {tKind(kind)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-[10px] leading-4 text-muted-foreground">
                {t("newInsulinHint")}
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowInsulinForm(false)}
                >
                  {tCommon("cancel")}
                </Button>
                <Button type="submit" size="sm" disabled={addingType || !insulinName.trim()}>
                  {addingType ? <Spinner /> : <Plus />}
                  {t("addInsulin")}
                </Button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowInsulinForm(true)}
              className="flex w-full items-center gap-2 text-start text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <Syringe className="h-3.5 w-3.5 text-primary" />
              <span className="flex-1">{t("newInsulinPrompt")}</span>
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => handleOpenChange(false)}>
            {tCommon("close")}
          </Button>
        </DialogFooter>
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

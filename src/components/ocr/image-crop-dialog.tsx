"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ImageOff } from "lucide-react";
import { toast } from "sonner";
import { cropImageBlob, type NormalizedRect } from "@/lib/ocr/canvas";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { CropOverlay } from "@/components/ocr/crop-overlay";

const DEFAULT_CROP: NormalizedRect = { x: 0.1, y: 0.2, width: 0.8, height: 0.42 };

export function ImageCropDialog({
  file,
  index,
  total,
  onConfirm,
  onCancel,
}: {
  file: File | null;
  index: number;
  total: number;
  onConfirm: (blob: Blob) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("Batch");
  const tCommon = useTranslations("Common");
  const [url, setUrl] = useState<string | null>(null);
  const [crop, setCrop] = useState<NormalizedRect>(DEFAULT_CROP);
  const [processing, setProcessing] = useState(false);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    setCrop(DEFAULT_CROP);
    setProcessing(false);
    setImageError(false);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  async function confirm(useFullImage = false) {
    if (!file) return;
    setProcessing(true);
    try {
      const result = await cropImageBlob(
        file,
        useFullImage ? { x: 0, y: 0, width: 1, height: 1 } : crop,
      );
      onConfirm(result.blob);
    } catch {
      toast.error(t("imageError"));
    } finally {
      setProcessing(false);
    }
  }

  return (
    <Dialog
      open={Boolean(file)}
      onOpenChange={(open) => {
        if (!open && !processing) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("cropTitle")}</DialogTitle>
          <DialogDescription>
            {t("cropDesc")}{" "}
            <span className="numeric text-foreground">
              {index + 1} / {total}
            </span>
          </DialogDescription>
        </DialogHeader>

        {imageError ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-xl bg-muted/40 text-muted-foreground">
            <ImageOff className="h-6 w-6" />
            <p className="text-xs">{t("imageError")}</p>
          </div>
        ) : url ? (
          <div className="mx-auto w-fit max-w-full overflow-hidden rounded-xl bg-black">
            <div className="relative w-fit max-w-full">
              <img
                src={url}
                alt=""
                className="block max-h-[56dvh] max-w-full object-contain"
                onError={() => setImageError(true)}
              />
              <CropOverlay
                rect={crop}
                onChange={setCrop}
                disabled={processing}
                label={t("cropAria")}
                resizeLabel={t("adjustCrop")}
              />
            </div>
          </div>
        ) : (
          <div className="flex h-64 items-center justify-center">
            <Spinner label={tCommon("loading")} />
          </div>
        )}

        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={onCancel} disabled={processing}>
            {tCommon("cancel")}
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => confirm(true)}
              disabled={processing || imageError || !url}
            >
              {t("useFullImage")}
            </Button>
            <Button onClick={() => confirm(false)} disabled={processing || imageError || !url}>
              {processing ? <Spinner /> : null}
              {t("useCrop")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

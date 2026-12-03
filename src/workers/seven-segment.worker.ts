import { decodeSevenSegment } from "@/lib/ocr/seven-segment/decoder";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: (value: unknown, transfer?: Transferable[]) => void;
};

scope.onmessage = (event: MessageEvent) => {
  const payload = event.data as {
    id?: number;
    width?: number;
    height?: number;
    data?: ArrayBuffer;
    debug?: boolean;
    dateFormat?: "MD" | "DM";
    topRowOnly?: boolean;
  };
  if (
    typeof payload?.id !== "number" ||
    typeof payload.width !== "number" ||
    typeof payload.height !== "number" ||
    !(payload.data instanceof ArrayBuffer)
  ) {
    return;
  }
  const started = performance.now();
  const gray = new Uint8Array(payload.data);
  const result = decodeSevenSegment(
    {
      width: payload.width,
      height: payload.height,
      data: gray,
    },
    {
      dateFormat: payload.dateFormat === "DM" ? "DM" : "MD",
      topRowOnly: Boolean(payload.topRowOnly),
    },
  );
  if (!payload.debug) {
    result.debug = {
      binary: { width: 0, height: 0, data: new Uint8Array(0) },
      boxes: [],
    };
  }
  const transfer: Transferable[] = [];
  if (result.debug.binary.data.buffer.byteLength > 0) {
    transfer.push(result.debug.binary.data.buffer);
  }
  scope.postMessage(
    { id: payload.id, result, processingMs: performance.now() - started },
    transfer,
  );
};

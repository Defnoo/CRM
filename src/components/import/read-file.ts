import { MAX_FILE_BYTES } from "@/lib/import/limits";
import type { WorkerResult } from "./import.worker";

/** Leest een CSV-bestand in een Web Worker, zodat de pagina blijft reageren. */
export function readCsvFile(file: File): Promise<WorkerResult> {
  if (file.size > MAX_FILE_BYTES) {
    return Promise.resolve({ ok: false, error: "Dit bestand is groter dan 10 MB. Splits het in kleinere delen." });
  }
  const worker = new Worker(new URL("./import.worker.ts", import.meta.url), { type: "module" });
  return new Promise<WorkerResult>((resolve) => {
    worker.onmessage = ({ data }: MessageEvent<WorkerResult>) => resolve(data);
    worker.onerror = () => resolve({ ok: false, error: "Dit bestand is niet te lezen." });
    worker.postMessage(file);
  }).finally(() => worker.terminate());
}

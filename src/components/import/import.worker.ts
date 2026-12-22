import { CsvError, readCsv, type CsvFile } from "@/lib/import/csv";

export type WorkerResult = { ok: true; file: CsvFile } | { ok: false; error: string };

self.onmessage = async ({ data }: MessageEvent<File>) => {
  let result: WorkerResult;
  try {
    result = { ok: true, file: readCsv(new Uint8Array(await data.arrayBuffer())) };
  } catch (error) {
    result = { ok: false, error: error instanceof CsvError ? error.message : "Dit bestand is niet te lezen." };
  }
  self.postMessage(result);
};

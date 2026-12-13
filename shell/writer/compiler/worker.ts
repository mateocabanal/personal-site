import { compiler } from "./service.ts";
import type { Request } from "./model.ts";

declare const __writerLibs: Record<string, string>;
const check = compiler(__writerLibs);
self.onmessage = ({ data }: MessageEvent<Request>) => {
  try { self.postMessage({ id: data.id, ...check(data) }); }
  catch (error) { self.postMessage({ id: data.id, error: (error as Error).message }); }
};

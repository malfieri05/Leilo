import { gunzipSync, gzipSync } from "node:zlib";

/** Long lists are compressed before they go in the shared cache, which takes at most 2 MB an entry and bills by size. */
export type Packed<T> = { gzip: string; type?: T };

export function packJson<T>(value: T): Packed<T> {
  return { gzip: gzipSync(JSON.stringify(value)).toString("base64") };
}

export function unpackJson<T>(packed: Packed<T>): T {
  return JSON.parse(gunzipSync(Buffer.from(packed.gzip, "base64")).toString("utf8")) as T;
}

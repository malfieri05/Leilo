// Loaded with `-r` before the snapshot: points next/cache and server-only at cache-stub.cjs.
/* eslint-disable @typescript-eslint/no-require-imports */
const Module = require("module");
const stub = require.resolve("./cache-stub.cjs");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === "next/cache" || request === "server-only") return stub;
  return resolve.call(this, request, ...rest);
};

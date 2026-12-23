import { cacheLife, cacheTag } from "next/cache";
import { dataGeneration, withGeneration } from "@/lib/data-generation";
import { hasDatabase, publicError } from "@/lib/db";
import { getAccount as loadAccount, getLocation as loadLocation } from "@/lib/directory/detail";
import { getDistributor as loadDistributor, getDistributors as loadDistributors } from "@/lib/directory/distributors";
import { getAccounts as loadAccounts, getLocations as loadLocations } from "@/lib/directory/list";
import type {
  AccountDetail,
  AccountRow,
  DirectoryFilters,
  DirectoryScope,
  DistributorDetail,
  DistributorFilters,
  DistributorListPage,
  ListPage,
  Loaded,
  LocationDetail,
  LocationRow,
} from "@/lib/directory/types";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";

/**
 * The directory lists and detail pages, kept in the shared cache with the sales pages and keyed by data version (see
 * data-generation.ts), so a repeat visit reads no database. Failures are never kept: they throw out of the cached
 * function and come back as the usual error state.
 */

type ListInput = { scope: DirectoryScope; filters: DirectoryFilters };
type DistributorInput = { scope: DirectoryScope; filters: DistributorFilters };

export function getAccounts(input: ListInput): Promise<Loaded<ListPage<AccountRow>>> {
  return shared(() => dataGeneration().then((generation) => cachedAccountsFor(generation, input)));
}

export function getLocations(input: ListInput): Promise<Loaded<ListPage<LocationRow>>> {
  return shared(() => dataGeneration().then((generation) => cachedLocationsFor(generation, input)));
}

export function getDistributors(input: DistributorInput): Promise<Loaded<DistributorListPage>> {
  return shared(() => dataGeneration().then((generation) => cachedDistributorsFor(generation, input)));
}

export function getAccount(id: string, scope: DirectoryScope): Promise<Loaded<AccountDetail>> {
  return shared(() => dataGeneration().then((generation) => cachedAccountFor(generation, id, scope)));
}

export function getLocation(id: string, scope: DirectoryScope): Promise<Loaded<LocationDetail>> {
  return shared(() => dataGeneration().then((generation) => cachedLocationFor(generation, id, scope)));
}

export function getDistributor(id: string, scope: DirectoryScope): Promise<Loaded<DistributorDetail>> {
  return shared(() => dataGeneration().then((generation) => cachedDistributorFor(generation, id, scope)));
}

async function cachedAccountsFor(generation: number, input: ListInput) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  return keep(await withGeneration(generation, () => loadAccounts(input)));
}

async function cachedLocationsFor(generation: number, input: ListInput) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  return keep(await withGeneration(generation, () => loadLocations(input)));
}

async function cachedDistributorsFor(generation: number, input: DistributorInput) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  return keep(await withGeneration(generation, () => loadDistributors(input)));
}

async function cachedAccountFor(generation: number, id: string, scope: DirectoryScope) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  return keep(await withGeneration(generation, () => loadAccount(id, scope)));
}

async function cachedLocationFor(generation: number, id: string, scope: DirectoryScope) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  return keep(await withGeneration(generation, () => loadLocation(id, scope)));
}

async function cachedDistributorFor(generation: number, id: string, scope: DirectoryScope) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  return keep(await withGeneration(generation, () => loadDistributor(id, scope)));
}

/** Only results worth keeping leave the cached function; a failure throws so it is not saved. */
function keep<T>(result: Loaded<T>): Loaded<T> {
  if (result.state === "error") throw new Error(result.message);
  if (result.state === "no-database") throw new Error("The database is not connected.");
  return result;
}

async function shared<T>(read: () => Promise<Loaded<T>>): Promise<Loaded<T>> {
  if (!hasDatabase()) return { state: "no-database" };
  try {
    return await read();
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

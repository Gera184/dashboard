"use client";

import { useSyncExternalStore } from "react";
import { EMPTY_STORE, type Campaign, type Employee, type Entry, type Loan, type Order, type Sale, type Store } from "./types";

// All financial data lives in this browser's localStorage. Nothing is sent to the server.
// Each browser/device has its own copy; use export/import (backup file) to move or keep it.
const KEY = "finance-dashboard:v1";
const BACKUP_KEY = "finance-dashboard:v1:before-last-delete";
/** The saved value as it was before records were dropped or a damaged value was replaced. Never overwritten by normal saves. */
const RESCUE_KEY = "finance-dashboard:v1:rescue";

// ---------- Checking saved / imported data ----------
// Every record is checked field by field. Amounts saved as text ("100") become numbers, so they are added, not
// joined ("50" + "100" used to show 10,050). A record that can't be used (no date, no amount…) is left out
// instead of crashing every page.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[₪,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
const date = (v: unknown) => (typeof v === "string" && DATE_RE.test(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const opt = (v: unknown) => str(v) ?? undefined;
const id = (v: unknown) => str(v) ?? newId();
const created = (v: unknown) => (typeof v === "string" && v ? v : new Date(0).toISOString());

function entry(r: Obj): Entry | null {
  const type = r.type === "income" || r.type === "expense" ? r.type : null;
  const d = date(r.date), category = str(r.category), amount = num(r.amount);
  if (!type || !d || !category || amount === null) return null;
  return { id: id(r.id), type, date: d, category, amount, note: opt(r.note), person: opt(r.person), createdAt: created(r.createdAt) };
}
function employee(r: Obj): Employee | null {
  const name = str(r.name), eid = str(r.id);
  if (!name || !eid) return null; // sales point at the id, so a made-up one would orphan them
  return { id: eid, name, target: num(r.target) ?? 0, commissionRate: num(r.commissionRate) ?? 0, archived: r.archived === true ? true : undefined, createdAt: created(r.createdAt) };
}
function sale(r: Obj): Sale | null {
  const employeeId = str(r.employeeId), d = date(r.date), amount = num(r.amount);
  if (!employeeId || !d || amount === null) return null;
  return { id: id(r.id), employeeId, date: d, amount, note: opt(r.note), createdAt: created(r.createdAt) };
}
function loan(r: Obj): Loan | null {
  const lender = str(r.lender), amount = num(r.amount), monthlyPayment = num(r.monthlyPayment), firstPayment = date(r.firstPayment), payments = num(r.payments);
  if (!lender || amount === null || monthlyPayment === null || !firstPayment || payments === null || !Number.isInteger(payments) || payments < 1) return null;
  return { id: id(r.id), lender, amount, monthlyPayment, firstPayment, payments, note: opt(r.note), createdAt: created(r.createdAt) };
}
function order(r: Obj): Order | null {
  const client = str(r.client), d = date(r.date), amount = num(r.amount);
  if (!client || !d || amount === null) return null;
  return { id: id(r.id), client, date: d, amount, paidDate: date(r.paidDate) ?? undefined, note: opt(r.note), createdAt: created(r.createdAt) };
}
function campaign(r: Obj): Campaign | null {
  const employeeId = str(r.employeeId), d = date(r.date), budget = num(r.budget), campaignType = str(r.campaignType);
  if (!employeeId || !d || budget === null || !campaignType) return null;
  return { id: id(r.id), employeeId, date: d, budget, campaignType, note: opt(r.note), createdAt: created(r.createdAt) };
}

export type Checked = { store: Store; dropped: number; total: number };

/** Checks every record. `dropped` counts the ones that had to be left out. */
export function check(raw: unknown): Checked {
  const r = isObj(raw) ? raw : {};
  let dropped = 0, total = 0;
  const list = <T,>(v: unknown, fn: (o: Obj) => T | null): T[] => {
    if (!Array.isArray(v)) return []; // missing lists (e.g. campaigns in data saved before that page) are just empty
    const out: T[] = [];
    for (const item of v) {
      total++;
      const ok = isObj(item) ? fn(item) : null;
      if (ok) out.push(ok); else dropped++;
    }
    return out;
  };
  const store: Store = {
    version: 1,
    entries: list(r.entries, entry),
    employees: list(r.employees, employee),
    sales: list(r.sales, sale),
    loans: list(r.loans, loan),
    orders: list(r.orders, order),
    campaigns: list(r.campaigns, campaign),
  };
  return { store, dropped, total };
}

export const normalize = (raw: unknown): Store => check(raw).store;

// ---------- Reading and saving ----------

/**
 * ok: read fine. repaired: read, but some records were left out (the original is kept in RESCUE_KEY before the next save).
 * damaged: the saved value can't be read as data. Saving is blocked so it is never overwritten by accident.
 * blocked: the browser doesn't let this site read its storage (e.g. a privacy setting). Saving is blocked too.
 */
export type Health = { status: "ok" | "repaired" | "damaged" | "blocked"; dropped: number };

type Cache = { raw: string | null; store: Store; health: Health };
let cache: Cache | null = null;
const listeners = new Set<() => void>();
const OK: Health = { status: "ok", dropped: 0 };

function load(): Cache {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    if (cache?.health.status === "blocked") return cache;
    return (cache = { raw: null, store: structuredClone(EMPTY_STORE), health: { status: "blocked", dropped: 0 } });
  }
  if (cache && cache.raw === raw && cache.health.status !== "blocked") return cache;
  if (!raw) return (cache = { raw, store: structuredClone(EMPTY_STORE), health: OK });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  if (!isObj(parsed)) return (cache = { raw, store: structuredClone(EMPTY_STORE), health: { status: "damaged", dropped: 0 } });
  const { store, dropped } = check(parsed);
  return (cache = { raw, store, health: dropped ? { status: "repaired", dropped } : OK });
}

export const getStore = (): Store => load().store;
const getHealth = (): Health => load().health;

function emit() { listeners.forEach((l) => l()); }

function setItem(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    throw new Error("לא ניתן לשמור בדפדפן (ייתכן שהאחסון מלא או חסום במצב גלישה פרטית).");
  }
}

function write(store: Store, { backup = false, replacing = false } = {}) {
  const current = load();
  if (current.health.status === "blocked") throw new Error("הדפדפן חוסם גישה לנתונים של האתר, ולכן השמירה בוטלה. בדקו שהאתר לא במצב גלישה פרטית ושהגדרות הפרטיות מאפשרות לו לשמור נתונים.");
  if (current.health.status === "damaged" && !replacing) throw new Error("הנתונים השמורים בדפדפן פגומים, ולכן השמירה בוטלה כדי לא למחוק אותם. אפשר לטפל בזה בהודעה שבראש העמוד.");
  // Before the first save over a value that wasn't fully read, keep the original untouched.
  if (current.raw && current.health.status !== "ok") setItem(RESCUE_KEY, current.raw);
  if (backup && current.raw) setItem(BACKUP_KEY, current.raw);
  const raw = JSON.stringify(store);
  setItem(KEY, raw);
  cache = { raw, store, health: OK };
  emit();
}

/** Runs fn on a copy of the data and saves it in this browser. */
export function updateStore<T>(fn: (s: Store) => T, opts: { beforeDelete?: boolean } = {}): T {
  const store = structuredClone(getStore());
  const result = fn(store);
  write(store, { backup: opts.beforeDelete });
  return result;
}

/** Replaces all data (import). The previous data is kept as the "before last delete" copy. */
export function replaceStore(store: Store) {
  write(normalize(store), { backup: true, replacing: true });
}

/** The copy kept before the last delete or import, if there is one that can be read. */
export function previousCopy(): Checked | null {
  try {
    const raw = window.localStorage.getItem(BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isObj(parsed)) return null;
    const c = check(parsed);
    return c.total - c.dropped > 0 ? c : null;
  } catch {
    return null;
  }
}

/** Downloads exactly what is saved in this browser right now, even if it can't be read as data. */
export function downloadRaw(filename: string) {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(KEY); } catch { /* blocked */ }
  if (!raw) return false;
  const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  URL.revokeObjectURL(url);
  return true;
}

/** Starts over with empty data. The damaged value is kept in RESCUE_KEY first. */
export function startFresh() {
  write(structuredClone(EMPTY_STORE), { replacing: true });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY || e.key === null) cb(); }; // another tab changed it
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(cb); window.removeEventListener("storage", onStorage); };
}

/** The data, or null during server rendering / before the browser has loaded it. */
export function useStore(): Store | null {
  return useSyncExternalStore(subscribe, getStore, () => null);
}

/** Whether the saved data was read fully (see Health). */
export function useStoreHealth(): Health {
  return useSyncExternalStore(subscribe, getHealth, () => OK);
}

export function newId() { return crypto.randomUUID(); }

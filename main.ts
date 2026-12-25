// Entry validator for the 24 December 2026 Boost X round.
//
// Scoring happens on X itself: the four addresses in POSTS.json point at
// posts that quote or answer recent @makefunai posts, and the house
// counts the engagement those posts collect after the entry lands.
// Nothing in this file talks to the network. Its job is narrower and
// fully deterministic: prove the link file is well formed, then hand a
// byte-identical copy plus a small audit report to the output folder.
//
// Rules enforced here, mirroring the bounty brief:
//   * between one and four post addresses, never a repeat;
//   * every address is an https x.com status link with a numeric id;
//   * all four belong to a single account handle;
//   * no query string or fragment rides along on an address.
//
// Run locally with:
//   MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

type Finding = { level: "error" | "note"; detail: string };

const findings: Finding[] = [];
const complain = (detail: string) => findings.push({ level: "error", detail });
const observe = (detail: string) => findings.push({ level: "note", detail });

const sourceDir = process.env.MAKEFUN_BOT_DIR ?? "/bot";
const sinkDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const linkFile = path.join(sourceDir, "POSTS.json");

const rawText = await readFile(linkFile, "utf8").catch(() => {
  complain(`could not read ${linkFile}`);
  return "";
});

let addresses: string[] = [];
if (rawText) {
  try {
    const doc: unknown = JSON.parse(rawText);
    const list =
      doc !== null && typeof doc === "object"
        ? (doc as Record<string, unknown>).posts
        : undefined;
    if (Array.isArray(list) && list.every((v) => typeof v === "string")) {
      addresses = list as string[];
    } else {
      complain('expected an object shaped like {"posts": ["https://x.com/..."]}');
    }
  } catch {
    complain("POSTS.json is not valid JSON");
  }
}

if (addresses.length < 1 || addresses.length > 4) {
  complain(`expected 1 to 4 post addresses, found ${addresses.length}`);
}

const seenOnce = new Set<string>();
const handles = new Set<string>();
const statusIds: string[] = [];
const claimedIds = new Map<string, string>();

for (const address of addresses) {
  if (seenOnce.has(address)) complain(`repeated address: ${address}`);
  seenOnce.add(address);

  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    complain(`unparseable address: ${address}`);
    continue;
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "x.com") {
    complain(`address must live on https://x.com : ${address}`);
  }
  if (parsed.search || parsed.hash) {
    complain(`address carries a query or fragment: ${address}`);
  }
  const segments = parsed.pathname.split("/").filter(Boolean);
  const [handle, marker, statusId, ...extra] = segments;
  if (!handle || marker !== "status" || !statusId || extra.length > 0) {
    complain(`address is not a plain status link: ${address}`);
    continue;
  }
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) {
    complain(`suspicious account handle: ${handle}`);
  }
  if (!/^\d+$/.test(statusId)) {
    complain(`status id is not numeric: ${statusId}`);
  } else if (statusId.length < 10 || statusId.startsWith("0")) {
    // Real status ids are long snowflake numbers. A short one, or one
    // padded with a leading zero, is a truncated or mistyped link
    // rather than a post the house could ever look up.
    complain(`status id looks truncated or padded: ${statusId}`);
  }
  // Two different spellings can still point at one post, for example when
  // the handle's capitalisation differs. The id is the post's identity,
  // so a repeat here means the same post would be entered twice.
  const earlier = claimedIds.get(statusId);
  if (earlier !== undefined) {
    complain(`status id ${statusId} already used by ${earlier}`);
  } else {
    claimedIds.set(statusId, address);
  }
  handles.add(handle.toLowerCase());
  statusIds.push(statusId);
}

if (handles.size > 1) {
  complain(`posts span ${handles.size} accounts, expected exactly one`);
}
if (handles.size === 1) {
  observe(`all posts belong to @${[...handles][0]}`);
}
observe(`status ids in file order: ${statusIds.join(", ") || "none"}`);

const errors = findings.filter((f) => f.level === "error");
for (const f of findings) {
  console.log(`${f.level === "error" ? "ERROR" : "note "}  ${f.detail}`);
}
if (errors.length > 0) {
  console.error(`validation failed with ${errors.length} error(s)`);
  process.exit(1);
}

await mkdir(sinkDir, { recursive: true });
await writeFile(path.join(sinkDir, "POSTS.json"), rawText);
const audit = {
  checkedAt: "deterministic-local-run",
  postCount: addresses.length,
  account: [...handles][0] ?? null,
  statusIds,
  findings,
};
await writeFile(
  path.join(sinkDir, "audit.json"),
  JSON.stringify(audit, null, 2) + "\n",
);
console.log(`ok: ${addresses.length} post(s) validated, POSTS.json and audit.json written`);

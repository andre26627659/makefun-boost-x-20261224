// Boost X daily entry, 24 Dec 2026 round.
//
// The scored work is the set of public X posts named in POSTS.json: each
// quotes or directly replies to a different recent @makefunai pool post,
// carries make.fun/@makefunai plus an entrant play code in its own words,
// and the answered pool post is liked by the same X account. The house
// reads likes, reposts and quotes gained after entry directly from X.
//
// This program is the deterministic part the harness can re-run: it checks
// POSTS.json holds 1-4 distinct x.com status addresses from one account
// and copies the file to the output directory byte for byte. Node 22+,
// standard library only, no network access.
//
// Local run:
//   mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const botDir = process.env.MAKEFUN_BOT_DIR ?? "/bot";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const raw = readFileSync(join(botDir, "POSTS.json"), "utf8");
const parsed: unknown = JSON.parse(raw);

const posts =
  typeof parsed === "object" && parsed !== null
    ? (parsed as { posts?: unknown }).posts
    : undefined;

if (!Array.isArray(posts)) {
  console.error('POSTS.json must look like {"posts": ["https://x.com/<handle>/status/<id>"]}');
  process.exit(1);
}

if (posts.length < 1 || posts.length > 4) {
  console.error(`POSTS.json must name between 1 and 4 posts, found ${posts.length}`);
  process.exit(1);
}

const statusAddress = /^https:\/\/x\.com\/[A-Za-z0-9_]+\/status\/\d+$/;
for (const post of posts) {
  if (typeof post !== "string" || !statusAddress.test(post)) {
    console.error(`Not an X status address: ${String(post)}`);
    process.exit(1);
  }
}

if (new Set(posts).size !== posts.length) {
  console.error("POSTS.json repeats a post address");
  process.exit(1);
}

// Every named post must come from one and the same X account.
const handles = new Set(
  (posts as string[]).map((post) => post.split("/")[3].toLowerCase()),
);
if (handles.size !== 1) {
  console.error("POSTS.json posts must all belong to one X account");
  process.exit(1);
}

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, "POSTS.json"), raw);
console.log(`Validated ${posts.length} post address(es); POSTS.json copied to output.`);

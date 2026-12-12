// Generates the appointments CRUD layer from spec/input/api.json using
// KeshavSoft's json-api-builder-create-endpoints (stage 6 of JSON API Builder).
//
//   spec/input/api.json               -> which routes and operations to generate
//   spec/input/data/appointments.json -> seed data (an empty list)
//   server/generated/                 -> generated Hono router + one handler per operation
//
// The generator copies the seed file over server/generated/data on every run.
// That file is also the live database, so we keep a copy of it first and put
// it back afterwards: re-generating code never wipes real appointments.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createEndpoints } from "json-api-builder-create-endpoints";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clientRoot = path.join(root, "spec");
const outputRoot = path.join(root, "server", "generated");
const liveData = path.join(outputRoot, "data", "appointments.json");

const saved = fs.existsSync(liveData) ? fs.readFileSync(liveData, "utf8") : null;

const { generated } = createEndpoints({ clientRoot, outputRoot });

if (saved !== null) fs.writeFileSync(liveData, saved);

console.log("Generated with json-api-builder-create-endpoints:");
for (const file of generated) console.log("  " + path.relative(root, file));
console.log(saved !== null ? "Kept existing appointments in " : "Seeded ", path.relative(root, liveData));

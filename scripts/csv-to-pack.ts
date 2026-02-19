import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { csvRowsToFlatPack, parseCsv } from "../packages/shared/src/importers";
import { convertFlatToStrict } from "../packages/shared/src/importers";

async function main() {
  const [, , inputPath, outputPath, mapping = "auto"] = process.argv;

  if (!inputPath || !outputPath) {
    console.error("Usage: npm run convert:csv -- <input.csv> <output.json> [auto|category]");
    process.exit(1);
  }

  const csv = await readFile(resolve(inputPath), "utf8");
  const rows = parseCsv(csv);
  const flat = csvRowsToFlatPack(rows);
  const strict = convertFlatToStrict(flat, mapping === "category" ? "category" : "auto");

  await writeFile(resolve(outputPath), JSON.stringify(strict, null, 2), "utf8");
  console.log(`Converted ${rows.length} rows to ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});


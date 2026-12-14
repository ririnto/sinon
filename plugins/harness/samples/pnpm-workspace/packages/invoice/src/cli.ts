import { invoiceTotal } from "./index.ts";

try {
  console.log(invoiceTotal(JSON.parse(process.argv[2] ?? "")));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

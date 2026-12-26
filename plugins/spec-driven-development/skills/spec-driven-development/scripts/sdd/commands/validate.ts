import { existsSync, statSync } from "node:fs";

import { commandSpecPath } from "../args.js";
import { fail, listByBasename } from "../infrastructure.js";
import { resolveValidationRoots } from "../links.js";
import { DOC_FILE_NAMES, VALID_KINDS } from "../shared.js";
import type { ParsedArgs } from "../shared.js";
import { validateDocument } from "../validation.js";

/**
 * Runs the document validation command and returns the process exit code.
 */
export const cmdValidate = (args: ParsedArgs): number => {
  const [option] = Object.keys(args.options);
  if (option !== undefined) {
    fail(`FAIL: Unsupported option for validate: --${option}`);
    return 1;
  }
  if (args.positionals.length > 1) {
    fail("FAIL: validate accepts at most one spec path");
    return 1;
  }
  const specPathArg = commandSpecPath(args, 0, "spec_path");
  if (specPathArg === undefined || specPathArg.length === 0) {
    return 1;
  }
  if (!existsSync(specPathArg) || !statSync(specPathArg).isDirectory()) {
    fail(`FAIL: Path is not a directory: ${specPathArg}`);
    return 1;
  }
  const roots = resolveValidationRoots(specPathArg);
  if (!roots) {
    fail(
      `FAIL: Path must be under spec/ or contain a spec/ directory: ${specPathArg}`
    );
    return 1;
  }
  const [, scanRoot] = roots;
  const documents = VALID_KINDS.map((kind) => ({
    kind,
    files: listByBasename(scanRoot, DOC_FILE_NAMES[kind])
  }));
  if (documents.every(({ files }) => files.length === 0)) {
    fail(
      `FAIL: No SPEC.md, RESEARCH.md, or CONTRACT.md files found under ${scanRoot}`
    );
    return 1;
  }
  let passed = 0;
  let failed = 0;
  for (const { files, kind } of documents) {
    for (const filePath of files) {
      const result = validateDocument(filePath, kind);
      for (const error of result.errors) {
        fail(error);
      }
      if (result.passed) {
        passed += 1;
      } else {
        failed += 1;
      }
    }
  }
  console.log("Validation Summary");
  console.log(`- Total checks: ${passed + failed}`);
  console.log(`- Passed: ${passed}`);
  console.log(`- Failed: ${failed}`);
  if (failed === 0) {
    console.log(`OK: Validation complete for ${scanRoot}`);
    return 0;
  }
  return 1;
};

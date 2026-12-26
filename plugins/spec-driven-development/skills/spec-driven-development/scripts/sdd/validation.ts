import { readFileSync, statSync } from "node:fs";

import {
  extractDocumentTitle,
  extractFrontmatterFromText
} from "./frontmatter.js";
import { isRecord, parseYamlRecord } from "./infrastructure.js";
import { extractCallPath, extractLinkTargets } from "./links.js";
import { ISO_DATE_RE, RELATIVE_SPEC_LINK_RE, SPEC_STATUSES } from "./shared.js";
import type {
  FrontmatterBlock,
  JsonRecord,
  ValidationResult
} from "./shared.js";

const REQUIRED_FIELDS = new Map<string, readonly string[]>([
  ["contract", ["description", "last_updated"]],
  ["research", ["description", "last_updated", "subject", "tag"]],
  ["spec", ["description", "last_updated", "status", "call"]]
]);

const requiredFieldsForKind = (kind: string): readonly string[] =>
  REQUIRED_FIELDS.get(kind) ?? ["description", "last_updated"];

const STRING_FIELDS = ["description", "last_updated"] as const;

const validateRequiredFields = (
  filePath: string,
  kind: string,
  data: JsonRecord
): readonly string[] => {
  const errors: string[] = [];
  for (const key of requiredFieldsForKind(kind)) {
    if (!(key in data)) {
      errors.push(
        `FAIL [${filePath}]: frontmatter missing required field: ${key}`
      );
    }
  }
  return errors;
};

const validateStringFields = (
  filePath: string,
  data: JsonRecord
): readonly string[] => {
  const errors: string[] = [];
  for (const key of STRING_FIELDS) {
    if (key in data && (typeof data[key] !== "string" || !data[key])) {
      errors.push(
        `FAIL [${filePath}]: frontmatter field must be a non-empty string: ${key}`
      );
    }
  }
  if (typeof data.last_updated === "string") {
    if (ISO_DATE_RE.test(data.last_updated)) {
      const timestamp = `${data.last_updated}T00:00:00.000Z`;
      const date = new Date(timestamp);
      if (Number.isNaN(date.getTime()) || date.toISOString() !== timestamp) {
        errors.push(`FAIL [${filePath}]: last_updated must be a calendar date`);
      }
    } else {
      errors.push(`FAIL [${filePath}]: last_updated must be YYYY-MM-DD`);
    }
  }
  return errors;
};

const validateSpecFields = (
  filePath: string,
  kind: string,
  data: JsonRecord
): readonly string[] => {
  const errors: string[] = [];
  if (kind === "spec") {
    if (
      "status" in data &&
      (typeof data.status !== "string" || !SPEC_STATUSES.has(data.status))
    ) {
      errors.push(`FAIL [${filePath}]: status is not an allowed value`);
    }
    if (Array.isArray(data.call)) {
      for (const item of data.call) {
        const link = extractCallPath(item);
        if (!link || !RELATIVE_SPEC_LINK_RE.test(link)) {
          errors.push(
            `FAIL [${filePath}]: call entries must be relative SPEC.md links`
          );
        }
      }
    } else {
      errors.push(
        `FAIL [${filePath}]: frontmatter field must be an array: call`
      );
    }
  }
  return errors;
};

const validateTagField = (
  filePath: string,
  kind: string,
  data: JsonRecord
): readonly string[] => {
  if (
    (kind === "spec" || kind === "research") &&
    "tag" in data &&
    !Array.isArray(data.tag)
  ) {
    return [`FAIL [${filePath}]: frontmatter field must be an array: tag`];
  }
  return [];
};

const validateResearchSubject = (
  filePath: string,
  kind: string,
  data: JsonRecord
): readonly string[] => {
  const errors: string[] = [];
  if (kind === "research") {
    const { subject } = data;
    if (
      !isRecord(subject) ||
      typeof subject.name !== "string" ||
      !subject.name ||
      typeof subject.version !== "string" ||
      !subject.version
    ) {
      errors.push(
        `FAIL [${filePath}]: subject.name and subject.version are required strings`
      );
    }
  }
  return errors;
};

/**
 * Validates frontmatter structure against the rules for one document kind,
 * returning one message per violation.
 */
export const validateFrontmatterShape = (
  filePath: string,
  kind: string,
  data: JsonRecord
): readonly string[] => [
  ...validateRequiredFields(filePath, kind, data),
  ...validateStringFields(filePath, data),
  ...validateSpecFields(filePath, kind, data),
  ...validateTagField(filePath, kind, data),
  ...validateResearchSubject(filePath, kind, data)
];

/**
 * Validates that each SPEC call target is a file.
 */
export const validateSpecLinks = (
  filePath: string,
  data: JsonRecord
): readonly string[] => {
  const errors: string[] = [];
  for (const target of extractLinkTargets(data, filePath)) {
    try {
      if (!statSync(target.resolved).isFile()) {
        errors.push(
          `FAIL [${filePath}]: call target is not a file: ${target.raw}`
        );
      }
    } catch {
      errors.push(`FAIL [${filePath}]: call target not found: ${target.raw}`);
    }
  }
  return errors;
};

/**
 * Reads one document and validates its frontmatter and, for specs, call
 * link targets.
 */
export const validateDocument = (
  filePath: string,
  kind: string
): ValidationResult => {
  const text = readFileSync(filePath, "utf-8");
  const errors: string[] = [];
  let block: FrontmatterBlock | undefined;
  try {
    block = extractFrontmatterFromText(text);
  } catch (error) {
    if (error instanceof Error) {
      return {
        errors: [`FAIL [${filePath}]: ${error.message}`],
        passed: false
      };
    }
    throw error;
  }
  if (!block) {
    return {
      errors: [`FAIL [${filePath}]: No YAML frontmatter found`],
      passed: false
    };
  }
  const data = parseYamlRecord(block.yaml);
  if (!data) {
    return {
      errors: [`FAIL [${filePath}]: Invalid YAML frontmatter`],
      passed: false
    };
  }
  if ("title" in data) {
    errors.push(
      `FAIL [${filePath}]: frontmatter must not contain a title field`
    );
  }
  if (!extractDocumentTitle(text, block.endLine)) {
    errors.push(
      `FAIL [${filePath}]: document must start with a non-empty H1 title`
    );
  }
  errors.push(
    ...validateFrontmatterShape(filePath, kind, data),
    ...(kind === "spec" ? validateSpecLinks(filePath, data) : [])
  );
  return { errors, passed: errors.length === 0 };
};

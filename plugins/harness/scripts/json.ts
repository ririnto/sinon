import vendor from "./vendor/yaml.cjs";

const printWidth = 80;

interface JsonToken {
  text: string;
  width: number;
}

const jsonStringWidth = (value: string): number => {
  let width = 2;
  let run = "";
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined) {
      throw new TypeError("Expected a character.");
    }
    if (codePoint >= 0x7f && codePoint <= 0x9f) {
      width += vendor.stringWidth(run, { countAnsiEscapeCodes: true }) + 1;
      run = "";
    } else if (
      codePoint < 32 ||
      codePoint === 34 ||
      codePoint === 92 ||
      (codePoint >= 0xd8_00 && codePoint <= 0xdf_ff)
    ) {
      width += vendor.stringWidth(run, { countAnsiEscapeCodes: true });
      run = "";
      width +=
        codePoint === 34 ||
        codePoint === 92 ||
        [8, 9, 10, 12, 13].includes(codePoint)
          ? 2
          : 6;
    } else {
      run += character;
    }
  }
  return width + vendor.stringWidth(run, { countAnsiEscapeCodes: true });
};

const jsonScalar = (value: unknown): JsonToken => {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return { text: "null", width: 4 };
    }
    let text = "";
    let width = 0;
    for (const character of String(value)) {
      if (character !== "+") {
        text += character;
        width += 1;
      }
    }
    return { text, width };
  }
  if (
    value !== null &&
    typeof value !== "string" &&
    typeof value !== "boolean"
  ) {
    throw new TypeError("Expected a JSON value.");
  }
  let width = 4;
  if (typeof value === "string") {
    width = jsonStringWidth(value);
  } else if (value === false) {
    width = 5;
  }
  const text = JSON.stringify(value);
  if (text === undefined) {
    throw new TypeError("Expected a serializable JSON value.");
  }
  return { text, width };
};

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const numericArray = (
  values: number[],
  indent: string,
  endIndent: string
): string => {
  const rows: string[] = [];
  let row = "";
  let width = indent.length;
  for (const [index, value] of values.entries()) {
    const token = jsonScalar(value);
    const separator = row === "" ? "" : ", ";
    const suffix = index < values.length - 1 ? 1 : 0;
    if (
      row !== "" &&
      width + separator.length + token.width + suffix > printWidth
    ) {
      rows.push(`${indent}${row},`);
      row = token.text;
      width = indent.length + token.width;
    } else {
      row += `${separator}${token.text}`;
      width += separator.length + token.width;
    }
  }
  rows.push(`${indent}${row}`);
  return `[\n${rows.join("\n")}\n${endIndent}]`;
};

const compactJson = (value: unknown): JsonToken | undefined => {
  if (Array.isArray(value)) {
    if (value.some(Array.isArray)) {
      return undefined;
    }
    const entries: JsonToken[] = [];
    for (const item of value) {
      const entry = compactJson(item);
      if (entry === undefined) {
        return undefined;
      }
      entries.push(entry);
    }
    return {
      text: `[${entries.map((entry) => entry.text).join(", ")}]`,
      width:
        2 +
        entries.reduce((total, entry) => total + entry.width, 0) +
        Math.max(0, entries.length - 1) * 2
    };
  }
  if (typeof value === "object" && value !== null) {
    if (
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    ) {
      throw new TypeError("Expected a plain JSON object.");
    }
    return Object.keys(value).length === 0
      ? { text: "{}", width: 2 }
      : undefined;
  }
  return jsonScalar(value);
};

const jsonValue = (
  value: unknown,
  depth: number,
  prefix: number,
  suffix: number,
  ancestors: Set<object>
): string => {
  if (value === null || typeof value !== "object") {
    return jsonScalar(value).text;
  }
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  ) {
    throw new TypeError("Expected a plain JSON object.");
  }
  if (ancestors.has(value)) {
    throw new TypeError("Cyclic JSON values are not supported.");
  }
  ancestors.add(value);
  const indent = "  ".repeat(depth + 1);
  const endIndent = "  ".repeat(depth);
  let result: string;
  if (Array.isArray(value)) {
    const compact = compactJson(value);
    if (
      compact !== undefined &&
      (value.length === 0 || prefix + compact.width + suffix <= printWidth)
    ) {
      result = compact.text;
    } else if (value.every(isFiniteNumber)) {
      result = numericArray(value, indent, endIndent);
    } else {
      const entries = value.map(
        (item, index) =>
          `${indent}${jsonValue(item, depth + 1, indent.length, index < value.length - 1 ? 1 : 0, ancestors)}`
      );
      result = `[\n${entries.join(",\n")}\n${endIndent}]`;
    }
  } else {
    const entries = Object.entries(value);
    const properties = entries.map(([key, item], index) => {
      const name = jsonScalar(key);
      const valuePrefix = indent.length + name.width + 2;
      return `${indent}${name.text}: ${jsonValue(item, depth + 1, valuePrefix, index < entries.length - 1 ? 1 : 0, ancestors)}`;
    });
    result =
      properties.length === 0
        ? "{}"
        : `{\n${properties.join(",\n")}\n${endIndent}}`;
  }
  ancestors.delete(value);
  return result;
};

/**
 * Serialize a complete JSON-compatible object using the installed formatter's layout.
 */
export const jsonFile = (value: unknown): string =>
  `${jsonValue(value, 0, 0, 0, new Set())}\n`;

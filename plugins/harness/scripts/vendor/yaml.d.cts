declare const yaml: {
  parseDocument: (
    source: string,
    options?: { uniqueKeys?: boolean }
  ) => {
    errors: Error[];
    warnings: Error[];
    toJS: (options?: { mapAsMap?: boolean }) => unknown;
  };
  stringWidth: (
    value: string,
    options?: { countAnsiEscapeCodes?: boolean }
  ) => number;
  stringify: (value: unknown, options?: { lineWidth?: number }) => string;
};
export = yaml;

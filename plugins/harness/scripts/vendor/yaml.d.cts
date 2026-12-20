declare const yaml: {
  parseDocument: (
    source: string,
    options?: { uniqueKeys?: boolean }
  ) => {
    errors: Error[];
    warnings: Error[];
    toJS: () => unknown;
  };
  stringify: (value: unknown, options?: { lineWidth?: number }) => string;
};
export = yaml;

/**
 * Render a label that the React Compiler can memoize.
 */
export const CompilerFixture = ({ label }: { label: string }) => (
  <span>{label.toUpperCase()}</span>
);

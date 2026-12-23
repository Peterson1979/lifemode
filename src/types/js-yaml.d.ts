// Minimal local declarations for js-yaml.
//
// The package ships no types of its own and @types/js-yaml is not installed
// (package.json is out of scope for this change), so without this file every
// `import yaml from 'js-yaml'` is an implicit-any error (TS7016). Only the
// API surface this project actually uses is declared, with real types:
// `load` returns unknown so callers must narrow before use.
declare module 'js-yaml' {
  interface DumpOptions {
    indent?: number;
    noArrayIndent?: boolean;
    skipInvalid?: boolean;
    flowLevel?: number;
    sortKeys?: boolean | ((a: unknown, b: unknown) => number);
    lineWidth?: number;
    noRefs?: boolean;
    noCompatMode?: boolean;
    condenseFlow?: boolean;
    quotingType?: "'" | '"';
    forceQuotes?: boolean;
  }

  function load(input: string): unknown;
  function dump(object: unknown, options?: DumpOptions): string;

  const yaml: {
    load: typeof load;
    dump: typeof dump;
  };

  export default yaml;
}

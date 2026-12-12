// Shared, opt-in argument parsing. Input is already tokenized by the shell.
export type OptionSpec =
  | { type: "boolean"; short?: string; required?: boolean; default?: boolean }
  | { type: "string"; short?: string; required?: boolean; default?: string }
  | { type: "number"; short?: string; required?: boolean; default?: number };

export type Options = Readonly<Record<string, OptionSpec>>;
type Value<T extends OptionSpec> =
  T extends { type: "boolean" } ? boolean : T extends { type: "number" } ? number : string;
type OptionValue<T extends OptionSpec> =
  T extends { type: "boolean" } | { required: true } | { default: string | number | boolean }
    ? Value<T> : Value<T> | undefined;

export interface ArgumentSchema<O extends Options = Options, S extends readonly string[] = readonly string[]> {
  options?: O;
  subcommands?: S;
  minPositionals?: number;
  maxPositionals?: number;
}

export interface ParsedArguments<O extends Options, S extends readonly string[]> {
  values: { [K in keyof O]: OptionValue<O[K]> };
  subcommand: S[number] | undefined;
  positionals: string[];
}

export class ArgumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArgumentError";
  }
}

/**
 * Parse GNU-style options from an existing argv array.
 * Flags may appear before or after positionals; -- ends option parsing.
 * No type coercion of positionals, implicit flags, or evaluation of input.
 */
export function parseArgs<const O extends Options = {}, const S extends readonly string[] = readonly string[]>(
  args: readonly string[],
  schema: ArgumentSchema<O, S> & { subcommands: S },
): ParsedArguments<O, S> & { subcommand: S[number] };
export function parseArgs<const O extends Options = {}, const S extends readonly string[] = readonly []>(
  args: readonly string[],
  schema?: ArgumentSchema<O, S>,
): ParsedArguments<O, S>;
export function parseArgs(
  args: readonly string[],
  schema: ArgumentSchema = {},
): ParsedArguments<Options, readonly string[]> {
  const options = schema.options ?? {};
  const specs = new Map(Object.entries(options));
  const shorts = new Map<string, string>();
  const values: Record<string, string | number | boolean | undefined> = Object.create(null);
  const seen = new Set<string>();
  const positionals: string[] = [];
  const min = schema.minPositionals ?? 0;
  const max = schema.maxPositionals ?? Infinity;
  if (!Number.isSafeInteger(min) || min < 0 || (max !== Infinity && !Number.isSafeInteger(max)) || max < min) {
    throw new Error("Invalid positional argument bounds.");
  }
  if (schema.subcommands && (!schema.subcommands.length || new Set(schema.subcommands).size !== schema.subcommands.length)) {
    throw new Error("Subcommands must be a nonempty list of unique names.");
  }
  for (const [name, spec] of specs) {
    if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(name)) throw new Error("Invalid option name: " + name);
    if (spec.short !== undefined) {
      if (!/^[A-Za-z]$/.test(spec.short) || shorts.has(spec.short)) throw new Error("Invalid or duplicate short option: " + spec.short);
      shorts.set(spec.short, name);
    }
    values[name] = spec.default ?? (spec.type === "boolean" ? false : undefined);
    if (spec.type === "number" && spec.default !== undefined && !Number.isFinite(spec.default)) {
      throw new Error("Non-finite default for --" + name);
    }
  }

  // A numeric literal such as -5 is data, not a short-option cluster.
  const negativeNumber = /^-(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  let i = 0;
  let literal = false;
  function readOption(name: string, attached?: string) {
    const spec = specs.get(name);
    if (!spec) throw new ArgumentError("unknown option: --" + name);
    seen.add(name);
    if (spec.type === "boolean") {
      if (attached !== undefined) throw new ArgumentError("--" + name + " does not take a value");
      values[name] = true;
      return;
    }
    let raw = attached;
    if (raw === undefined) {
      raw = args[i+1];
      if (raw === undefined || raw === "--" || (raw.startsWith("-") && raw !== "-" && !negativeNumber.test(raw))) {
        throw new ArgumentError("--" + name + " requires a value");
      }
      i++;
    }
    if (spec.type === "number") {
      const n = Number(raw);
      if (!raw.trim() || !Number.isFinite(n)) throw new ArgumentError("--" + name + " requires a finite number");
      values[name] = n;
    } else {
      values[name] = raw;
    }
  }

  for (; i < args.length; i++) {
    const arg = args[i];
    if (literal) { positionals.push(arg); continue; }
    if (arg === "--") { literal = true; continue; }
    if (arg.startsWith("--")) {
      const equal = arg.indexOf("=");
      const name = equal < 0 ? arg.slice(2) : arg.slice(2, equal);
      readOption(name, equal < 0 ? undefined : arg.slice(equal + 1));
      continue;
    }
    if (arg.startsWith("-") && arg.length > 1 && !negativeNumber.test(arg)) {
      // -abc groups boolean flags; a value-taking flag consumes the rest
      // of the cluster (or the following argv token).
      const cluster = arg.slice(1);
      for (let j = 0; j < cluster.length; j++) {
        const short = cluster[j], name = shorts.get(short);
        if (!name) throw new ArgumentError("unknown option: -" + short);
        if (specs.get(name)!.type === "boolean") readOption(name);
        else {
          const suffix = cluster.slice(j + 1);
          readOption(name, suffix ? suffix.replace(/^=/, "") : undefined);
          break;
        }
      }
      continue;
    }
    positionals.push(arg);
  }

  let subcommand: string | undefined;
  if (schema.subcommands) {
    const verb = positionals.shift();
    if (verb === undefined) throw new ArgumentError("missing subcommand (expected " + schema.subcommands.join(" | ") + ")");
    if (!schema.subcommands.includes(verb)) throw new ArgumentError("unknown subcommand: " + verb);
    subcommand = verb;
  }
  for (const [name, spec] of specs) {
    if (spec.required && !seen.has(name) && spec.default === undefined) {
      throw new ArgumentError("missing required option: --" + name);
    }
  }
  if (positionals.length < min) throw new ArgumentError("expected at least " + min + " positional argument(s)");
  if (positionals.length > max) throw new ArgumentError("expected at most " + max + " positional argument(s)");
  return { values, subcommand, positionals };
}

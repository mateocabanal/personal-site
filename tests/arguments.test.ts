import assert from "node:assert/strict";
import test from "node:test";
import { ArgumentError, parseArgs } from "../shell/arguments.ts";

const schema = {
  subcommands: ["encrypt", "decrypt"],
  options: {
    key: { type: "string", short: "k", required: true },
    verbose: { type: "boolean", short: "v" },
    count: { type: "number", short: "n", default: 1 },
    format: { type: "string" },
    quiet: { type: "boolean", short: "q" },
  },
  minPositionals: 1,
} as const;

test("subcommands, clustered flags, attached values, defaults and inferred types", () => {
  const parsed = parseArgs(["-vq", "encrypt", "-ksecret", "hello world"], schema);
  const verb: "encrypt" | "decrypt" = parsed.subcommand;
  const key: string = parsed.values.key;
  const count: number = parsed.values.count;
  const verbose: boolean = parsed.values.verbose;
  const format: string | undefined = parsed.values.format;
  assert.deepEqual([verb, key, count, verbose, format], ["encrypt", "secret", 1, true, undefined]);
  assert.equal(parsed.values.quiet, true);
  assert.deepEqual(parsed.positionals, ["hello world"]);
});

test("long flags, separate values, negative numbers and last value wins", () => {
  const parsed = parseArgs(["--key=first", "decrypt", "--count", "-2.5", "--key", "last", "text"], schema);
  assert.equal(parsed.values.key, "last");
  assert.equal(parsed.values.count, -2.5);
  assert.equal(parsed.values.verbose, false);
  assert.equal(parsed.subcommand, "decrypt");
});

test("literal arguments and empty string values", () => {
  const parsed = parseArgs(["encrypt", "-k=", "--", "--verbose", "-5", ""], schema);
  assert.equal(parsed.values.key, "");
  assert.equal(parsed.values.verbose, false);
  assert.deepEqual(parsed.positionals, ["--verbose", "-5", ""]);
  assert.deepEqual(parseArgs(["-5", "-", "plain"]).positionals, ["-5", "-", "plain"]);
  assert.equal(parseArgs(["--key=-foo", "encrypt", "x"], schema).values.key, "-foo");
});

test("reject invalid arguments", () => {
  for (const [argv, message] of [
    [[], /missing subcommand/],
    [["encode"], /unknown subcommand/],
    [["encrypt", "x"], /missing required option: --key/],
    [["encrypt", "--key"], /requires a value/],
    [["encrypt", "-k", "--verbose"], /requires a value/],
    [["encrypt", "--key=k", "--count=NaN", "x"], /finite number/],
    [["encrypt", "--key=k", "--verbose=false", "x"], /does not take a value/],
    [["encrypt", "--key=k", "--unknown", "x"], /unknown option/],
    [["encrypt", "--key=k", "-z", "x"], /unknown option/],
    [["encrypt", "--key=k"], /at least 1/],
  ] as const) {
    assert.throws(() => parseArgs(argv, schema), (e: unknown) => e instanceof ArgumentError && message.test(e.message));
  }
  assert.throws(() => parseArgs(["a", "b"], { maxPositionals: 1 }), /at most 1/);
  assert.throws(() => parseArgs([], { minPositionals: 2, maxPositionals: 1 }), /Invalid positional/);
  assert.throws(() => parseArgs([], { options: { one: { type: "boolean", short: "v" }, two: { type: "boolean", short: "v" } } }), /duplicate short option/);
});

test("optional numbers, defaults, required booleans, and no mutation", () => {
  const args = Object.freeze(["--flag", "-n3"]);
  const parsed = parseArgs(args, { options: {
    flag: { type: "boolean", required: true },
    number: { type: "number", short: "n" },
    name: { type: "string", default: "visitor" },
  } });
  const number: number | undefined = parsed.values.number;
  const name: string = parsed.values.name;
  assert.equal(number, 3);
  assert.equal(name, "visitor");
  assert.equal(parsed.values.flag, true);
  assert.deepEqual(args, ["--flag", "-n3"]);
  assert.throws(() => parseArgs([], { options: { flag: { type: "boolean", required: true } } }), /missing required option/);
});

import type { LocalDrive } from "./local-drive.ts";
import type { parseArgs } from "./arguments.ts";

export interface Article {
  file: string;
  title: string;
  description: string;
  date: string;
  url: string;
}
export interface ShellIndex {
  files: string[];
  posts: Article[];
  projects: Article[];
}
export interface InputOptions {
  secret?: boolean;
  multiline?: boolean;
  /** Checked on submission so a paste can never be silently truncated. */
  maxLength?: number;
  /** UTF-8 byte limit for commands that operate on encoded text. */
  maxBytes?: number;
}
export interface ShellContext extends CompletionContext {
  parseArgs: typeof parseArgs;
  local: LocalDrive;
  /** Read a console response. Rejects with AbortError on Ctrl+C. */
  input(prompt: string, options?: InputOptions): Promise<string>;
  /** Temporary status, cleared when the command finishes or asks for input. */
  progress(message: string): void;
  print(text: string, className?: string): void;
  append(element: HTMLElement): void;
  clear(): void;
  read(path: string): Promise<void>;
  list(path?: string): void;
  path(value?: string): string;
  existing(value: string): string;
  isDirectory(value: string): boolean;
  row(name: string, detail: string, article?: Article | null, command?: string): void;
  changeDirectory(value: string): void;
  open(value: string): Promise<void>;
  help(name?: string): string;
  readonly signal: AbortSignal;
  readonly history: string[];
}
export interface CompletionContext {
  readonly cwd: string;
  readonly files: string[];
  readonly posts: Article[];
  readonly projects: Article[];
}
export interface CompletionRequest {
  prefix: string;
  token: string;
  args: string[];
}
export interface Command {
  execute(args: string[], ctx: ShellContext): void | Promise<void>;
  complete?(request: CompletionRequest, ctx: CompletionContext): string[] | Promise<string[]>;
}
export interface CommandMetadata {
  name: string;
  usage: string;
  description: string;
  completion?: "path" | "command" | "custom";
  maxCommandLength?: number;
}
export type BaseCommand = CommandMetadata & Command;
export type LazyCommand = CommandMetadata & { load: () => Promise<{ default: Command }> };
export type CommandEntry = BaseCommand | LazyCommand;

export interface Source { name: string; text: string }
export interface Span { from: number; to: number }
export interface Problem extends Span { message: string }
export interface Block extends Span { code: string; entry?: string }
export interface Result {
  problems: Problem[];
  spans: Span[];
  blocks: Block[];
  modules: Record<string, string>;
  dependencies: Record<string, string[]>;
}
export interface Request {
  id: number;
  active: string;
  files: Source[];
  pos?: number;
}
export interface Reply {
  id: number;
  result?: Result;
  items?: { label: string; type: string }[];
  error?: string;
}

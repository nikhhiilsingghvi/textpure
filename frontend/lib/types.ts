export type Usage = { used: number; limit: number; plan_name: string; retention_hours: number };
export type User = { id: string; name: string; email: string; plan: string; usage: Usage; created_at: string };

export type Estimate = {
  score: number | null;
  low: number | null;
  high: number | null;
  confidence: "none" | "low" | "moderate";
  reason: string;
};
export type Signal = { id: string; label: string; value: string; score: number; weight: number; explanation: string };
export type Analysis = {
  engine: { name: string; version: string; experimental: boolean };
  estimate: Estimate;
  signals: Signal[];
  sentence_lengths: number[];
  sentences: [number, number][];
  paragraphs: [number, number][];
  flags: { sentence: number; reasons: string[] }[];
  limitations: string[];
  transform?: Transform;
};
export type Mode = "strict" | "natural";
export type Block = {
  gap: string;
  status: "rewritten" | "unchanged" | "kept" | "reverted";
  note: string | null;
  ops: ["equal" | "insert" | "delete", string][];
};
export type Transform = {
  mode: Mode;
  model?: string;
  output?: string;
  blocks?: Block[];
  checks?: { id: string; label: string; rejected: number }[];
  counts?: Record<Block["status"], number>;
};
export type TransformOptions = {
  available: boolean;
  models: string[];
  local: boolean;
  max_chars: number;
  tones: { id: string; label: string }[];
};
export type Integrity = {
  status: "preserved" | "failed" | "unavailable";
  checks: { id: string; label: string; passed: boolean }[];
  text_sha256: string;
  file_sha256: string | null;
};
export type DocumentSummary = {
  id: string;
  title: string;
  source_type: "text" | "pdf" | "docx" | "txt";
  words: number;
  characters: number;
  paragraphs: number;
  sentences: number;
  file_size: number;
  created_at: string;
  expires_at: string;
  content_deleted: boolean;
};
export type DocumentDetail = DocumentSummary & { text: string | null; analysis?: Analysis; integrity?: Integrity };
export type Plan = { id: string; name: string; price_usd: number; monthly_analyses: number; retention_hours: number; blurb: string };

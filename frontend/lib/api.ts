import type { DocumentDetail, Mode } from "./types";

const CSRF = { "X-Requested-With": "textpure" };

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function messageFrom(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown })?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) {
    const field = detail[0].loc?.at(-1);
    return `${field ? `${String(field)}: ` : ""}${detail[0].msg}`;
  }
  return status >= 500 ? "The server could not complete that. Try again." : "That request did not work.";
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: options.method ?? "GET",
    headers: { ...CSRF, ...(options.body ? { "Content-Type": "application/json" } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  }).catch(() => {
    throw new ApiError("Cannot reach the server. Check your connection.", 0);
  });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) throw new ApiError(messageFrom(body, response.status), response.status);
  return body as T;
}

export async function download(path: string): Promise<void> {
  const response = await fetch(`/api${path}`);
  if (!response.ok) throw new ApiError(messageFrom(await response.json().catch(() => null), response.status), response.status);
  const disposition = response.headers.get("content-disposition") ?? "";
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/)?.[1];
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = encoded ? decodeURIComponent(encoded) : "download";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type Stage = { stage: string; label: string; elapsed_ms: number; document?: DocumentDetail };

export async function extract(file: File): Promise<{ text: string; words: number }> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/extract", { method: "POST", headers: CSRF, body: form }).catch(() => {
    throw new ApiError("Cannot reach the server. Check your connection.", 0);
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) throw new ApiError(messageFrom(body, response.status), response.status);
  return body;
}

/** Upload and follow the server's real progress: bytes sent first, then each pipeline stage. */
export function analyze(
  input: { file: File } | { text: string },
  options: { mode: Mode; tone: string; model: string },
  onUpload: (fraction: number) => void,
  onStage: (stage: Stage) => void,
): Promise<DocumentDetail> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let read = 0;
    let settled = false;

    const consume = () => {
      if (xhr.status !== 200) return;
      let end: number;
      while ((end = xhr.responseText.indexOf("\n", read)) !== -1) {
        const event: Stage = JSON.parse(xhr.responseText.slice(read, end));
        read = end + 1;
        if (event.stage === "error") {
          settled = true;
          reject(new ApiError(event.label, 200));
        } else {
          onStage(event);
          if (event.stage === "done" && event.document) {
            settled = true;
            resolve(event.document);
          }
        }
      }
    };

    xhr.open("POST", "file" in input ? "/api/documents/file" : "/api/documents/text");
    xhr.setRequestHeader("X-Requested-With", "textpure");
    xhr.upload.onprogress = (e) => e.lengthComputable && onUpload(e.loaded / e.total);
    xhr.onprogress = consume;
    xhr.onerror = () => reject(new ApiError("The connection dropped during processing.", 0));
    xhr.onload = () => {
      consume();
      if (settled) return;
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {}
      reject(new ApiError(messageFrom(body, xhr.status), xhr.status));
    };

    if ("file" in input) {
      const form = new FormData();
      form.append("file", input.file);
      Object.entries(options).forEach(([key, value]) => form.append(key, value));
      xhr.send(form);
    } else {
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.send(JSON.stringify({ text: input.text, ...options }));
    }
  });
}

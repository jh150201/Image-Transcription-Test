"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Attempt, MethodPlan } from "@/lib/types";

type Status = "idle" | "reading" | "done" | "error";

type Row = MethodPlan & {
  state: "pending" | "running" | "done" | "skipped";
  text?: string;
  confidence?: number;
};

type ResultEvent = {
  winner: Attempt | null;
  numbers: string[];
  matched: boolean;
  closeness: number | null;
  skipped: string[];
};

const MAX_BYTES = 8 * 1024 * 1024;

function snippet(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) return "Sin texto";
  return line.length > 72 ? `${line.slice(0, 72)}…` : line;
}

export function Transcriber() {
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [expected, setExpected] = useState("");
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [winner, setWinner] = useState<Attempt | null>(null);
  const [numbers, setNumbers] = useState<string[]>([]);
  const [matched, setMatched] = useState(false);
  const [closeness, setCloseness] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const rememberPreview = useCallback((next: File | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    if (!next) {
      previewRef.current = null;
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(next);
    previewRef.current = url;
    setPreview(url);
  }, []);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const takeFile = useCallback((next: File | null) => {
    if (!next) return;
    if (!next.type.startsWith("image/")) {
      setStatus("error");
      setMessage("Ese archivo no es una imagen.");
      return;
    }
    if (next.size > MAX_BYTES) {
      setStatus("error");
      setMessage("La imagen tiene que pesar menos de 8 MB.");
      return;
    }
    setFile(next);
    rememberPreview(next);
    setStatus("idle");
    setMessage("");
    setRows([]);
    setWinner(null);
    setNumbers([]);
    setMatched(false);
    setCloseness(null);
  }, [rememberPreview]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const image = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith("image/"));
      if (image) {
        event.preventDefault();
        takeFile(image);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [takeFile]);

  const runningLabel = useMemo(() => rows.find((row) => row.state === "running")?.label ?? "", [rows]);

  async function transcribe() {
    if (!file || status === "reading") return;
    setStatus("reading");
    setMessage("");
    setRows([]);
    setWinner(null);
    setNumbers([]);
    setMatched(false);
    setCloseness(null);
    const form = new FormData();
    form.set("image", file);
    form.set("expected", expected);
    try {
      const response = await fetch("/api/transcribe", { method: "POST", body: form });
      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error || "No pude empezar la lectura.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let failed = "";
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as
            | { type: "plan" | "more"; methods: MethodPlan[] }
            | { type: "attempt"; attempt: Attempt; winner: Attempt | null }
            | ({ type: "result" } & ResultEvent)
            | { type: "error"; message: string };
          if (event.type === "plan") {
            setRows(event.methods.map((method, index) => ({ ...method, state: index === 0 ? "running" : "pending" })));
          } else if (event.type === "more") {
            setRows((current) => {
              const next = [...current, ...event.methods.map((method) => ({ ...method, state: "pending" as const }))];
              if (next.some((row) => row.state === "running")) return next;
              const index = next.findIndex((row) => row.state === "pending");
              if (index >= 0) next[index] = { ...next[index], state: "running" };
              return next;
            });
          } else if (event.type === "attempt") {
            setRows((current) => {
              let promoted = false;
              return current.map((row) => {
                if (row.id === event.attempt.id) {
                  return { ...row, state: "done", text: event.attempt.text, confidence: event.attempt.confidence };
                }
                if (!promoted && row.state === "pending") {
                  promoted = true;
                  return { ...row, state: "running" };
                }
                return row;
              });
            });
            setWinner(event.winner);
          } else if (event.type === "result") {
            setWinner(event.winner);
            setNumbers(event.numbers);
            setMatched(event.matched);
            setCloseness(event.closeness);
            setRows((current) =>
              current.map((row) => (event.skipped.includes(row.id) ? { ...row, state: "skipped" } : row))
            );
          } else if (event.type === "error") {
            failed = event.message;
          }
        }
      }
      if (failed) {
        setStatus("error");
        setMessage(failed);
        return;
      }
      setStatus("done");
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "No pude leer esa imagen.");
    }
  }

  async function copyReading() {
    if (!winner?.text) return;
    try {
      await navigator.clipboard.writeText(winner.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setMessage("No pude copiar el texto. Selecciónalo a mano.");
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      <section className="border border-[var(--ink)] bg-[var(--card)] p-4 shadow-[6px_6px_0_var(--ink)] sm:p-6">
        <h2 className="font-display text-3xl text-[var(--ink)]">La imagen</h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--ink-soft)]">
          Letreros, placas, etiquetas y documentos en letra de imprenta. También puedes pegar la foto con Ctrl+V.
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            takeFile(event.dataTransfer.files?.[0] ?? null);
          }}
          className={`mt-5 flex min-h-64 w-full flex-col items-center justify-center gap-3 border-2 border-dashed px-4 py-6 text-center ${
            dragging ? "border-[var(--rust)] bg-[#fff1e8]" : "border-[var(--ink)] bg-[var(--paper)]"
          }`}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Imagen que se va a transcribir" className="max-h-72 w-full object-contain" />
          ) : (
            <>
              <ImagePlus aria-hidden="true" className="size-8" />
              <span className="max-w-sm text-base font-medium">Suelta la foto del letrero, la etiqueta o el documento</span>
              <span className="text-sm text-[var(--ink-soft)]">JPG, PNG o WebP, hasta 8 MB</span>
            </>
          )}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => {
            takeFile(event.target.files?.[0] ?? null);
            event.target.value = "";
          }}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => inputRef.current?.click()}>
            Elegir imagen
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              const camera = document.createElement("input");
              camera.type = "file";
              camera.accept = "image/*";
              camera.capture = "environment";
              camera.onchange = () => takeFile(camera.files?.[0] ?? null);
              camera.click();
            }}
          >
            Tomar foto
          </Button>
        </div>
        <form
          className="mt-6"
          onSubmit={(event) => {
            event.preventDefault();
            void transcribe();
          }}
        >
          <label htmlFor="expected" className="text-sm font-semibold">
            Si ya sabes qué dice
          </label>
          <Input
            id="expected"
            value={expected}
            maxLength={400}
            onChange={(event) => setExpected(event.target.value)}
            placeholder="Ej. Av. Arequipa 1250"
            className="mt-2"
          />
          <p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">
            Opcional. Si lo escribes, sigue probando métodos hasta coincidir con ese texto o con ese número.
          </p>
          <Button type="submit" variant="sign" size="lg" className="mt-4 w-full sm:w-auto" disabled={!file || status === "reading"}>
            {status === "reading" ? <Loader2 className="size-4 animate-spin" /> : null}
            {status === "reading" ? "Transcribiendo" : "Transcribir"}
          </Button>
        </form>
      </section>

      <section className="border border-[var(--ink)] bg-[var(--sign)] p-4 text-[var(--sign-text)] shadow-[6px_6px_0_#8b5a12] sm:p-6" aria-live="polite">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl">La lectura</h2>
            <p className="mt-2 text-sm leading-6 text-[#d9d0c2]">
              {status === "reading"
                ? `Probando ${runningLabel || "el primer método"}.`
                : "Se queda con la lectura que coincide o con la que repiten los métodos."}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void copyReading()} disabled={!winner?.text}>
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "Copiado" : "Copiar"}
          </Button>
        </div>

        <div className="mt-5 border-2 border-[var(--amber)] bg-[#0e1828] px-4 py-5">
          {winner?.text ? (
            <p className="whitespace-pre-wrap font-mono text-2xl leading-snug sm:text-3xl">{winner.text}</p>
          ) : (
            <p className="font-mono text-lg text-[#b7ad9f]">
              {status === "reading" ? "Leyendo la imagen…" : "Aquí aparece el texto cuando una lectura cierre."}
            </p>
          )}
          {winner ? (
            <p className="mt-4 text-sm text-[#d9d0c2]">
              Método {winner.label}. Confianza {Math.round(winner.confidence)}.
            </p>
          ) : null}
          {matched ? <p className="mt-2 text-sm text-[#d7f5c8]">Coincide con lo que esperabas.</p> : null}
          {!matched && expected.trim() && closeness !== null && status === "done" ? (
            <p className="mt-2 text-sm text-[#f3d48a]">
              No coincidió del todo. La más cercana se parece en un {Math.round(closeness * 100)}%.
            </p>
          ) : null}
          {status === "done" && !winner?.text ? (
            <p className="mt-2 text-sm text-[#f3d48a]">No salió ninguna lectura. Acerca la foto, endereza el letrero y evita el reflejo.</p>
          ) : null}
          {message ? <p className="mt-2 text-sm text-[#ffd0c2]">{message}</p> : null}
        </div>

        {numbers.length ? (
          <div className="mt-4">
            <p className="text-xs font-semibold tracking-[0.14em] text-[#d9d0c2]">NÚMEROS</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {numbers.map((value) => (
                <li key={value} className="border border-[var(--amber)] px-2 py-1 font-mono text-sm">
                  {value}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <ol className="mt-6 space-y-2">
          {rows.length === 0 ? (
            <li className="text-sm leading-6 text-[#d9d0c2]">
              Al transcribir prueba gris, letrero nítido, texto suelto, una línea, contraste, fondo oscuro y una pasada solo de números. Si la foto está de lado, la gira. Se detiene cuando el resultado esperado aparece o cuando dos métodos dicen lo mismo.
            </li>
          ) : (
            rows.map((row) => (
              <li key={row.id} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 border-t border-white/15 py-2 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
                <span className={row.state === "running" ? "text-[var(--amber)]" : "text-[#d9d0c2]"}>{row.label}</span>
                <span className="font-mono text-[#f6f1e7]">
                  {row.state === "pending" ? "En espera" : null}
                  {row.state === "running" ? "Leyendo" : null}
                  {row.state === "skipped" ? "No hizo falta" : null}
                  {row.state === "done" ? `${snippet(row.text ?? "")} · ${Math.round(row.confidence ?? 0)}` : null}
                </span>
              </li>
            ))
          )}
        </ol>
      </section>
    </div>
  );
}

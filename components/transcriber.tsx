"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, ImagePlus, Loader2, RotateCcw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Attempt, MethodPlan } from "@/lib/types";
import { canvasFile, FILTERS, renderTune, suggestTune, type PhotoFilter, type Tune } from "@/lib/view";

type Status = "idle" | "reading" | "done" | "error";

type Row = MethodPlan & {
  state: "pending" | "running" | "done" | "skipped";
  text?: string;
  confidence?: number;
};

const MAX_BYTES = 8 * 1024 * 1024;

function snippet(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) return "Sin texto";
  return line.length > 72 ? `${line.slice(0, 72)}…` : line;
}

const EMPTY_TUNE: Tune = { degrees: 0, filter: "none", crop: null };

export function Transcriber() {
  const inputRef = useRef<HTMLInputElement>(null);
  const bitmapRef = useRef<ImageBitmap | null>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [tune, setTune] = useState<Tune>(EMPTY_TUNE);
  const [hint, setHint] = useState("");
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

  const draw = useCallback((next: Tune) => {
    const bitmap = bitmapRef.current;
    const canvas = previewRef.current;
    if (!bitmap || !canvas) return;
    const rendered = renderTune(bitmap, next, 900);
    canvas.width = rendered.width;
    canvas.height = rendered.height;
    canvas.getContext("2d")?.drawImage(rendered, 0, 0);
  }, []);

  useEffect(() => {
    draw(tune);
  }, [draw, tune, file]);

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
    setStatus("idle");
    setMessage("");
    setRows([]);
    setWinner(null);
    setNumbers([]);
    setMatched(false);
    setCloseness(null);
    bitmapRef.current?.close();
    bitmapRef.current = null;
    createImageBitmap(next)
      .then((bitmap) => {
        bitmapRef.current?.close();
        bitmapRef.current = bitmap;
        const suggested = suggestTune(bitmap);
        setTune(suggested);
        setHint(
          suggested.crop
            ? "Recorté el precinto rojo, lo giré y le subí el relieve. Si el número sigue torcido, muévelo un poco."
            : suggested.filter === "invertir"
              ? "La parte de arriba está oscura, así que invertí la foto para leer las letras claras."
              : "Gira la foto y prueba un filtro si el texto no queda derecho."
        );
      })
      .catch(() => {
        setStatus("error");
        setMessage("No pude abrir esa imagen.");
      });
  }, []);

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

  function nudge(delta: number) {
    setTune((current) => ({ ...current, degrees: current.degrees + delta }));
  }

  async function transcribe() {
    const bitmap = bitmapRef.current;
    if (!file || !bitmap || status === "reading") return;
    setStatus("reading");
    setMessage("");
    setRows([]);
    setWinner(null);
    setNumbers([]);
    setMatched(false);
    setCloseness(null);
    try {
      const prepared = await canvasFile(renderTune(bitmap, tune, 2000), file.name);
      const { readPhoto } = await import("@/lib/browser-ocr");
      const result = await readPhoto({
        file: prepared,
        expected,
        onPlan: (methods) => {
          setRows(methods.map((method, index) => ({ ...method, state: index === 0 ? "running" : "pending" })));
        },
        onMore: (methods) => {
          setRows((current) => {
            const next = [...current, ...methods.map((method) => ({ ...method, state: "pending" as const }))];
            if (next.some((row) => row.state === "running")) return next;
            const index = next.findIndex((row) => row.state === "pending");
            if (index >= 0) next[index] = { ...next[index], state: "running" };
            return next;
          });
        },
        onAttempt: (attempt, nextWinner) => {
          setRows((current) => {
            let promoted = false;
            return current.map((row) => {
              if (row.id === attempt.id) {
                return { ...row, state: "done", text: attempt.text, confidence: attempt.confidence };
              }
              if (!promoted && row.state === "pending") {
                promoted = true;
                return { ...row, state: "running" };
              }
              return row;
            });
          });
          setWinner(nextWinner);
        },
      });
      setWinner(result.winner);
      setNumbers(result.numbers);
      setMatched(result.matched);
      setCloseness(result.closeness);
      setRows((current) => current.map((row) => (result.skipped.includes(row.id) ? { ...row, state: "skipped" } : row)));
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
        <div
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
          {file ? (
            <canvas ref={previewRef} aria-label="Imagen que se va a transcribir" className="max-h-80 w-full" />
          ) : (
            <button type="button" onClick={() => inputRef.current?.click()} className="flex flex-col items-center gap-3">
              <ImagePlus aria-hidden="true" className="size-8" />
              <span className="max-w-sm text-base font-medium">Suelta la foto del letrero, la etiqueta o el precinto</span>
              <span className="text-sm text-[var(--ink-soft)]">JPG, PNG o WebP, hasta 8 MB</span>
            </button>
          )}
        </div>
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
        {file ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm leading-6 text-[var(--ink-soft)]">{hint}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={status === "reading"} onClick={() => nudge(-90)}>
                <RotateCcw className="size-4" />
                90°
              </Button>
              <Button variant="outline" size="sm" disabled={status === "reading"} onClick={() => nudge(-15)}>
                <RotateCcw className="size-4" />
                15°
              </Button>
              <Button variant="outline" size="sm" disabled={status === "reading"} onClick={() => nudge(15)}>
                <RotateCw className="size-4" />
                15°
              </Button>
              <Button variant="outline" size="sm" disabled={status === "reading"} onClick={() => nudge(90)}>
                <RotateCw className="size-4" />
                90°
              </Button>
              <Button variant="outline" size="sm" disabled={status === "reading"} onClick={() => nudge(180)}>
                Voltear
              </Button>
              {tune.crop ? (
                <Button variant="outline" size="sm" disabled={status === "reading"} onClick={() => setTune((current) => ({ ...current, crop: null }))}>
                  Foto completa
                </Button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((item) => (
                <Button
                  key={item.id}
                  variant={tune.filter === item.id ? "default" : "outline"}
                  size="sm"
                  disabled={status === "reading"}
                  onClick={() => setTune((current) => ({ ...current, filter: item.id as PhotoFilter }))}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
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
              Al transcribir prueba gris, contraste, fondo oscuro y una pasada de números. Si sigue floja, la gira un poco, de costado y al revés. El sello de coordenadas de la foto no le gana al número del precinto.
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

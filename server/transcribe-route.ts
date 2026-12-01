import { enqueue, queueDepth, recognizeMethod } from "@/lib/engine";
import { ImageError, inspectImage, prepareImage } from "@/lib/prepare";
import { runCascade } from "@/lib/transcribe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "No llegó la imagen." }, { status: 400 });
  }
  const file = form.get("image");
  const expected = String(form.get("expected") ?? "");
  if (!(file instanceof File)) {
    return Response.json({ error: "Sube una imagen para transcribir." }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return Response.json({ error: "La imagen tiene que pesar menos de 8 MB." }, { status: 400 });
  }
  if (file.type && !file.type.startsWith("image/")) {
    return Response.json({ error: "Ese archivo no es una imagen." }, { status: 400 });
  }
  if (queueDepth() >= 2) {
    return Response.json({ error: "Hay otra lectura en curso. Espera un momento y vuelve a intentar." }, { status: 429 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: unknown) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        const facts = await inspectImage(bytes);
        await enqueue(() =>
          runCascade({
            image: facts.oriented,
            expected,
            mean: facts.mean,
            prepare: prepareImage,
            recognize: recognizeMethod,
            onPlan: (methods) => {
              send({
                type: "plan",
                methods: methods.map((method) => ({ id: method.id, label: method.label, detail: method.detail })),
              });
            },
            onMore: (methods) => {
              send({
                type: "more",
                methods: methods.map((method) => ({ id: method.id, label: method.label, detail: method.detail })),
              });
            },
            onAttempt: (attempt, winner) => {
              send({ type: "attempt", attempt, winner });
            },
          }).then((result) => {
            send({ type: "result", ...result });
          })
        );
      } catch (error) {
        const busy = typeof error === "object" && error !== null && "code" in error && error.code === "busy";
        const message = busy
          ? "Hay otra lectura en curso. Espera un momento y vuelve a intentar."
          : error instanceof ImageError
            ? error.message
            : "No pude leer esa imagen. Prueba con otra foto, más cerca y con luz pareja.";
        send({ type: "error", message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

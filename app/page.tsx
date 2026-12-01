import { Transcriber } from "@/components/transcriber";

export default function Home() {
  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-[var(--rust)]">TEXTO Y NÚMEROS</p>
          <h1 className="font-display text-5xl leading-none text-[var(--ink)] sm:text-6xl">Letrero</h1>
        </div>
        <p className="max-w-sm text-sm leading-6 text-[var(--ink-soft)]">
          Sube la foto del precinto o del letrero. Si viene de lado, gírala y prueba un filtro antes de transcribir.
        </p>
      </header>
      <Transcriber />
      <p className="mt-8 max-w-3xl text-sm leading-6 text-[var(--ink-soft)]">
        En un precinto rojo recorta la etiqueta, la endereza y separa el número del plástico. En un letrero oscuro invierte las letras. La manuscrita no entra.
      </p>
    </main>
  );
}

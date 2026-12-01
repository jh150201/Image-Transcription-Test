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
          Sube una foto. Al transcribir se prueban varias formas de leerla y se queda con la que cierra.
        </p>
      </header>
      <Transcriber />
      <p className="mt-8 max-w-3xl text-sm leading-6 text-[var(--ink-soft)]">
        Lee letra de imprenta. La manuscrita no entra. Si el letrero está oscuro, borroso o de lado, cambia el contraste, se queda solo con los números o gira la foto.
      </p>
    </main>
  );
}

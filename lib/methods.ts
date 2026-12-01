import type { Method } from "./types";

const LETTERS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÁÉÍÓÚÜÑáéíóúüñ0123456789 .,;:¡!¿?()/-+#°%'\"&";
const DIGITS = "0123456789.,:/-+()#°%";

const GENERAL: Method[] = [
  {
    id: "gris-bloque",
    label: "Gris, bloque",
    detail: "Escala de grises sobre un bloque de texto.",
    prep: "nitido",
    psm: "6",
    whitelist: LETTERS,
    kind: "text",
  },
  {
    id: "letrero-nitido",
    label: "Letrero nítido",
    detail: "Ampliado y enfocado, como una columna de letrero.",
    prep: "nitido",
    psm: "4",
    whitelist: LETTERS,
    kind: "text",
  },
  {
    id: "texto-suelto",
    label: "Texto suelto",
    detail: "Palabras separadas, típico de un cartel corto.",
    prep: "nitido",
    psm: "11",
    whitelist: LETTERS,
    kind: "text",
  },
  {
    id: "una-linea",
    label: "Una línea",
    detail: "Una sola línea, para placas y etiquetas.",
    prep: "nitido",
    psm: "7",
    whitelist: LETTERS,
    kind: "text",
  },
  {
    id: "contraste",
    label: "Contraste fuerte",
    detail: "Blanco y negro para tinta desgastada.",
    prep: "contraste",
    psm: "6",
    whitelist: LETTERS,
    kind: "text",
  },
  {
    id: "fondo-oscuro",
    label: "Fondo oscuro",
    detail: "Invierte letras claras sobre un letrero oscuro.",
    prep: "oscuro",
    psm: "6",
    whitelist: LETTERS,
    kind: "text",
  },
  {
    id: "fondo-oscuro-binario",
    label: "Fondo oscuro, binario",
    detail: "Invierte y recorta el fondo del letrero.",
    prep: "oscuro-binario",
    psm: "11",
    whitelist: LETTERS,
    kind: "text",
  },
  {
    id: "solo-numeros",
    label: "Solo números",
    detail: "Se queda con dígitos y separadores.",
    prep: "numeros",
    psm: "6",
    whitelist: DIGITS,
    kind: "digits",
  },
  {
    id: "numeros-linea",
    label: "Números en una línea",
    detail: "Una línea, solo dígitos.",
    prep: "numeros",
    psm: "7",
    whitelist: DIGITS,
    kind: "digits",
  },
];

export function sealLineMethod(): Method {
  return {
    id: "numero-precinto",
    label: "Número del precinto",
    detail: "La línea de dígitos que está debajo del código de barras.",
    prep: "franja",
    psm: "11",
    whitelist: "",
    kind: "digits",
  };
}

export function expectsNumbers(expected: string): boolean {
  const compact = expected.replace(/\s/g, "");
  if (compact.length < 2) return false;
  const digits = compact.match(/\d/g)?.length ?? 0;
  return digits / compact.length >= 0.5;
}

export function planMethods(mean: number, expected: string): Method[] {
  const methods = [...GENERAL];
  if (expectsNumbers(expected)) {
    const numbers = methods.filter((method) => method.kind === "digits");
    const rest = methods.filter((method) => method.kind !== "digits");
    return [...numbers, ...rest];
  }
  if (mean < 105) {
    const dark = methods.filter((method) => method.id.startsWith("fondo-oscuro"));
    const rest = methods.filter((method) => !method.id.startsWith("fondo-oscuro"));
    return [rest[0], ...dark, ...rest.slice(1)];
  }
  return methods;
}

export function rescueMethods(): Method[] {
  return [
    {
      id: "giro-poco",
      label: "Un poco a la derecha",
      detail: "Endereza un precinto que quedó chueco.",
      prep: "giro15",
      psm: "11",
      whitelist: LETTERS,
      kind: "text",
    },
    {
      id: "giro-poco-izquierda",
      label: "Un poco a la izquierda",
      detail: "El otro ajuste fino.",
      prep: "giro-15",
      psm: "11",
      whitelist: LETTERS,
      kind: "text",
    },
    {
      id: "giro-derecha",
      label: "Giro a la derecha",
      detail: "La foto iba de costado.",
      prep: "giro90",
      psm: "6",
      whitelist: LETTERS,
      kind: "text",
    },
    {
      id: "giro-media",
      label: "Voltear",
      detail: "El texto estaba al revés.",
      prep: "giro180",
      psm: "6",
      whitelist: LETTERS,
      kind: "text",
    },
    {
      id: "giro-izquierda",
      label: "Giro a la izquierda",
      detail: "Prueba el otro costado.",
      prep: "giro270",
      psm: "6",
      whitelist: LETTERS,
      kind: "text",
    },
  ];
}

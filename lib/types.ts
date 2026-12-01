export type Prep =
  | "nitido"
  | "contraste"
  | "oscuro"
  | "oscuro-binario"
  | "numeros"
  | "giro90"
  | "giro180"
  | "giro270"
  | "giro15"
  | "giro-15"
  | "franja";

export type MethodKind = "text" | "digits";

export type Method = {
  id: string;
  label: string;
  detail: string;
  prep: Prep;
  psm: string;
  whitelist: string;
  kind: MethodKind;
};

export type Attempt = {
  id: string;
  label: string;
  detail: string;
  kind: MethodKind;
  text: string;
  confidence: number;
  numbers: string[];
  milliseconds: number;
};

export type MethodPlan = {
  id: string;
  label: string;
  detail: string;
};

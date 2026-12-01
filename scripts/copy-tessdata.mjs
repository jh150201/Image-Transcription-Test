import { cpSync, mkdirSync } from "node:fs";

mkdirSync("public/tessdata", { recursive: true });
cpSync("tessdata/eng.traineddata.gz", "public/tessdata/eng.traineddata.gz");
cpSync("tessdata/spa.traineddata.gz", "public/tessdata/spa.traineddata.gz");

# Letrero

La web está en https://jh150201.github.io/Image-Transcription-Test/

Web para transcribir texto y números de una foto: letreros, placas, precintos y etiquetas. Si la foto viene de lado se puede girar, y un precinto rojo se recorta y se filtra para sacar el número.

Subes la imagen y, si ya sabes qué debería decir, lo escribes. Al pulsar **Transcribir** se prueban varias lecturas y el proceso se detiene cuando aparece ese resultado, o cuando dos métodos coinciden con buena confianza. Si la mejor lectura sigue floja, gira la foto y vuelve a intentar.

## Cómo leer una imagen

1. Suelta una foto, elígela o pégala.
2. Opcional: escribe el texto o el número que esperas, por ejemplo `Av. Arequipa 1250`.
3. Pulsa **Transcribir**.
4. La placa de la derecha muestra la lectura elegida, los números encontrados y lo que dijo cada método.

## Métodos

Entran en este orden, y se adelantan los de fondo oscuro o los de números si la foto o el texto esperado lo piden:

- Gris, bloque
- Letrero nítido
- Texto suelto
- Una línea
- Contraste fuerte
- Fondo oscuro
- Fondo oscuro, binario
- Solo números
- Números en una línea
- Giro a la derecha y giro a la izquierda, solo si ninguna lectura pasa de 58 de confianza

El motor es Tesseract en español e inglés. Cada método cambia el tamaño, el contraste o la segmentación de la imagen antes de leer.

## Ejecutar en local

```bash
npm install
npm run dev
```

Abre `http://127.0.0.1:4179`.

```bash
npm test
npm run lint
```

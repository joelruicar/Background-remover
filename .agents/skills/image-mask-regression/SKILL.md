---
name: image-mask-regression
description: Úsala al cambiar la detección o eliminación de fondos y sus pruebas.
---

1. Revisa los casos existentes antes de tocar el algoritmo.
2. Añade una regresión para cualquier comportamiento nuevo.
3. Comprueba que se elimina el fondo y se conservan los detalles del sujeto.
4. Ejecuta `npm test -- --run`, `npm run lint` y `npm run build`.
5. Resume los casos cubiertos y los resultados.
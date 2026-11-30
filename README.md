# Blanco fuera

Aplicación web para quitar fondos blancos de imágenes desde el navegador. Los archivos se procesan localmente y no se envían a ningún servidor.

## Uso

1. Ejecuta `npm install` y después `npm run dev`.
2. Selecciona una imagen o arrástrala al área de carga. Se admiten imágenes de hasta 20 MB.
3. Ajusta la intensidad para decidir cuánto blanco y tonos cercanos se hacen transparentes.
4. En la vista previa, pinta en azul las zonas que quieras quitar; cambia a **Conservar** para deshacer zonas de la máscara. Ajusta el tamaño del pincel según necesites.
5. Descarga el resultado como PNG con transparencia.

## Desarrollo

- `npm run build`: comprueba los tipos y genera la versión de producción.
- `npm run lint`: ejecuta ESLint.
- `npm test`: ejecuta las pruebas del procesamiento de imágenes.

## CI y despliegue

El workflow ejecuta lint, pruebas y build en pull requests a `main` o `master`; solo publica a Pages al hacer push a esas ramas o manualmente desde **Actions**. En **Settings > Pages**, selecciona **GitHub Actions** como origen.

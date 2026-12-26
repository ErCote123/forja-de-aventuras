# Forja de Aventuras

Generador y editor de campañas de rol. La web está en [GitHub Pages](https://ercote123.github.io/forja-de-aventuras/). Incluye creación original, enriquecimiento, adaptación de sistema y traducción, con archivos base PDF, DOCX, TXT o Markdown.

La aplicación usa Gemini. Por defecto solicita la generación a un servicio Node en Render, donde `GEMINI_API_KEY` se configura como secreto. El servicio aplica un límite diario configurable con `GEMINI_DAILY_LIMIT`, un límite por dirección y un tope de solicitudes simultáneas. El contador reside en memoria. Si el visitante introduce su propia clave, la solicitud va directamente a Google y la clave se utiliza solo para esa generación.

Las campañas se guardan en la biblioteca del navegador y se pueden exportar como JSON. El PDF se descarga directamente con portada, índice navegable, numeración y recuadros para lectura en voz alta. Las estadísticas y perfiles caseros requieren revisión del director de juego.

Abre una campaña y selecciona **Dirigir campaña** para leer el guion por escenas, anticipar desvíos, preparar encuentros y tesoros y calcular la dificultad de una prueba. Cada escena conserva sus notas. Los mapas se pueden descargar como archivos independientes.

La generación original y el enriquecimiento desarrollan el manuscrito por capítulos. El PDF incluye mapas junto al relato y un índice por escena. Puedes importar ilustraciones propias o usar una clave con cuota de Gemini Imagen para completar una campaña. Las ilustraciones añadidas se guardan en IndexedDB.

## Servicio de generación

Usa Node 24 y ejecuta `npm start`. Configura `GEMINI_API_KEY` en el entorno del servidor. `WEB_ORIGIN` acepta el origen de la web y usa `https://ercote123.github.io` por defecto. La ruta `/health` indica si el secreto está configurado.

La web utiliza pdfmake 0.2.20 para la maquetación y fflate 0.8.2 para leer DOCX. Sus licencias están en `docs/vendor/`.

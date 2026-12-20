import type { BlogPost } from "../types";

export const splitPdfGuide: BlogPost = {
  slug: "dividir-paginas-pdf-extraer-documentos",
  publishDate: "2026-11-25",
  author: "ConvertMyFilePro Team",
  image: "/blog/split-pdf.svg",
  featured: true,
  es: {
    "title": "Cómo dividir un PDF y extraer páginas concretas",
    "description": "Extrae páginas o intervalos de un PDF en el navegador. Descubre cómo escribir los rangos y descargar los archivos.",
    "readTime": "2 min",
    "category": "PDF",
    "tags": [
      "dividir pdf",
      "separar pdf",
      "split pdf",
      "extraer paginas"
    ],
    "content": "No siempre necesitas compartir un PDF completo. Tal vez solo quieras enviar un capítulo, una factura dentro de un informe o las páginas de una partitura necesarias para un ensayo. Dividir PDF permite generar documentos más pequeños a partir de las páginas seleccionadas.\n\n## Cómo extraer páginas de un PDF\n\n1. Abre [Dividir PDF](/split-pdf).\n2. Selecciona un PDF de hasta 50 MB.\n3. Escribe el número de página o los intervalos separados por comas.\n4. Inicia la conversión.\n5. Descarga el resultado y comprueba que contiene las páginas correctas.\n\n## Ejemplos de intervalos\n\n- **3:** extrae la tercera página.\n- **1-5:** crea un PDF con las cinco primeras páginas.\n- **2-4, 8, 11-13:** genera tres documentos con esos grupos de páginas.\n\nLas páginas consecutivas seleccionadas se agrupan en un mismo PDF. Si hay varios grupos separados, la herramienta los entrega juntos en un ZIP. Los números corresponden a su posición en el archivo, no necesariamente a la numeración impresa.\n\n## Consejos para evitar errores\n\nComprueba cuántas páginas tiene el original. Si deseas solo las páginas pares o impares, indica sus números concretos separados por comas; no hay un selector específico para ello. El original permanece intacto.\n\n## Preguntas frecuentes\n\n### ¿Puedo cambiar el orden de las páginas en un rango?\n\nEl conversor ordena las páginas seleccionadas por posición y elimina números duplicados.\n\n### ¿Cómo creo un único PDF con páginas no consecutivas?\n\nExtrae los grupos, descomprime el ZIP y combina los archivos resultantes con [Unir PDF](/merge-pdf).\n\n[Extrae las páginas de tu PDF](/split-pdf)."
  },
  en: {
    "title": "How to split a PDF and extract specific pages",
    "description": "Extract pages or ranges from a PDF in your browser. Learn how to enter page ranges and download files.",
    "readTime": "2 min",
    "category": "PDF",
    "tags": [
      "split pdf",
      "separate pdf",
      "extract pdf pages"
    ],
    "content": "You do not always need to share an entire PDF. Perhaps you only want a chapter, an invoice inside a report or the music score pages needed for rehearsal. Splitting PDFs lets you generate smaller documents from selected pages.\n\n## How to extract pages from a PDF\n\n1. Open [Split PDF](/split-pdf).\n2. Select a PDF of up to 50 MB.\n3. Enter a page number or comma-separated page ranges.\n4. Start conversion.\n5. Download the result and check that it contains the correct pages.\n\n## Page range examples\n\n- **3:** extracts the third page.\n- **1-5:** creates a PDF with the first five pages.\n- **2-4, 8, 11-13:** creates three documents containing those groups.\n\nSelected consecutive pages are grouped into one PDF. When there are multiple separate groups, the tool delivers them together in a ZIP file. Numbers refer to positions in the file, which may differ from printed page numbers.\n\n## Tips to avoid mistakes\n\nCheck how many pages your original contains. If you want only even or odd pages, enter their individual numbers separated by commas; there is no dedicated selector. The original remains intact.\n\n## Frequently asked questions\n\n### Can I change the order of pages in a range?\n\nThe converter sorts selected pages by position and removes duplicate page numbers.\n\n### How can I make one PDF containing non-consecutive pages?\n\nExtract the groups, unzip the archive and combine the resulting files using [Merge PDF](/merge-pdf).\n\n[Extract pages from your PDF](/split-pdf)."
  },
};

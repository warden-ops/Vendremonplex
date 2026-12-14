// Lecture du texte d'un PDF dans le navigateur. Aucun envoi du fichier.

export async function texteDepuisPdf(donnees) {
  const pdfjs = await import("../vendor/pdfjs/pdf.min.mjs");
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  }
  const document = await pdfjs.getDocument({ data: donnees, disableWorker: true }).promise;
  const pages = [];
  for (let i = 1; i <= document.numPages; i++) {
    const page = await document.getPage(i);
    const contenu = await page.getTextContent();
    pages.push(contenu.items.map((item) => item.str).join(" "));
  }
  return pages.join("\n");
}

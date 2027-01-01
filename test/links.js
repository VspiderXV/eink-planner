'use strict';
/**
 * Developer tool: checks the internal hyperlinks of one or more planner PDFs.
 *
 *   node test/links.js file1.pdf [file2.pdf ...]
 *
 * Prints page count, number of links, how many links point outside the document (should be 0) and
 * whether the PDF has an outline (bookmarks).
 */
const fs = require('fs');
const { PDFDocument, PDFName, PDFArray, PDFDict } = require('pdf-lib');

(async () => {
  for (const file of process.argv.slice(2)) {
    const doc = await PDFDocument.load(fs.readFileSync(file));
    const pages = doc.getPages();
    const refs = new Set(pages.map((p) => p.ref.toString()));
    let links = 0, bad = 0;
    for (const page of pages) {
      const annots = page.node.Annots();
      if (!annots) continue;
      for (let i = 0; i < annots.size(); i++) {
        const dest = annots.lookup(i, PDFDict).lookup(PDFName.of('Dest'), PDFArray);
        links++;
        if (!refs.has(dest.get(0).toString())) bad++;
      }
    }
    console.log(file, 'pages', pages.length, 'links', links, 'bad', bad, 'outline', !!doc.catalog.get(PDFName.of('Outlines')));
  }
})();

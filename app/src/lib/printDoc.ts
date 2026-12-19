// Prints only the [data-print] element: opens it alone in a new tab that starts the print dialog by
// itself (Save as PDF there). Falls back to printing the page in place if pop-ups are blocked.
export function printDoc() {
  if (typeof document === 'undefined') return;
  const node = document.querySelector('[data-print]') as HTMLElement | null;
  if (!node) return window.print();
  // a new tab with just the document, which opens the print dialog by itself (like a plain HTML page)
  const win = window.open('', '_blank');
  if (!win) return window.print(); // pop-up blocked: print in place
  // React Native Web inserts its styles as live CSS rules (the <style> tags look empty), so copy the rules themselves
  const rules = [...document.styleSheets]
    .map((sheet) => {
      try {
        return [...sheet.cssRules].map((r) => r.cssText).join('\n');
      } catch {
        return sheet.href ? `@import url("${sheet.href}");` : '';
      }
    })
    .join('\n');
  const styles = `<style>${rules}</style>`;
  const html = node.outerHTML.replace(/src="\//g, `src="${location.origin}/`);
  win.document.open();
  win.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${document.title}</title>${styles}` +
      `<style>@page{size:A4;margin:8mm}html,body{margin:0;background:#e9edf3}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}` +
      `body{display:flex;justify-content:center;padding:16px 0}[data-print]{margin:0 auto!important;min-height:0!important}` +
      `@media print{html,body{background:#fff;padding:0}[data-print]{box-shadow:none!important}}</style></head>` +
      `<body>${html}<script>window.addEventListener('load',function(){setTimeout(function(){window.focus();window.print();},300)});<\/script></body></html>`,
  );
  win.document.close();
}

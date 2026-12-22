declare module "pdf-parse/lib/pdf-parse.js" {
  interface PdfPage {
    getTextContent(options: { normalizeWhitespace: boolean; disableCombineTextItems: boolean }):
      Promise<{ items: Array<{ str: string; transform: number[] }> }>;
  }
  function pdfParse(input: { data: Uint8Array; isEvalSupported: boolean },
    options: { pagerender: (page: PdfPage) => Promise<string> }): Promise<{ text: string; numpages: number }>;
  export default pdfParse;
}

declare module "diff" {
  export function diffArrays<T>(before: T[], after: T[]): Array<{ value: T[]; added?: boolean; removed?: boolean }>;
}

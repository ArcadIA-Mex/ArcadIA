declare module 'pdf-parse' {
  interface PDFInfo {
    Title?: string
    Author?: string
    [key: string]: unknown
  }
  interface PDFData {
    text: string
    numpages: number
    info: PDFInfo
    metadata: unknown
    version: string
  }
  function parse(buffer: Buffer, options?: Record<string, unknown>): Promise<PDFData>
  export = parse
}

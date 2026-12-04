declare module 'qrcode' {
  export interface QRCodeModules {
    size: number;
    get(row: number, col: number): number;
  }
  export interface QRCodeData {
    modules: QRCodeModules;
  }
  export function create(
    text: string,
    options?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' },
  ): QRCodeData;
}

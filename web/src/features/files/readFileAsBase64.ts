/** Reads a file as base64 (no data: prefix) for JSON uploads. Rejects with `errorMessage` if it cannot be read. */
export function readFileAsBase64(file: File, errorMessage: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const encoded = String(reader.result).split(',')[1];
      if (encoded) resolve(encoded);
      else reject(new Error(errorMessage));
    };
    reader.onerror = () => reject(new Error(errorMessage));
    reader.readAsDataURL(file);
  });
}

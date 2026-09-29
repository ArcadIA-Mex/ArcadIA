export const filesEs = {
  files: {
    tooMany: 'Puedes subir hasta {n} archivos a la vez.',
    badType: '{name}: tipo de archivo no permitido ({types}).',
    tooBig: '{name} supera {mb} MB.',
    uploading: 'Subiendo… {pct}',
    failed: 'No se pudo subir el archivo.',
    job: {
      queued: 'En cola',
      running: 'Procesando',
      succeeded: 'Listo',
      failed: 'Falló',
    },
    retry: 'Reintentar',
  },
} as const;

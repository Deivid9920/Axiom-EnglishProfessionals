import { pathToFileURL } from 'node:url'

export function rutaImportable(ruta: string): string {
  return /^[a-zA-Z]:[\\/]/.test(ruta) ? pathToFileURL(ruta).href : ruta
}

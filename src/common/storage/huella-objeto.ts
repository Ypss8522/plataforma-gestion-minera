import { createHash } from 'node:crypto';

export function huellaObjeto(clave: string): string {
  return createHash('sha256').update(clave).digest('hex');
}

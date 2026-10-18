import { IS_DEMO_MODE } from '../config';
import { ApiError, requestBlob, requestJson } from './client';

export const XML_COLLECTIONS = ['fields', 'crops', 'seasons', 'operationTypes', 'equipment', 'plantings', 'operations', 'harvests', 'operationEquipment'] as const;
export type XmlCollection = typeof XML_COLLECTIONS[number];
export interface ImportCounts {
  added: Record<XmlCollection, number>;
  skipped: Record<XmlCollection, number>;
}
export interface ImportIssue {
  collection: string;
  index: number;
  id?: string;
  code: string;
  message: string;
}
export function isImportIssue(value: unknown): value is ImportIssue {
  if (!value || typeof value !== 'object') return false;
  return 'collection' in value && typeof value.collection === 'string' &&
    'index' in value && typeof value.index === 'number' &&
    'code' in value && typeof value.code === 'string' &&
    'message' in value && typeof value.message === 'string' &&
    (!('id' in value) || typeof value.id === 'string');
}
function requireServer() {
  if (IS_DEMO_MODE) throw new ApiError(0, 'SERVER_REQUIRED', 'XML-обмен доступен при подключённом сервере PostgreSQL.');
}
export async function exportDataXml(): Promise<Blob> {
  requireServer();
  return requestBlob('/data-exchange/export');
}
export async function importDataXml(file: File): Promise<ImportCounts> {
  requireServer();
  // Preserve original bytes: only the server can strictly validate the file's UTF-8.
  return requestJson<ImportCounts>('/data-exchange/import', {
    method: 'POST', headers: {'Content-Type':'application/xml'}, body: file,
  });
}

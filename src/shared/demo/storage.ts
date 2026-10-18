import { createDemoSeed } from "./seed";
import { DemoSnapshot, validateSnapshot } from "./seasonalData";
export type { DemoSnapshot } from "./seasonalData";
export const SNAPSHOT_KEY = "agro_demo_v2:database";
export const BACKUP_KEY = "agro_demo_v2:legacy_backup";
const LEGACY_KEYS = ["fields", "operations"] as const;
export class DemoStorageError extends Error {
  constructor(
    public code: string,
    message: string,
    public legacyBackup: string | null = null,
  ) {
    super(message);
    this.name = "DemoStorageError";
  }
}
export interface DemoStorageResult {
  data: DemoSnapshot | null;
  error: DemoStorageError | null;
  legacyBackup: string | null;
}
const copy = <T>(value: T): T =>
  value === undefined ? value : JSON.parse(JSON.stringify(value));
function readLegacy() {
  const entries = LEGACY_KEYS.map(
    (key) => [key, localStorage.getItem(`agro_demo_v1:${key}`)] as const,
  ).filter(
    (entry): entry is readonly ["fields" | "operations", string] =>
      entry[1] !== null,
  );
  const raw = Object.fromEntries(entries);
  // A single corrupt source is downloadable byte-for-byte; multiple keys retain
  // each exact original string in an envelope, including malformed JSON.
  return {
    raw,
    backup:
      entries.length === 0
        ? null
        : entries.length === 1
          ? entries[0][1]
          : JSON.stringify(raw),
  };
}
function write(key: string, value: string, backup: string | null) {
  try {
    localStorage.setItem(key, value);
  } catch {
    throw new DemoStorageError(
      "STORAGE_WRITE_FAILED",
      "Не удалось сохранить demo-данные. Освободите место; исходные данные сохранены.",
      backup,
    );
  }
}
export function readDemoSnapshot(): DemoStorageResult {
  let backup: string | null = null;
  try {
    const legacy = readLegacy();
    backup = legacy.backup;
    const existing = localStorage.getItem(SNAPSHOT_KEY);
    if (existing !== null) {
      // Keep the durable original available even when parsing v2 fails.
      backup = localStorage.getItem(BACKUP_KEY) ?? backup;
      const data: unknown = JSON.parse(existing);
      validateSnapshot(data);
      return {
        data,
        error: null,
        legacyBackup: localStorage.getItem(BACKUP_KEY) ?? backup,
      };
    }
    // Backup is durable before parsing or transforming and before committing v2.
    // No v1 key (including user DOCX templates/hidden defaults) is ever modified.
    if (backup !== null) {
      const saved = localStorage.getItem(BACKUP_KEY);
      if (saved !== null && saved !== backup)
        throw new DemoStorageError(
          "CONCURRENT_CHANGE",
          "Исходные данные изменились после резервного копирования. Перенос остановлен.",
          backup,
        );
      if (saved === null) write(BACKUP_KEY, backup, backup);
    }
    const data = createDemoSeed(
      "fields" in legacy.raw ? JSON.parse(legacy.raw.fields) : undefined,
      "operations" in legacy.raw
        ? JSON.parse(legacy.raw.operations)
        : undefined,
    );
    if (
      localStorage.getItem(SNAPSHOT_KEY) !== null ||
      readLegacy().backup !== backup
    )
      throw new DemoStorageError(
        "CONCURRENT_CHANGE",
        "Demo-данные изменились. Повторите чтение.",
        backup,
      );
    write(SNAPSHOT_KEY, JSON.stringify(data), backup);
    return { data, error: null, legacyBackup: backup };
  } catch (error) {
    return {
      data: null,
      error:
        error instanceof DemoStorageError
          ? error
          : new DemoStorageError(
              "INVALID_STORAGE",
              `Не удалось прочитать или перенести demo-данные: ${error instanceof Error ? error.message : "ошибка хранилища"}. Скачайте исходную копию.`,
              backup,
            ),
      legacyBackup: backup,
    };
  }
}
export function requireDemoSnapshot(): DemoSnapshot {
  const result = readDemoSnapshot();
  if (!result.data) throw result.error;
  return result.data;
}
/** Synchronous callback and a final source check prevent stale/reentrant writes.
 * localStorage commits a whole snapshot atomically; it has no cross-tab CAS primitive. */
export function mutateDemoSnapshot<T>(fn: (data: DemoSnapshot) => T): T {
  const result = readDemoSnapshot();
  if (!result.data) throw result.error;
  const before = localStorage.getItem(SNAPSHOT_KEY);
  if (before === null)
    throw new DemoStorageError(
      "CONCURRENT_CHANGE",
      "Demo-данные удалены в другой вкладке",
      result.legacyBackup,
    );
  const candidate: unknown = JSON.parse(before);
  validateSnapshot(candidate);
  const value = fn(candidate);
  if (value && typeof value === "object" && "then" in value)
    throw new DemoStorageError(
      "ASYNC_MUTATION",
      "Изменение demo должно быть синхронным",
      result.legacyBackup,
    );
  candidate.revision++;
  validateSnapshot(candidate);
  if (localStorage.getItem(SNAPSHOT_KEY) !== before)
    throw new DemoStorageError(
      "CONCURRENT_CHANGE",
      "Demo-данные изменились в другой вкладке. Повторите действие.",
      result.legacyBackup,
    );
  const output = copy(value);
  write(SNAPSHOT_KEY, JSON.stringify(candidate), result.legacyBackup);
  return output;
}
export function exportLegacyBackup(): Blob {
  let raw: string | null;
  try {
    raw = localStorage.getItem(BACKUP_KEY) ?? readLegacy().backup;
  } catch {
    throw new DemoStorageError(
      "STORAGE_READ_FAILED",
      "Не удалось прочитать резервную копию",
    );
  }
  if (raw === null)
    throw new DemoStorageError(
      "NO_LEGACY_BACKUP",
      "Исходные данные v1 отсутствуют",
    );
  return new Blob([raw], { type: "application/json;charset=utf-8" });
}

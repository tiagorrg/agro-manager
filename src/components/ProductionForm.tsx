import { useState, type FormEvent, type ReactNode } from "react";
import { useAuth } from "../features/auth";

/** Common boundary: errors keep child inputs mounted; only successful writes close a form. */
export default function ProductionForm({
  title,
  children,
  onSubmit,
  onCancel,
  submitLabel = "Сохранить",
  disabled = false,
  testId,
}: {
  title: string;
  children: ReactNode;
  onSubmit: () => Promise<void>;
  onCancel: () => void;
  submitLabel?: string;
  disabled?: boolean;
  testId?: string;
}) {
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || disabled || user?.role !== "agronomist") return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Ошибка сохранения",
      );
    } finally {
      setSaving(false);
    }
  }
  if (user?.role !== "agronomist") return <p>Доступно только чтение</p>;
  return (
    <form
      aria-label={title}
      data-testid={testId}
      onSubmit={submit}
      className="grid gap-4 rounded-xl border border-gray-200 bg-white p-5"
    >
      <h2 className="text-lg font-semibold">{title}</h2>
      <fieldset disabled={saving} className="grid gap-3 min-w-0">
        {children}
      </fieldset>
      {error && (
        <p
          role="alert"
          data-testid="error-message"
          className="text-sm text-red-700"
        >
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={saving || disabled}
          className="rounded-lg bg-green-700 px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? "Сохранение…" : submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg border px-4 py-2"
        >
          Отмена
        </button>
      </div>
    </form>
  );
}
export function FormInput({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="grid gap-1 text-sm text-gray-700">
      {label}
      <input
        {...props}
        className="w-full min-w-0 rounded-lg border border-gray-300 px-3 py-2"
      />
    </label>
  );
}
export function FormModal({ children }: { children: ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/30 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-xl">
        {children}
      </div>
    </div>
  );
}

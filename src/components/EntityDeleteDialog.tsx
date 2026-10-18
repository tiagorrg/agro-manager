import ProductionForm, { FormModal } from "./ProductionForm";
export default function EntityDeleteDialog({
  label,
  onDelete,
  onDeleted,
  onCancel,
}: {
  label: string;
  onDelete: () => Promise<unknown>;
  onDeleted: () => void;
  onCancel: () => void;
}) {
  return (
    <FormModal>
      <ProductionForm
        title={`Удалить: ${label}`}
        onCancel={onCancel}
        submitLabel="Удалить"
        onSubmit={async () => {
          await onDelete();
          onDeleted();
        }}
      >
        <p>
          Удалить запись «{label}»? Используемые записи защищены от удаления.
        </p>
      </ProductionForm>
    </FormModal>
  );
}

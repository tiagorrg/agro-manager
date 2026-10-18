import { useSelectedSeasonData } from "../../shared/lib/useSeasonData";
import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { fetchFieldDetail } from "../../shared/api/fields";
import { useAuth } from "../../features/auth";
import FieldHeader from "../../components/FieldHeader";
import FieldMetrics from "../../components/FieldMetrics";
import OperationsTable from "../../components/OperationsTable";
import FieldEditModal from "../../components/FieldEditModal";
import FieldYieldChart from "../../components/FieldYieldChart";
import FieldOperationsTimeline from "../../components/FieldOperationsTimeline";
import FieldSeasonSummary from "../../components/FieldSeasonSummary";
import FieldSeasonPlan from "../../components/FieldSeasonPlan";

export default function FieldDetailPage() {
  const { user } = useAuth();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {data: field, loading, error, reload} = useSelectedSeasonData(seasonId => fetchFieldDetail(id!, seasonId), id);
  const [editOpen, setEditOpen] = useState(false);

  return (
    <div className="max-w-3xl mx-auto py-8 px-4">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 mb-6 transition-colors"
      >
        ← Назад
      </button>

      {loading && (
        <div className="space-y-4 animate-pulse">
          <div className="h-8 w-56 bg-gray-200 rounded-lg" />
          <div className="h-4 w-32 bg-gray-100 rounded" />
          <div className="mt-6 grid grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 bg-gray-100 rounded-2xl" />
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="text-red-400 text-sm">Не удалось загрузить данные поля: {error}</div>
      )}

      {field && editOpen && (
        <FieldEditModal
          field={field}
          onClose={() => setEditOpen(false)}
          onSave={() => {
            reload();
            setEditOpen(false);
          }}
        />
      )}

      {field && (
        <>
          <FieldHeader field={field} onEdit={user?.role === "agronomist" ? () => setEditOpen(true) : undefined} />
          <FieldMetrics field={field} />
          <FieldSeasonSummary field={field} />
          <FieldSeasonPlan field={field} />
          {/* Аналитика */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <h2 className="text-sm font-semibold text-gray-700 mb-4">Урожайность сборов выбранного сезона</h2>
              <FieldYieldChart harvests={field.harvests} />
            </div>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <h2 className="text-sm font-semibold text-gray-700 mb-4">Таймлайн операций</h2>
              <FieldOperationsTimeline operations={field.operations} />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <h2 className="text-sm font-semibold text-gray-700 mb-3">Все операции</h2>
            <OperationsTable operations={field.operations} />
          </div>
        </>
      )}
    </div>
  );
}

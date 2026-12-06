import {useAuth} from "../../features/auth";
import { useSelectedSeasonData } from "../../shared/lib/useSeasonData";
import { useSeasonStore } from "../../store/seasonStore";
import { useEffect, useMemo, useState } from "react";
import type {
  CreateDocumentTemplateInput,
  DocumentTemplatesCatalog,
  DocumentTemplate,
  GenerateDocumentInput,
} from "../../entities/document/types";
import { fetchFields } from "../../shared/api/fields";
import { fetchOperations } from "../../shared/api/operations";
import {
  createDocumentTemplate,
  deleteDocumentTemplate,
  fetchDocumentTemplates,
  generateDocument,
} from "../../shared/api/documents";
import type { Field } from "../../entities/field/types";
import DocumentTemplateUploadForm from "../../components/DocumentTemplateUploadForm";
import DocumentTemplatesPanel from "../../components/DocumentTemplatesPanel";
import DocumentGenerationPanel from "../../components/DocumentGenerationPanel";
import { buildGeneratedFileName, downloadGeneratedDocument } from "./docx";
import { fileToBase64 } from "./storage";

function sortTemplates(templates: DocumentTemplate[]) {
  return templates
    .slice()
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export default function DocumentsPage() {
  const {user}=useAuth();
  const canEdit=user?.role === "agronomist";
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [tokenCatalogByType, setTokenCatalogByType] = useState<
    DocumentTemplatesCatalog["tokenCatalogByType"]
  >({
    single_document: [],
    registry_document: [],
  });
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const seasonId = useSeasonStore(s => s.selectedSeasonId);
  const {data: operationData, loading: operationsLoading, error: operationsError} = useSelectedSeasonData(fetchOperations);
  const {data: fieldData, error: fieldsError} = useSelectedSeasonData(fetchFields);
  const operations = useMemo(() => operationData ?? [], [operationData]);
  const fields = useMemo(() => fieldData ?? [], [fieldData]);
  const [generationSeason, setGenerationSeason] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generationSuccess, setGenerationSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetchDocumentTemplates()
      .then((payload) => {
        if (!cancelled) {
          setTemplates(sortTemplates(payload.templates));
          setTokenCatalogByType(payload.tokenCatalogByType);
          setTemplatesError(null);
          setTemplatesLoading(false);
        }
      })
      .catch((error: Error) => {
        if (!cancelled) {
          setTemplatesError(error.message);
          setTemplatesLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const validTemplates = useMemo(
    () => templates.filter((template) => template.isValid),
    [templates],
  );

  const availableFields = useMemo(() => {
    if (fields.length > 0) {
      return fields;
    }

    const uniqueFields = new Map<string, Field>();

    operations.forEach((operation) => {
      if (operation.field) {
        uniqueFields.set(operation.field.id, operation.field);
      }
    });

    return Array.from(uniqueFields.values());
  }, [fields, operations]);

  const handleCreateTemplate = async ({
    name,
    type,
    file,
  }: {
    name: string;
    type: CreateDocumentTemplateInput["type"];
    file: File;
  }) => {
    setIsCreating(true);
    setCreateError(null);

    try {
      const templateContentBase64 = await fileToBase64(file);
      const createdTemplate = await createDocumentTemplate({
        name,
        type,
        templateFileName: file.name,
        templateContentBase64,
      });

      setTemplates((previous) => sortTemplates([createdTemplate, ...previous]));
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Не удалось загрузить шаблон.");
      throw error;
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    setDeleteId(id);

    try {
      await deleteDocumentTemplate(id);
      setTemplates((previous) => previous.filter((template) => template.id !== id));
      setTemplatesError(null);
    } catch (error) {
      setTemplatesError(
        error instanceof Error ? error.message : "Не удалось удалить шаблон.",
      );
    } finally {
      setDeleteId(null);
    }
  };

  const handleGenerateDocument = async (payload: GenerateDocumentInput) => {
    const template = templates.find((item) => item.id === payload.templateId);

    if (!template) {
      setGenerationError("Шаблон не найден. Обновите страницу и попробуйте снова.");
      return;
    }

    setGenerationSeason(seasonId);
    setIsGenerating(true);
    setGenerationError(null);
    setGenerationSuccess(null);

    try {
      if (!seasonId) throw new Error("Выберите сезон");
      const blob = await generateDocument({...payload, seasonId});
      if (useSeasonStore.getState().selectedSeasonId !== seasonId) return;
      const fileName = buildGeneratedFileName(template, payload.mode, payload);
      downloadGeneratedDocument(blob, fileName);
      setGenerationSuccess(`Документ ${fileName} сформирован и скачан.`);
    } catch (error) {
      if (useSeasonStore.getState().selectedSeasonId !== seasonId) return;
      setGenerationError(
        error instanceof Error ? error.message : "Не удалось сформировать документ.",
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="py-6 flex flex-col gap-6">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Документы</h1>
          <p className="mt-1 text-sm text-gray-400 max-w-3xl">
            Загрузка, валидация DOCX-шаблонов и генерация актов и реестров по операциям.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-sm text-gray-500">
          <span className="rounded-full bg-white border border-gray-200 px-3 py-1.5">
            Шаблонов: {templates.length}
          </span>
          <span className="rounded-full bg-white border border-gray-200 px-3 py-1.5">
            Валидных: {validTemplates.length}
          </span>
          <span className="rounded-full bg-white border border-gray-200 px-3 py-1.5">
            Операций: {operations.length}
          </span>
        </div>
      </div>

      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] items-start">
        <div className="flex flex-col gap-6 min-w-0">
          {canEdit ? (
            <DocumentTemplateUploadForm
              isSubmitting={isCreating}
              error={createError}
              onSubmit={handleCreateTemplate}
            />
          ) : (
            <section className="min-w-0 bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-gray-800">Загрузка шаблонов</h2>
                <span className="text-[11px] font-medium text-gray-500 bg-gray-100 px-2.5 py-0.5 rounded-full">
                  Только чтение
                </span>
              </div>
              <p className="text-sm text-gray-500">
                Добавление и удаление DOCX-шаблонов доступны роли «Агроном». Вы можете просматривать
                загруженные шаблоны и формировать документы справа.
              </p>
            </section>
          )}

          <DocumentTemplatesPanel
            templates={templates}
            tokenCatalogByType={tokenCatalogByType}
            isLoading={templatesLoading}
            error={templatesError}
            deletingId={deleteId}
            onDelete={canEdit ? handleDeleteTemplate : undefined}
          />
        </div>

        <div className="min-w-0">
          <DocumentGenerationPanel
            key={seasonId}
            templates={templates}
            operations={operations}
            fields={availableFields}
            isLoadingMeta={templatesLoading || operationsLoading}
            operationsError={operationsError ?? fieldsError}
            isGenerating={isGenerating}
            generationError={generationSeason === seasonId ? generationError : null}
            generationSuccess={generationSeason === seasonId ? generationSuccess : null}
            onGenerate={handleGenerateDocument}
          />
        </div>
      </div>
    </div>
  );
}

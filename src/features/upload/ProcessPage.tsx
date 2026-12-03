import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { processBatchFiles } from '@/engine/batch';
import { rowNeedsReview } from '@/engine/flags';
import { normalizeParserSettings } from '@/engine/settings';
import type {
  BatchResult,
  BatchStats,
  CompanyOption,
  DmedRow,
  TemplateConfig,
  TemplateOption,
} from '@/engine/types';
import { exportDmedCsv } from '@/export/csv';
import { DEFAULT_TEMPLATE_CONFIG } from '@/export/defaultTemplate';
import { buildExportFilename, triggerBrowserDownload } from '@/export/download';
import { assertSpreadsheetUpload } from '@/lib/fileGuards';
import {
  loadAuditExport,
  loadJsZip,
  loadTemplateHeaders,
  loadXlsxTemplateExport,
  prefetchWhenIdle,
} from '@/lib/lazyModules';
import { PageHeader } from '@/components/PageHeader';
import { toast } from '@/lib/toast';
import { AuditGrid, type EditableDmedField } from '@/features/grid/AuditGrid';
import { SummaryCards } from '@/features/upload/SummaryCards';
import { UploadPanel } from '@/features/upload/UploadPanel';

export type ProcessPageProps = {
  companies?: CompanyOption[];
  templates?: TemplateOption[];
  loadTemplateBuffer?: (storagePath: string) => Promise<ArrayBuffer>;
  onBatchProcessed?: (meta: {
    companyId?: string;
    templateId?: string;
    stats: BatchStats;
  }) => void | Promise<void>;
};

interface LocalTemplateState {
  config: TemplateConfig;
  buffer?: ArrayBuffer;
}

function resolveDefaultTemplateValue(
  templates: TemplateOption[],
  companyId: string,
): string {
  if (companyId) {
    const companyMatch = templates.find((t) => t.companyId === companyId);
    if (companyMatch) return companyMatch.id;
  }
  const globalMatch = templates.find((t) => t.isGlobal || !t.companyId);
  return globalMatch ? globalMatch.id : '__default__';
}

function createBlankRow(): DmedRow {
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id: `manual:${randomSuffix}`,
    nota: '',
    numeroCompleto: '',
    cpfTitular: '',
    nomeTitular: '',
    flags: [],
    discriminacao: '',
    arquivo: '',
  };
}

export function ProcessPage({
  companies = [],
  templates = [],
  loadTemplateBuffer,
  onBatchProcessed,
}: ProcessPageProps) {
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [selectedTemplateValue, setSelectedTemplateValue] = useState(() =>
    resolveDefaultTemplateValue(templates, ''),
  );
  const [hasManualTemplateChoice, setHasManualTemplateChoice] = useState(false);

  const [localTemplate, setLocalTemplate] = useState<LocalTemplateState | null>(null);
  const [localTemplateError, setLocalTemplateError] = useState<string | null>(null);

  const [retainedFiles, setRetainedFiles] = useState<File[]>([]);
  const [batchRevision, setBatchRevision] = useState(0);
  const [batchResult, setBatchResult] = useState<BatchResult | null>(null);
  const [rows, setRows] = useState<DmedRow[]>([]);
  const [isDirty, setIsDirty] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processError, setProcessError] = useState<string | null>(null);
  const [isExportingXlsx, setIsExportingXlsx] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const templateBufferCacheRef = useRef<Map<string, ArrayBuffer>>(new Map());

  // O leitor de ZIP é pequeno e é o próximo passo provável: baixa quando ocioso
  useEffect(() => prefetchWhenIdle(loadJsZip), []);

  // Com a grade na tela, deixa a exportação pronta para o clique
  const hasBatch = batchResult !== null;
  useEffect(() => {
    if (!hasBatch) return undefined;
    return prefetchWhenIdle(loadXlsxTemplateExport, loadAuditExport);
  }, [hasBatch]);

  // Keep template selection aligned with company/templates props until user manually picks one
  useEffect(() => {
    if (selectedTemplateValue === '__local__' || hasManualTemplateChoice) {
      return;
    }
    setSelectedTemplateValue(resolveDefaultTemplateValue(templates, selectedCompanyId));
  }, [templates, selectedCompanyId, selectedTemplateValue, hasManualTemplateChoice]);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === selectedCompanyId),
    [companies, selectedCompanyId],
  );

  const selectedRemoteTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateValue),
    [templates, selectedTemplateValue],
  );

  const activeTemplateConfig: TemplateConfig = useMemo(() => {
    if (selectedTemplateValue === '__local__' && localTemplate) {
      return localTemplate.config;
    }
    if (selectedRemoteTemplate) {
      return selectedRemoteTemplate;
    }
    return DEFAULT_TEMPLATE_CONFIG;
  }, [selectedTemplateValue, localTemplate, selectedRemoteTemplate]);

  const activeTemplateId =
    selectedTemplateValue !== '__local__' && selectedRemoteTemplate
      ? selectedRemoteTemplate.id
      : undefined;

  const handleCompanyChange = (companyId: string) => {
    setSelectedCompanyId(companyId);
    if (selectedTemplateValue !== '__local__') {
      setHasManualTemplateChoice(false);
      setSelectedTemplateValue(resolveDefaultTemplateValue(templates, companyId));
    }
  };

  const handleTemplateChange = (value: string) => {
    setHasManualTemplateChoice(true);
    setSelectedTemplateValue(value);
  };

  const handleLocalTemplateFile = async (file: File) => {
    setLocalTemplateError(null);
    try {
      const buffer = await file.arrayBuffer();
      const fileType: 'xlsx' | 'csv' = file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx';
      assertSpreadsheetUpload(file.name, buffer, fileType);
      const { detectTemplateHeaders } = await loadTemplateHeaders();
      const detected = detectTemplateHeaders(buffer, fileType);
      const mappings =
        detected.suggestedMappings.length > 0
          ? detected.suggestedMappings
          : DEFAULT_TEMPLATE_CONFIG.mappings;

      if (detected.suggestedMappings.length === 0) {
        setLocalTemplateError(
          'Nenhuma coluna DMED foi identificada automaticamente neste modelo; aplicado mapeamento padrão.',
        );
      }

      setLocalTemplate({
        config: {
          name: `${file.name} (sessão)`,
          fileType,
          sheetName: detected.sheetName,
          headerRow: detected.headerRow,
          dataStartRow: detected.dataStartRow,
          mappings,
        },
        buffer: fileType === 'xlsx' ? buffer : undefined,
      });
      setSelectedTemplateValue('__local__');
      setHasManualTemplateChoice(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Não foi possível ler o modelo selecionado.';
      setLocalTemplateError(message);
    }
  };

  const handleClearLocalTemplate = () => {
    setLocalTemplate(null);
    setLocalTemplateError(null);
    setHasManualTemplateChoice(false);
    setSelectedTemplateValue(resolveDefaultTemplateValue(templates, selectedCompanyId));
  };

  const runBatch = useCallback(
    async (files: File[]) => {
      setIsProcessing(true);
      setProcessError(null);
      setExportError(null);
      try {
        const result = await processBatchFiles(
          files,
          normalizeParserSettings(selectedCompany?.settings),
        );
        setRetainedFiles(files);
        setBatchRevision((prev) => prev + 1);
        setBatchResult(result);
        setRows(result.rows);
        setIsDirty(false);

        if (onBatchProcessed) {
          try {
            await onBatchProcessed({
              companyId: selectedCompanyId || undefined,
              templateId: activeTemplateId,
              stats: result.stats,
            });
          } catch {
            // Optional metadata persistence must never block local processing
          }
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Falha inesperada ao ler ou processar os arquivos selecionados.';
        setProcessError(message);
      } finally {
        setIsProcessing(false);
      }
    },
    [onBatchProcessed, selectedCompanyId, selectedCompany, activeTemplateId],
  );

  const handleFilesSelected = async (files: File[]) => {
    await runBatch(files);
  };

  const handleReprocess = async () => {
    if (retainedFiles.length === 0) return;
    if (
      isDirty &&
      !window.confirm(
        'Existem edições manuais na grade. Deseja reprocessar os arquivos e descartar as alterações?',
      )
    ) {
      return;
    }
    await runBatch(retainedFiles);
  };

  // Funções estáveis (useCallback sem dependências): as linhas memoizadas da grade
  // não são redesenhadas quando outra linha muda.
  const handleUpdateRow = useCallback(
    <K extends EditableDmedField>(id: string, field: K, value: DmedRow[K]) => {
      setRows((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
      setIsDirty(true);
    },
    [],
  );

  const handleMutateRows = useCallback((updater: (prev: DmedRow[]) => DmedRow[]) => {
    setRows(updater);
    setIsDirty(true);
  }, []);

  const handleAddRow = useCallback(() => {
    setRows((prev) => [...prev, createBlankRow()]);
    setIsDirty(true);
  }, []);

  const handleDeleteRow = useCallback((id: string) => {
    setRows((prev) => prev.filter((row) => row.id !== id));
    setIsDirty(true);
  }, []);

  const exportCompanyLabel = selectedCompany?.nomeFantasia || selectedCompany?.razaoSocial;

  const handleExportCsv = () => {
    setExportError(null);
    const csv = exportDmedCsv(rows, activeTemplateConfig);
    const filename = buildExportFilename(exportCompanyLabel, 'csv');
    triggerBrowserDownload(csv, filename, 'text/csv;charset=utf-8');
    toast('CSV exportado', { description: filename });
  };

  const handleExportAudit = async () => {
    if (!batchResult) return;
    setExportError(null);
    try {
      const { exportAuditXlsx } = await loadAuditExport();
      const bytes = exportAuditXlsx({ ...batchResult, rows });
      const auditLabel = exportCompanyLabel ? `${exportCompanyLabel}-auditoria` : 'auditoria';
      const filename = buildExportFilename(auditLabel, 'xlsx');
      triggerBrowserDownload(
        bytes,
        filename,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      toast('Relatório de auditoria exportado', { description: filename });
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Falha ao gerar o relatório de auditoria.',
      );
    }
  };

  const handleExportXlsx = async () => {
    setExportError(null);
    setIsExportingXlsx(true);
    try {
      let templateBuffer: ArrayBuffer | undefined;
      if (selectedTemplateValue === '__local__' && localTemplate?.buffer) {
        templateBuffer = localTemplate.buffer;
      } else if (
        selectedRemoteTemplate?.fileType === 'xlsx' &&
        selectedRemoteTemplate.storagePath &&
        loadTemplateBuffer
      ) {
        const cacheKey = selectedRemoteTemplate.storagePath;
        const cached = templateBufferCacheRef.current.get(cacheKey);
        if (cached) {
          templateBuffer = cached;
        } else {
          const downloaded = await loadTemplateBuffer(cacheKey);
          templateBufferCacheRef.current.set(cacheKey, downloaded);
          templateBuffer = downloaded;
        }
      }

      const { exportDmedXlsx } = await loadXlsxTemplateExport();
      const bytes = await exportDmedXlsx(rows, activeTemplateConfig, templateBuffer);
      const filename = buildExportFilename(exportCompanyLabel, 'xlsx');
      triggerBrowserDownload(
        bytes,
        filename,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      toast('Planilha XLSX exportada', { description: filename });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Falha ao gerar arquivo XLSX para exportação.';
      setExportError(message);
    } finally {
      setIsExportingXlsx(false);
    }
  };

  const liveReviewCount = useMemo(
    () => rows.filter(rowNeedsReview).length,
    [rows],
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow="Etapa 1 de 2 · Conferência"
        title="Processar XMLs"
        description="Leia as NFS-e, confira as notas na grade e exporte a planilha da Dmed para corrigir com os emitentes. Nenhum XML ou dado de paciente sai do navegador."
      />
      <UploadPanel
        companies={companies}
        selectedCompanyId={selectedCompanyId}
        onCompanyChange={handleCompanyChange}
        templates={templates}
        selectedTemplateValue={selectedTemplateValue}
        onTemplateChange={handleTemplateChange}
        localTemplateConfig={localTemplate?.config ?? null}
        localTemplateError={localTemplateError}
        onLocalTemplateFile={handleLocalTemplateFile}
        onClearLocalTemplate={handleClearLocalTemplate}
        isProcessing={isProcessing}
        processError={processError}
        retainedFilesCount={retainedFiles.length}
        onFilesSelected={handleFilesSelected}
      />

      {batchResult && (
        <>
          <SummaryCards stats={batchResult.stats} liveReviewCount={liveReviewCount} />
          <AuditGrid
            batchRevision={batchRevision}
            rows={rows}
            skipped={batchResult.skipped}
            errors={batchResult.errors}
            isDirty={isDirty}
            hasFilesInMemory={retainedFiles.length > 0}
            isProcessing={isProcessing}
            isExportingXlsx={isExportingXlsx}
            exportError={exportError}
            onUpdateRow={handleUpdateRow}
            onMutateRows={handleMutateRows}
            onAddRow={handleAddRow}
            onDeleteRow={handleDeleteRow}
            onReprocess={handleReprocess}
            onExportXlsx={handleExportXlsx}
            onExportCsv={handleExportCsv}
            onExportAudit={handleExportAudit}
          />
        </>
      )}
    </div>
  );
}

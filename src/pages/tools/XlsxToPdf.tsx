import React from 'react';
import { useTranslation } from 'react-i18next';
import { ToolLayout } from '@/components/ui-custom/ToolLayout';
import { xlsxToPdf } from '@/tools/documentConverter';
import type { FileWithPreview } from '@/types';

const XlsxToPdf: React.FC = () => {
  const { t } = useTranslation();

  const handleConvert = async (
    files: FileWithPreview[],
    options: { setProgress: (p: number) => void }
  ) => {
    const total = files.length;
    for (let i = 0; i < total; i++) {
      const f = files[i];
      const startP = Math.round((i / total) * 100);
      const endP = Math.round(((i + 1) / total) * 100);

      options.setProgress(startP + 20);
      const pdfBlob = await xlsxToPdf(f.file);
      options.setProgress(endP);

      f.result = pdfBlob;
      f.resultUrl = URL.createObjectURL(pdfBlob);
    }
    options.setProgress(100);
  };

  return (
    <ToolLayout
      toolId="xlsx-to-pdf"
      title={t('tools.xlsxToPdf.title')}
      description={t('tools.xlsxToPdf.description')}
      seoTitle={t('tools.xlsxToPdf.seoTitle')}
      seoDescription={t('tools.xlsxToPdf.seoDescription')}
      accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
      multiple={true}
      maxFiles={20}
      onConvert={handleConvert}
      outputFormat="pdf"
      keywords={['xlsx to pdf', 'excel to pdf', 'convert spreadsheet to pdf']}
      proRequired={{ maxFiles: 3, trigger: 'batch' }}
    />
  );
};

export default XlsxToPdf;

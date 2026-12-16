import React from 'react';
import { useTranslation } from 'react-i18next';
import { ToolLayout } from '@/components/ui-custom/ToolLayout';
import { docxToPdf } from '@/tools/documentConverter';
import type { FileWithPreview } from '@/types';

const DocxToPdf: React.FC = () => {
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
      const pdfBlob = await docxToPdf(f.file);
      options.setProgress(endP);

      f.result = pdfBlob;
      f.resultUrl = URL.createObjectURL(pdfBlob);
    }
    options.setProgress(100);
  };

  return (
    <ToolLayout
      toolId="docx-to-pdf"
      title={t('tools.docxToPdf.title')}
      description={t('tools.docxToPdf.description')}
      seoTitle={t('tools.docxToPdf.seoTitle')}
      seoDescription={t('tools.docxToPdf.seoDescription')}
      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      multiple={true}
      maxFiles={20}
      onConvert={handleConvert}
      outputFormat="pdf"
      keywords={['docx to pdf', 'convert word to pdf', 'word to pdf online free']}
      proRequired={{ maxFiles: 3, trigger: 'batch' }}
    />
  );
};

export default DocxToPdf;

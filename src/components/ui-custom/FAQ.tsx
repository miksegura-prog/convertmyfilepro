import React from 'react';
import { useTranslation } from 'react-i18next';
import { FAQSchema } from './SEO';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

interface FAQItem {
  question: string;
  answer: string;
}

interface FAQProps {
  items?: FAQItem[];
  /** Corresponds to toolFaq[toolId] in the ES and EN catalogs. */
  toolId?: string;
  /** SEO landing pages already render their own FAQPage schema. */
  includeSchema?: boolean;
}

const isFaqList = (value: unknown): value is FAQItem[] =>
  Array.isArray(value) &&
  value.every((item) =>
    typeof item?.question === 'string' &&
    typeof item?.answer === 'string'
  );

export const FAQ: React.FC<FAQProps> = ({ items, toolId, includeSchema = true }) => {
  const { t } = useTranslation();
  const translated = toolId
    ? t(`toolFaq.${toolId}`, { returnObjects: true })
    : null;

  // Per-tool FAQ takes precedence over legacy generic/copy-pasted FAQ entries.
  // Never show image-specific questions in an unrelated category.
  const faqs = isFaqList(translated)
    ? translated
    : isFaqList(items)
      ? items
      : [];

  if (faqs.length === 0) return null;

  return (
    <>
      {includeSchema && <FAQSchema faqs={faqs} />}
      <section className="py-12">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-2xl font-bold text-center text-[var(--color-text)] mb-8">
            {t('faq.title')}
          </h2>
          <Accordion type="single" collapsible className="space-y-4">
            {faqs.map((faq, index) => (
              <AccordionItem
                key={index}
                value={`item-${index}`}
                className="bg-white dark:bg-[var(--color-card)] border border-[var(--color-border)] rounded-xl px-6 data-[state=open]:shadow-md transition-shadow"
              >
                <AccordionTrigger className="text-left text-[var(--color-text)] hover:no-underline py-4">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-[var(--color-muted)] pb-4">
                  {faq.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>
    </>
  );
};

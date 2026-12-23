import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ExternalLink, PlayCircle, Video } from 'lucide-react';
import { SEO } from '@/components/ui-custom/SEO';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { videoTutorials } from '@/data/tutorials';

const Tutorials: React.FC = () => {
  const { t } = useTranslation();
  return (
    <>
      <SEO title={t('tutorials.title')} description={t('tutorials.description')}
        canonical="https://www.convertmyfilepro.com/tutorials" />
      <section className="mx-auto max-w-4xl py-8 md:py-12">
        <header className="mb-9 text-center">
          <h1 className="mb-3 text-3xl font-bold md:text-4xl">{t('tutorials.title')}</h1>
          <p className="mx-auto max-w-xl text-[var(--color-muted)]">{t('tutorials.description')}</p>
        </header>
        <div className="grid gap-5">
          {videoTutorials.map(tutorial => (
            <Card key={tutorial.toolId} className="overflow-hidden border border-[var(--color-border)] p-0">
              <div className="flex flex-col sm:flex-row">
                <a href={tutorial.videoUrl} target="_blank" rel="noopener noreferrer"
                  aria-label={t('tutorials.watch') + ': ' + t(tutorial.titleKey)}
                  className="flex min-h-40 shrink-0 flex-col items-center justify-center gap-3 bg-[var(--color-primary)]/10 px-8 py-6 text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary)]/15 sm:w-44">
                  <PlayCircle className="h-12 w-12" aria-hidden="true" />
                  <span className="text-sm font-medium tabular-nums">{tutorial.duration} · {t(tutorial.languageKey)}</span>
                </a>
                <div className="flex-1 space-y-4 p-5 sm:p-6">
                  <h2 className="text-xl font-semibold">{t(tutorial.titleKey)}</h2>
                  <p className="text-sm leading-relaxed text-[var(--color-muted)]">{t(tutorial.descriptionKey)}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button asChild>
                      <a href={tutorial.videoUrl} target="_blank" rel="noopener noreferrer">
                        <PlayCircle aria-hidden="true" />{t('tutorials.watch')}<ExternalLink aria-hidden="true" />
                      </a>
                    </Button>
                    {tutorial.shortUrl && <Button asChild variant="outline">
                      <a href={tutorial.shortUrl} target="_blank" rel="noopener noreferrer">
                        <Video aria-hidden="true" />{t('tutorials.short')}<ExternalLink aria-hidden="true" />
                      </a>
                    </Button>}
                    <Button asChild variant="ghost">
                      <Link to={tutorial.toolPath}>{t('tutorials.openTool')}<ArrowRight aria-hidden="true" /></Link>
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </>
  );
};
export default Tutorials;

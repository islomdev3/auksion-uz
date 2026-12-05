import { Link } from 'react-router-dom';
import { Gavel } from 'lucide-react';
import { useLanguage } from '@/lib/i18n/context';

export function Footer() {
  const { t } = useLanguage();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-20 border-t border-border/60 bg-secondary/40">
      <div className="container mx-auto max-w-7xl px-4 py-14">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div className="max-w-sm">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                <Gavel className="h-[18px] w-[18px]" />
              </span>
              <span className="text-lg font-extrabold tracking-tight">Auksion UZ</span>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t('footer.description')}
            </p>
          </div>

          <nav className="flex flex-col gap-3 text-sm">
            <span className="eyebrow">{t('footer.platform')}</span>
            <Link to="/" className="text-muted-foreground transition-colors hover:text-primary">
              {t('nav.home')}
            </Link>
            <Link to="/listings/create" className="text-muted-foreground transition-colors hover:text-primary">
              {t('nav.create')}
            </Link>
            <Link to="/my-activity" className="text-muted-foreground transition-colors hover:text-primary">
              {t('nav.myActivity')}
            </Link>
          </nav>

          <nav className="flex flex-col gap-3 text-sm">
            <span className="eyebrow">{t('footer.trust')}</span>
            <span className="text-muted-foreground">{t('footer.securePayment')}</span>
            <span className="text-muted-foreground">{t('footer.verifiedSellers')}</span>
            <span className="text-muted-foreground">{t('footer.support')}</span>
          </nav>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-border/60 pt-6 text-xs text-muted-foreground sm:flex-row">
          <span>© {year} Auksion UZ. {t('footer.rights')}.</span>
          <span>{t('footer.madeIn')}</span>
        </div>
      </div>
    </footer>
  );
}

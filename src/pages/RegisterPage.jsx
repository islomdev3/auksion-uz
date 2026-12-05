import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Gavel, Loader2, Mail, Lock, User as UserIcon, ArrowRight, ShieldCheck, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLanguage } from '@/lib/i18n/context';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';
import { toast } from 'sonner';

export default function RegisterPage() {
  const { t } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && user) navigate('/', { replace: true });
  }, [authLoading, user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !password) return;
    if (password.length < 6) {
      toast.error(t('auth.weakPassword'));
      return;
    }
    setSubmitting(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: fullName.trim() } },
    });
    setSubmitting(false);

    if (error) {
      const msg = error.message || '';
      if (/already|registered/i.test(msg)) toast.error(t('auth.emailExists'));
      else if (/invalid/i.test(msg)) toast.error(t('auth.invalidEmail'));
      else if (/rate limit|security purposes|too many/i.test(msg)) toast.error(t('auth.rateLimited'));
      else toast.error(msg);
      return;
    }
    if (data.session) {
      toast.success(t('auth.welcomeBack'));
      navigate('/', { replace: true });
    } else {
      // Email tasdiqlash yoqilgan bo'lsa, sessiya berilmaydi — foydalanuvchiga
      // "xush kelibsiz" emas, tasdiqlash havolasi yuborilgani aytiladi.
      toast.success(t('auth.confirmEmailSent'));
      navigate('/login');
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-[radial-gradient(circle_at_top,_hsl(28_92%_48%/0.10),_transparent_55%)] px-4 py-12">
      <div className="mx-auto grid w-full max-w-4xl overflow-hidden rounded-3xl border border-border/70 bg-card shadow-lift md:min-h-[540px] md:grid-cols-[1.05fr_1fr]">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-[linear-gradient(160deg,#221610_0%,#3a2417_55%,#7c3c12_100%)] p-10 text-white md:flex">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary/30 blur-3xl" />
          <div className="relative flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Gavel className="h-[18px] w-[18px]" />
            </span>
            <span className="text-lg font-extrabold tracking-tight">Auksion UZ</span>
          </div>

          <div className="relative space-y-5">
            <h2 className="text-3xl font-extrabold leading-tight">{t('auth.brandRegisterTitle')}</h2>
            <p className="text-sm leading-relaxed text-white/70">{t('auth.brandRegisterText')}</p>
            <ul className="space-y-3 text-sm text-white/85">
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                {t('auth.phoneAfterDeal')}
              </li>
              <li className="flex items-start gap-2">
                <Zap className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                {t('auth.qaNotify')}
              </li>
            </ul>
          </div>

          <p className="relative text-xs text-white/45">© {new Date().getFullYear()} Auksion UZ</p>
        </aside>

        <div className="flex flex-col justify-center p-6 sm:p-10">
          <div className="mb-8">
            <span className="eyebrow">{t('auth.register')}</span>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">{t('auth.registerTitle')}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{t('auth.registerSubtitle')}</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="fullName">{t('auth.fullName')}</Label>
              <div className="relative">
                <UserIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="fullName"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-11 pl-10"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">{t('auth.email')}</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-11 pl-10"
                  placeholder="you@example.com"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">{t('auth.password')}</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 pl-10"
                />
              </div>
            </div>
            <Button type="submit" size="lg" className="mt-2 w-full" disabled={submitting}>
              {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {t('auth.register')}
              {!submitting && <ArrowRight className="ml-2 h-4 w-4" />}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {t('auth.haveAccount')}{' '}
            <Link to="/login" className="font-semibold text-primary hover:underline">
              {t('auth.signInNow')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, useLocation, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { LanguageProvider, useLanguage } from '@/lib/i18n/context';
import { AuthProvider } from '@/lib/auth/context';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { Toaster } from '@/components/ui/sonner';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Loader2 } from 'lucide-react';
import { syncServerTime } from '@/lib/serverTime';

// Har bir sahifa alohida bo'lakda yuklanadi — birinchi ochilish tezroq
// bo'ladi, og'ir sahifalar (lot, admin) faqat kerak bo'lganda keladi.
const HomePage = lazy(() => import('@/pages/HomePage'));
const ListingDetailPage = lazy(() => import('@/pages/ListingDetailPage'));
const CreateListingPage = lazy(() => import('@/pages/CreateListingPage'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/RegisterPage'));
const MessagesPage = lazy(() => import('@/pages/MessagesPage'));
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage'));
const MyActivityPage = lazy(() => import('@/pages/MyActivityPage'));
const ProfilePage = lazy(() => import('@/pages/ProfilePage'));
const AdminPage = lazy(() => import('@/pages/AdminPage'));

function PageLoader() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  );
}

function NotFoundPage() {
  const { t } = useLanguage();

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-7xl font-extrabold tracking-tight text-foreground/15">404</p>
      <h1 className="text-2xl font-extrabold tracking-tight">{t('notFound.title')}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        {t('notFound.text')}
      </p>
      <Button asChild className="mt-2">
        <Link to="/">{t('notFound.back')}</Link>
      </Button>
    </div>
  );
}

export default function App() {
  const { pathname } = useLocation();
  const isAuthPage = pathname === '/login' || pathname === '/register';

  // Server soatini bir marta va har daqiqada sinxronlaymiz — hisoblagichlar
  // shu ofset bo'yicha yuradi.
  useEffect(() => {
    syncServerTime();
    const interval = setInterval(syncServerTime, 60000);
    return () => clearInterval(interval);
  }, []);

  return (
    <LanguageProvider>
      <AuthProvider>
        <div className="min-h-screen flex flex-col">
          <Header />
          <main className="flex-1">
            <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/listings/create" element={<CreateListingPage />} />
              <Route path="/listings/:id" element={<ListingDetailPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/my-activity" element={<MyActivityPage />} />
              <Route path="/profile/:id" element={<ProfilePage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
            </Suspense>
            </ErrorBoundary>
          </main>
          {!isAuthPage && <Footer />}
        </div>
        <Toaster position="top-right" />
      </AuthProvider>
    </LanguageProvider>
  );
}

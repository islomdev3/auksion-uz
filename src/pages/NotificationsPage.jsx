import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Clock,
  Gavel,
  HelpCircle,
  Loader2,
  MessageSquare,
  TrendingDown,
  Trophy,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/lib/i18n/context';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';
import { formatDateTime } from '@/lib/format';
import { toast } from 'sonner';

// Har bir bildirishnoma turi uchun ikonka va rang — ro'yxatni ko'zdan
// kechirishda nima sodir bo'lganini darhol ko'rish uchun.
const TYPE_STYLES = {
  new_bid: { Icon: Gavel, className: 'bg-primary/10 text-primary' },
  outbid: { Icon: TrendingDown, className: 'bg-destructive/10 text-destructive' },
  won: { Icon: Trophy, className: 'bg-success/10 text-success' },
  sold: { Icon: CheckCircle2, className: 'bg-primary/10 text-primary' },
  question: { Icon: HelpCircle, className: 'bg-warning/10 text-warning' },
  answer: { Icon: MessageSquare, className: 'bg-secondary text-secondary-foreground' },
  ended: { Icon: Clock, className: 'bg-secondary text-secondary-foreground' },
};

// O'qilmaganlar soni yonidagi yorliq — sahifa ichida, uch tilda.
const UNREAD_LABEL = {
  uz: "o'qilmagan",
  ru: 'непрочитанных',
  en: 'unread',
};

export default function NotificationsPage() {
  const { t, lang } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  // Shu sessiyada o'qilgan deb belgilangan idlar — fon yangilanishi ularni
  // yana "o'qilmagan" qilib ko'rsatmasligi uchun.
  const locallyReadRef = useRef(new Set());

  useEffect(() => {
    if (!authLoading && !user) navigate('/login', { state: { from: '/notifications' } });
  }, [authLoading, user, navigate]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!user) return;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    const { data, error: fetchError } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);
    if (fetchError) {
      // Fon yangilanishida mavjud ro'yxatni buzmaymiz — xatoni faqat
      // foydalanuvchi qo'lda yangilaganda ko'rsatamiz.
      if (!silent) setError(fetchError.message);
    } else {
      setItems(
        (data || []).map((n) =>
          locallyReadRef.current.has(n.id) ? { ...n, is_read: true } : n,
        ),
      );
    }
    if (!silent) setLoading(false);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  // Yangi bildirishnomalar (masalan, stavka qo'yilganda) sahifa ochiq
  // turganda ham ko'rinishi uchun jimgina yangilab turamiz.
  useEffect(() => {
    if (!user) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') load({ silent: true });
    };
    const interval = setInterval(refresh, 45000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [user, load]);

  const unreadCount = items.filter((n) => !n.is_read).length;

  const markAllRead = async () => {
    if (!user || unreadCount === 0) return;
    setMarkingAll(true);
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('is_read', false);
    setMarkingAll(false);
    if (updateError) {
      toast.error(updateError.message);
      return;
    }
    locallyReadRef.current = new Set([...locallyReadRef.current, ...items.map((n) => n.id)]);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    window.dispatchEvent(new Event('notifications-read'));
  };

  // O'qilgan deb belgilash navigatsiyani kutkazmaydi: ro'yxat darhol
  // yangilanadi, baza esa fonda yoziladi.
  const openItem = (notification) => {
    if (!notification.is_read) {
      locallyReadRef.current.add(notification.id);
      setItems((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, is_read: true } : n)),
      );
      window.dispatchEvent(new Event('notifications-read'));
      if (user) {
        supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('id', notification.id)
          .eq('user_id', user.id)
          .then(({ error: updateError }) => {
            if (!updateError) return;
            // Yozib bo'lmasa, belgini qaytaramiz — aks holda o'qilgan deb
            // ko'rsatilib, qayta yuklashda yana o'qilmagan chiqadi.
            locallyReadRef.current.delete(notification.id);
            setItems((prev) =>
              prev.map((n) => (n.id === notification.id ? { ...n, is_read: false } : n)),
            );
            window.dispatchEvent(new Event('notifications-read'));
            toast.error(updateError.message);
          });
      }
    }
    if (notification.listing_id) navigate(`/listings/${notification.listing_id}`);
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-3xl px-4 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight">{t('notifications.title')}</h1>
            {unreadCount > 0 && (
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                {unreadCount} {UNREAD_LABEL[lang] || UNREAD_LABEL.en}
              </span>
            )}
          </div>
          <p className="mt-1 text-muted-foreground">{t('notifications.subtitle')}</p>
        </div>
        {unreadCount > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead} disabled={markingAll}>
            {markingAll && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('nav.markAllRead')}
          </Button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => load()}>
            {t('common.retry')}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-border/60 py-20 text-center">
          <Bell className="mb-3 h-12 w-12 text-muted-foreground" />
          <p className="text-muted-foreground">{t('notifications.empty')}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((notification) => {
            const style = TYPE_STYLES[notification.type];
            const Icon = style?.Icon || Bell;
            return (
              <li key={notification.id}>
                <button
                  type="button"
                  onClick={() => openItem(notification)}
                  className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors hover:bg-secondary/60 ${
                    notification.is_read ? 'border-border/60 bg-card' : 'border-primary/30 bg-primary/5'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                      style?.className || 'bg-muted text-muted-foreground'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-3">
                      <span
                        className={`flex items-center gap-2 text-sm ${
                          notification.is_read ? 'font-medium' : 'font-semibold'
                        }`}
                      >
                        {!notification.is_read && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                        )}
                        {notification.title}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {notification.created_at ? formatDateTime(notification.created_at) : ''}
                      </span>
                    </span>
                    {notification.content && (
                      <span className="mt-1 block text-sm text-muted-foreground">
                        {notification.content}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

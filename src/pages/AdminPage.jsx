import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield, Users, Package, Flag, Loader2, Ban, CheckCircle2, XCircle, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useLanguage } from '@/lib/i18n/context';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';
import { formatDateTime, formatPrice, getStatusLabel } from '@/lib/format';
import { toast } from 'sonner';

const TABS = [
  { key: 'reports', labelKey: 'admin.reports', icon: Flag },
  { key: 'users', labelKey: 'admin.users', icon: Users },
  { key: 'listings', labelKey: 'admin.listings', icon: Package },
];

const REPORT_STATUS_LABEL = {
  pending: 'admin.pending',
  resolved: 'admin.resolved',
  dismissed: 'admin.dismissed',
};

// «Hal qilmoq» dialogi amallari. «resolve» — faqat shikoyatni yopish,
// qolganlari lot va sotuvchiga ta'sir qiladi.
const RESOLVE_ACTION_KEYS = ['resolve', 'cancel_listing', 'ban_seller', 'warn_seller'];

// Shikoyatchiga yuboriladigan natija matni (bazaga yoziladi, shuning uchun
// bildirishnomalar singari o'zbekcha saqlanadi).
const REPORTER_RESULT = {
  none: 'Shikoyatingiz ko‘rib chiqildi.',
  cancel_listing: 'Shikoyatingiz asosli deb topildi: lot bekor qilindi.',
  ban_seller: 'Shikoyatingiz asosli deb topildi: sotuvchi bloklandi.',
  warn_seller: 'Shikoyatingiz asosli deb topildi: sotuvchiga ogohlantirish yuborildi.',
};

// Dialog matnlari sahifa ichida — uch tilda.
const RESOLVE_TEXT = {
  uz: {
    title: 'Shikoyatni hal qilish',
    subtitle: 'Shikoyat yopiladi va tanlangan amal bajariladi.',
    noListing: 'Lot topilmadi',
    seller: 'Sotuvchi',
    noSeller: 'Sotuvchi topilmadi',
    resolve: 'Hal qilindi',
    resolveHint: 'Lot va sotuvchi o‘zgarmaydi.',
    cancel_listing: 'Lotni bekor qilish',
    cancel_listingHint: 'Auksion to‘xtatiladi, stavkalar saqlanadi.',
    ban_seller: 'Sotuvchini bloklash',
    ban_sellerHint: 'Sotuvchi yangi stavka qo‘ya olmaydi va lot yarata olmaydi.',
    warn_seller: 'Sotuvchini ogohlantirish',
    warn_sellerHint: 'Sotuvchiga ogohlantirish bildirishnomasi yuboriladi.',
    confirm: 'Bajarish',
    done: 'Shikoyat hal qilindi',
    notifyFailed: 'Shikoyatchiga bildirishnoma yuborilmadi: bazaga migration qo‘llash kerak.',
    notActive: 'Lot faol emas',
  },
  ru: {
    title: 'Решить жалобу',
    subtitle: 'Жалоба будет закрыта, выбранное действие выполнено.',
    noListing: 'Лот не найден',
    seller: 'Продавец',
    noSeller: 'Продавец не найден',
    resolve: 'Просто закрыть',
    resolveHint: 'Лот и продавец не изменятся.',
    cancel_listing: 'Отменить лот',
    cancel_listingHint: 'Аукцион остановится, ставки сохранятся.',
    ban_seller: 'Заблокировать продавца',
    ban_sellerHint: 'Продавец не сможет делать ставки и создавать лоты.',
    warn_seller: 'Предупредить продавца',
    warn_sellerHint: 'Продавцу будет отправлено предупреждение.',
    confirm: 'Выполнить',
    done: 'Жалоба решена',
    notifyFailed: 'Не удалось уведомить заявителя: примените миграцию базы данных.',
    notActive: 'Лот неактивен',
  },
  en: {
    title: 'Resolve report',
    subtitle: 'The report is closed and the selected action is applied.',
    noListing: 'Listing not found',
    seller: 'Seller',
    noSeller: 'Seller not found',
    resolve: 'Just resolve',
    resolveHint: 'The listing and seller stay unchanged.',
    cancel_listing: 'Cancel listing',
    cancel_listingHint: 'The auction stops; bids are kept.',
    ban_seller: 'Ban seller',
    ban_sellerHint: 'The seller can no longer bid or create listings.',
    warn_seller: 'Warn seller',
    warn_sellerHint: 'A warning notification is sent to the seller.',
    confirm: 'Apply',
    done: 'Report resolved',
    notifyFailed: 'Could not notify the reporter: apply the database migration.',
    notActive: 'Listing is not active',
  },
};

const userLocation = (p) => [p.city, p.region].filter(Boolean).join(', ');
const userRating = (p) => (Number(p.rating_avg) > 0 ? Number(p.rating_avg).toFixed(1) : '');

export default function AdminPage() {
  const { t, lang } = useLanguage();
  const { user, profile, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('reports');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [resolveTarget, setResolveTarget] = useState(null);
  const [resolveAction, setResolveAction] = useState('resolve');
  const [resolving, setResolving] = useState(false);

  const isAdmin = profile?.is_admin === true;
  const resolveText = RESOLVE_TEXT[lang] || RESOLVE_TEXT.uz;

  // Shikoyat sababi bazada kod sifatida saqlanadi (spam, fake, ...).
  // Eski yozuvlarda erkin matn ham bo'lishi mumkin, shuning uchun noma'lum
  // qiymatlar o'z holicha ko'rsatiladi.
  const reportReasonLabel = (reason) => {
    const known = ['spam', 'fake', 'inappropriate', 'illegal', 'other'];
    return known.includes(reason) ? t(`report.${reason}`) : reason;
  };

  useEffect(() => {
    if (!authLoading && !user) navigate('/login', { state: { from: '/admin' } });
  }, [authLoading, user, navigate]);

  const fetchRows = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    let result;
    if (tab === 'reports') {
      result = await supabase
        .from('reports')
        .select('*, listing:listings(id, title, seller_id, status, seller:profiles!listings_seller_id_fkey(full_name)), reporter:profiles(full_name)')
        .order('created_at', { ascending: false })
        .limit(100);
    } else if (tab === 'users') {
      result = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
    } else {
      result = await supabase
        .from('listings')
        .select('id, title, status, current_price, created_at, seller:profiles!listings_seller_id_fkey(full_name)')
        .order('created_at', { ascending: false })
        .limit(100);
    }
    if (result.error) {
      toast.error(result.error.message);
    } else {
      setRows(result.data || []);
    }
    setLoading(false);
  }, [tab, isAdmin]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const resolveReport = async (reportId, status) => {
    setBusyId(reportId);
    const { error } = await supabase.from('reports').update({ status }).eq('id', reportId);
    setBusyId(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t('common.saved'));
    fetchRows();
  };

  const openResolveDialog = (report) => {
    setResolveTarget(report);
    setResolveAction('resolve');
  };

  // Avval atomar RPC bilan urinamiz (migration qo'llangach — shikoyat, lot,
  // sotuvchi va shikoyatchi bildirishnomasi bir tranzaksiyada). Migration hali
  // qo'llanmagan bo'lsa, mavjud RPC'lar bilan davom etamiz.
  const performResolve = async () => {
    const target = resolveTarget;
    if (!target) return;
    const action = resolveAction === 'resolve' ? 'none' : resolveAction;
    const listing = target.listing;
    setResolving(true);

    const { error: rpcError } = await supabase.rpc('admin_resolve_report', {
      p_report_id: target.id,
      p_action: action,
    });

    if (!rpcError) {
      setResolving(false);
      setResolveTarget(null);
      toast.success(resolveText.done);
      fetchRows();
      return;
    }

    const missingFunction =
      rpcError.code === 'PGRST202' || /could not find the function/i.test(rpcError.message);
    if (!missingFunction) {
      setResolving(false);
      toast.error(rpcError.message);
      return;
    }

    // Migration qo'llanmagan: amalni mavjud RPC'lar orqali bajaramiz.
    if (action === 'cancel_listing') {
      const { error } = await supabase.rpc('admin_cancel_listing', { p_listing_id: listing.id });
      if (error) {
        setResolving(false);
        toast.error(error.message);
        return;
      }
    }
    if (action === 'ban_seller') {
      const { error } = await supabase.rpc('admin_set_user_banned', {
        p_user_id: listing.seller_id,
        p_banned: true,
      });
      if (error) {
        setResolving(false);
        toast.error(error.message);
        return;
      }
    }
    const { error: statusError } = await supabase
      .from('reports')
      .update({ status: 'resolved' })
      .eq('id', target.id);
    if (statusError) {
      setResolving(false);
      toast.error(statusError.message);
      return;
    }

    // Shikoyatchiga natija, ogohlantirishda — sotuvchiga ham xabar. Bular boshqa
    // foydalanuvchi nomidan INSERT, shuning uchun migratsiya qo'llanmaguncha
    // RLS rad etadi; jim o'tmasdan foydalanuvchiga xabar qilamiz.
    const notifyRows = [];
    if (target.reporter_id) {
      notifyRows.push({
        user_id: target.reporter_id,
        type: 'report_resolved',
        title: 'Shikoyatingiz ko‘rib chiqildi',
        content: REPORTER_RESULT[action] || REPORTER_RESULT.none,
        listing_id: target.listing_id || null,
      });
    }
    if (action === 'warn_seller' && listing?.seller_id) {
      notifyRows.push({
        user_id: listing.seller_id,
        type: 'warning',
        title: 'Ogohlantirish',
        content: `Shikoyat asosida ogohlantirish: «${listing.title}». Iltimos, qoidalarga rioya qiling.`,
        listing_id: target.listing_id || null,
      });
    }
    let notifyError = null;
    if (notifyRows.length > 0) {
      const { error } = await supabase.from('notifications').insert(notifyRows);
      notifyError = error;
    }

    setResolving(false);
    setResolveTarget(null);
    toast.success(resolveText.done);
    if (notifyError) toast.error(resolveText.notifyFailed);
    fetchRows();
  };

  const setBanned = async (userId, banned) => {
    setBusyId(userId);
    const { error } = await supabase.rpc('admin_set_user_banned', { p_user_id: userId, p_banned: banned });
    setBusyId(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(banned ? t('admin.userBanned') : t('admin.userUnbanned'));
    fetchRows();
  };

  const cancelListing = async (listingId) => {
    setBusyId(listingId);
    const { error } = await supabase.rpc('admin_cancel_listing', { p_listing_id: listingId });
    setBusyId(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t('admin.listingCancelled'));
    fetchRows();
  };

  if (authLoading || (user && !profile)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
        <Shield className="h-12 w-12 text-muted-foreground" />
        <p className="text-muted-foreground">{t('admin.onlyAdmins')}</p>
        <Button asChild><Link to="/">{t('nav.home')}</Link></Button>
      </div>
    );
  }

  const nameOf = (p) => p?.full_name || t('common.unknownUser');

  return (
    <div className="container mx-auto max-w-7xl px-3 py-6 sm:px-4 sm:py-10">
      <div className="mb-6 flex items-center gap-3 sm:mb-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10">
          <Shield className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('admin.title')}</h1>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2 pb-1 sm:mb-6">
        {TABS.map(({ key, labelKey, icon: Icon }) => (
          <Button
            key={key}
            variant={tab === key ? 'default' : 'outline'}
            onClick={() => setTab(key)}
            className="shrink-0"
          >
            <Icon className="mr-2 h-4 w-4" />
            {t(labelKey)}
          </Button>
        ))}
      </div>

      <Card className="shadow-sm">
        <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-2">
          <CardTitle className="text-base sm:text-lg">{t(TABS.find((x) => x.key === tab).labelKey)}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : rows.length === 0 ? (
            <p className="py-16 text-center text-muted-foreground">{t('common.noResults')}</p>
          ) : tab === 'reports' ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('report.reason')}</TableHead>
                    <TableHead>{t('create.listingTitle')}</TableHead>
                    <TableHead>{t('report.description')}</TableHead>
                    <TableHead>{t('admin.reportStatus')}</TableHead>
                    <TableHead className="text-right">{t('common.edit')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{reportReasonLabel(r.reason)}</TableCell>
                      <TableCell>
                        {r.listing ? (
                          <Link to={`/listings/${r.listing.id}`} className="hover:text-primary hover:underline">
                            {r.listing.title}
                          </Link>
                        ) : '-'}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-muted-foreground">{r.description || '-'}</TableCell>
                      <TableCell>
                        <Badge variant={r.status === 'pending' ? 'secondary' : 'outline'}>
                          {t(REPORT_STATUS_LABEL[r.status] || 'admin.pending')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {r.status === 'pending' && (
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => resolveReport(r.id, 'dismissed')}>
                              <XCircle className="mr-1 h-4 w-4" />{t('admin.dismiss')}
                            </Button>
                            <Button size="sm" disabled={busyId === r.id} onClick={() => openResolveDialog(r)}>
                              <CheckCircle2 className="mr-1 h-4 w-4" />{t('admin.resolve')}
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : tab === 'users' ? (
            <>
              <ul className="divide-y md:hidden">
                {rows.map((p) => (
                  <li key={p.id} className="space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <Avatar className="h-9 w-9 shrink-0">
                        <AvatarFallback className="text-xs">{nameOf(p)[0]?.toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link to={`/profile/${p.id}`} className="truncate font-medium hover:text-primary">{nameOf(p)}</Link>
                          {p.is_admin && <Badge variant="secondary">Admin</Badge>}
                        </div>
                        <p className="text-xs text-muted-foreground">{formatDateTime(p.created_at)}</p>
                        {(userLocation(p) || userRating(p)) && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            {userLocation(p) && <span className="truncate">{userLocation(p)}</span>}
                            {userRating(p) && (
                              <span className="flex items-center gap-1">
                                <Star className="h-3 w-3 fill-warning text-warning" />
                                {userRating(p)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    {!p.is_admin && (
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          variant={p.is_banned ? 'outline' : 'destructive'}
                          disabled={busyId === p.id}
                          onClick={() => setBanned(p.id, !p.is_banned)}
                        >
                          <Ban className="mr-1 h-4 w-4" />
                          {p.is_banned ? t('admin.unbanUser') : t('admin.banUser')}
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('auth.fullName')}</TableHead>
                    <TableHead>{t('profile.region')}</TableHead>
                    <TableHead>{t('profile.rating')}</TableHead>
                    <TableHead className="text-right">{t('common.edit')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="h-8 w-8">
                            <AvatarFallback className="text-xs">{nameOf(p)[0]?.toUpperCase()}</AvatarFallback>
                          </Avatar>
                          <div>
                            <Link to={`/profile/${p.id}`} className="font-medium hover:text-primary">{nameOf(p)}</Link>
                            <p className="text-xs text-muted-foreground">{formatDateTime(p.created_at)}</p>
                          </div>
                          {p.is_admin && <Badge variant="secondary">Admin</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{[p.city, p.region].filter(Boolean).join(', ') || '-'}</TableCell>
                      <TableCell>
                        <span className="flex items-center gap-1 text-sm">
                          <Star className="h-3 w-3 fill-warning text-warning" />
                          {Number(p.rating_avg) > 0 ? Number(p.rating_avg).toFixed(1) : '-'}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        {!p.is_admin && (
                          <Button
                            size="sm"
                            variant={p.is_banned ? 'outline' : 'destructive'}
                            disabled={busyId === p.id}
                            onClick={() => setBanned(p.id, !p.is_banned)}
                          >
                            <Ban className="mr-1 h-4 w-4" />
                            {p.is_banned ? t('admin.unbanUser') : t('admin.banUser')}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
            </>
          ) : (
            <>
              <ul className="divide-y md:hidden">
                {rows.map((l) => (
                  <li key={l.id} className="space-y-2 p-4">
                    <Link to={`/listings/${l.id}`} className="block font-medium leading-snug hover:text-primary">{l.title}</Link>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate text-muted-foreground">{nameOf(l.seller)}</span>
                      <Badge variant="outline" className="shrink-0">{getStatusLabel(l.status, lang)}</Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-primary tabular-nums">{formatPrice(l.current_price)} so'm</span>
                      {l.status === 'active' && (
                        <Button size="sm" variant="destructive" disabled={busyId === l.id} onClick={() => cancelListing(l.id)}>
                          {t('admin.cancelListing')}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('create.listingTitle')}</TableHead>
                    <TableHead>{t('auth.fullName')}</TableHead>
                    <TableHead>{t('listing.currentBid')}</TableHead>
                    <TableHead>{t('admin.status')}</TableHead>
                    <TableHead className="text-right">{t('common.edit')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell>
                        <Link to={`/listings/${l.id}`} className="font-medium hover:text-primary">{l.title}</Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{nameOf(l.seller)}</TableCell>
                      <TableCell>{formatPrice(l.current_price)} so'm</TableCell>
                      <TableCell>
                        <Badge variant="outline">{getStatusLabel(l.status, lang)}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {l.status === 'active' && (
                          <Button size="sm" variant="destructive" disabled={busyId === l.id} onClick={() => cancelListing(l.id)}>
                            {t('admin.cancelListing')}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={!!resolveTarget}
        onOpenChange={(open) => {
          if (!open && !resolving) setResolveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{resolveText.title}</DialogTitle>
            <DialogDescription>{resolveText.subtitle}</DialogDescription>
          </DialogHeader>
          {resolveTarget && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border/70 bg-secondary/40 p-3 text-sm">
                <p className="font-medium">{resolveTarget.listing?.title || resolveText.noListing}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {resolveText.seller}: {resolveTarget.listing?.seller?.full_name || resolveText.noSeller}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {reportReasonLabel(resolveTarget.reason)} — {resolveTarget.description || '-'}
                </p>
              </div>
              <div className="space-y-2">
                {RESOLVE_ACTION_KEYS.map((key) => {
                  const disabled =
                    (key === 'cancel_listing' &&
                      (!resolveTarget.listing || resolveTarget.listing.status !== 'active')) ||
                    ((key === 'ban_seller' || key === 'warn_seller') &&
                      !resolveTarget.listing?.seller_id);
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={disabled || resolving}
                      onClick={() => setResolveAction(key)}
                      className={`w-full rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        resolveAction === key
                          ? 'border-primary bg-primary/5'
                          : 'border-border/70 hover:bg-secondary/50'
                      }`}
                    >
                      <span className="block text-sm font-semibold">{resolveText[key]}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {key === 'cancel_listing' && disabled
                          ? resolveText.notActive
                          : resolveText[`${key}Hint`]}
                      </span>
                    </button>
                  );
                })}
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setResolveTarget(null)}
                  disabled={resolving}
                >
                  {t('common.cancel')}
                </Button>
                <Button type="button" onClick={performResolve} disabled={resolving}>
                  {resolving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {resolveText.confirm}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

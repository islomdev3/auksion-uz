import { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Smartphone, Car, Building, Shirt, Sofa, Baby, Dumbbell, Crown,
  Palette, BookOpen, Watch, Wheat, Package, ArrowDownWideNarrow,
  Gavel, Plus, RefreshCw, Clock, Search, ChevronLeft, ChevronRight,
  ShieldCheck, BadgeCheck, Headset, X, LayoutGrid,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { ListingCard } from '@/components/auction/ListingCard';
import { CountdownTimer } from '@/components/auction/CountdownTimer';
import { useLanguage } from '@/lib/i18n/context';
import { getCategoryName, formatPrice, formatBidCount } from '@/lib/format';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';

const iconMap = {
  Smartphone, Car, Building, Shirt, Sofa, Baby, Dumbbell, Crown,
  Palette, BookOpen, Watch, Wheat, Package,
};

const regions = [
  'Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Buxoro', "Farg'ona",
  'Jizzax', 'Xorazm', 'Namangan', 'Navoiy', 'Qashqadaryo', "Qoraqalpog'iston",
  'Samarqand', 'Sirdaryo', 'Surxondaryo',
];

const LISTING_SELECT = '*, category:categories(*), listing_images(*)';
// Bir martada ko'rsatiladigan lotlar soni; "Ko'proq ko'rsatish" shuncha
// qo'shib boradi, shunda 48 dan keyingi lotlar ham ko'rinadi.
const PAGE_SIZE = 24;

async function attachBidCounts(rows) {
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return rows;
  const { data: bids } = await supabase.from('bids').select('listing_id').in('listing_id', ids);
  const counts = {};
  (bids || []).forEach((b) => {
    counts[b.listing_id] = (counts[b.listing_id] || 0) + 1;
  });
  return rows.map((r) => ({ ...r, bid_count: counts[r.id] || 0 }));
}

export default function HomePage() {
  const { lang, t } = useLanguage();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get('q') || '';
  const categoryParam = searchParams.get('category') || 'all';

  const [listings, setListings] = useState([]);
  const [lotOfDay, setLotOfDay] = useState(null);
  const [ended, setEnded] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [searchInput, setSearchInput] = useState(q);
  const [selectedCategory, setSelectedCategory] = useState(categoryParam);
  const [condition, setCondition] = useState(searchParams.get('condition') || 'all');
  const [location, setLocation] = useState(searchParams.get('location') || 'all');
  const [minPrice, setMinPrice] = useState(searchParams.get('minPrice') || '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('maxPrice') || '');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const catScrollRef = useRef(null);
  const [catArrows, setCatArrows] = useState({ left: false, right: false });

  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  useEffect(() => {
    setSelectedCategory(categoryParam);
  }, [categoryParam]);

  useEffect(() => {
    if (searchParams.get('sort') === 'endingSoon') setSort('endingSoon');
  }, [searchParams]);

  // Narx, holat va joylashuv ham havolada saqlanadi: sahifa yangilanganda
  // yoki havola ulashilganda filtrlar yo'qolmaydi.
  useEffect(() => {
    setCondition(searchParams.get('condition') || 'all');
    setLocation(searchParams.get('location') || 'all');
    setMinPrice(searchParams.get('minPrice') || '');
    setMaxPrice(searchParams.get('maxPrice') || '');
    setPage(0);
  }, [searchParams]);

  useEffect(() => {
    const fetchCategories = async () => {
      const { data, error } = await supabase.from('categories').select('*').order('sort_order');
      if (!error && data) setCategories(data);
    };
    fetchCategories();
  }, []);

  // silent — fon yangilanishi (har 60 sekundlik sweep). Skeleton har daqiqada
  // chaqnab, katalog "sakrab" ketmasligi uchun skeleton faqat birinchi
  // yuklashda va filtrlar o'zgarganda ko'rsatiladi.
  const fetchListings = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setLoadError(false);
    }

    let query = supabase
      .from('listings')
      .select(LISTING_SELECT)
      .eq('status', 'active')
      .gt('end_time', new Date().toISOString());

    const term = q.trim();
    if (term) {
      const safe = term.replace(/[%_,()*]/g, ' ').trim();
      if (safe) query = query.or(`title.ilike.%${safe}%,description.ilike.%${safe}%`);
    }

    if (selectedCategory !== 'all') {
      const cat = categories.find((c) => c.slug === selectedCategory);
      if (cat) query = query.eq('category_id', cat.id);
    }
    if (condition !== 'all') query = query.eq('condition', condition);
    if (location !== 'all') query = query.eq('location', location);
    if (minPrice) query = query.gte('current_price', parseInt(minPrice, 10));
    if (maxPrice) query = query.lte('current_price', parseInt(maxPrice, 10));

    switch (sort) {
      case 'endingSoon':
        query = query.order('end_time', { ascending: true });
        break;
      case 'priceLow':
        query = query.order('current_price', { ascending: true });
        break;
      case 'priceHigh':
        query = query.order('current_price', { ascending: false });
        break;
      default:
        query = query.order('created_at', { ascending: false });
    }

    const { data, error } = await query.limit(PAGE_SIZE * (page + 1));
    if (error || !data) {
      // Fon yangilanishidagi xato mavjud katalogni o'chirmaydi.
      if (!silent) {
        setListings([]);
        setLoadError(true);
      }
      setLoading(false);
      return;
    }

    setListings(await attachBidCounts(data));
    setHasMore(data.length >= PAGE_SIZE * (page + 1));
    setLoading(false);
  }, [selectedCategory, condition, location, minPrice, maxPrice, sort, categories, q, page]);

  useEffect(() => {
    fetchListings();
  }, [fetchListings]);

  // Bo'sh bosh sahifada yangi foydalanuvchi ishonch uchun yakuniy natijalarni ko'radi.
  const fetchEnded = useCallback(async () => {
    const { data } = await supabase
      .from('listings')
      .select(LISTING_SELECT)
      .in('status', ['sold', 'unsold'])
      .order('end_time', { ascending: false })
      .limit(4);
    if (data) setEnded(await attachBidCounts(data));
  }, []);

  useEffect(() => {
    fetchEnded();
  }, [fetchEnded]);

  // Muddati o'tib ketgan, lekin holati "faol" bo'lib qolgan lotlar katalogda
  // ko'rinmaydi va hech qachon yakunlanmaydi. Server-side sweep funksiyasi
  // ularni yakunlaydi; har 60 soniyada qayta chaqiramiz.
  useEffect(() => {
    let cancelled = false;
    const sweepExpired = async () => {
      try {
        await supabase.rpc('finalize_expired_auctions', { p_limit: 20 });
      } catch {
        // ignore
      }
      if (cancelled) return;
      fetchListings({ silent: true });
      fetchEnded();
    };
    sweepExpired();
    const interval = setInterval(sweepExpired, 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [fetchListings, fetchEnded]);

  const updateCatArrows = useCallback(() => {
    const el = catScrollRef.current;
    if (!el) return;
    setCatArrows({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    updateCatArrows();
    window.addEventListener('resize', updateCatArrows);
    return () => window.removeEventListener('resize', updateCatArrows);
  }, [updateCatArrows, categories]);

  // "Kunning loti" filtrlarga bog'liq bo'lmasligi kerak — qidiruv paytida
  // hero o'zgarib ketmasin. Shu bilan birga bir marta yuklanadi.
  useEffect(() => {
    const fetchLotOfDay = async () => {
      const { data } = await supabase
        .from('listings')
        .select(LISTING_SELECT)
        .eq('status', 'active')
        .gt('end_time', new Date().toISOString())
        .order('end_time', { ascending: true })
        .limit(8);
      if (!data || data.length === 0) {
        setLotOfDay(null);
        return;
      }
      const withCounts = await attachBidCounts(data);
      setLotOfDay(
        [...withCounts].sort((a, b) => (b.bid_count || 0) - (a.bid_count || 0))[0],
      );
    };
    fetchLotOfDay();
  }, []);

  // Filtrni almashtirishda URL ham yangilanadi (tarixni to'ldirmaslik uchun
  // replace bilan), shu bilan orqaga qaytishda tanlov saqlanadi.
  const setFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  const handleSearch = (e) => {
    e.preventDefault();
    const next = new URLSearchParams(searchParams);
    const term = searchInput.trim();
    if (term) next.set('q', term);
    else next.delete('q');
    setSearchParams(next);
  };

  const clearSearch = () => {
    setSearchInput('');
    const next = new URLSearchParams(searchParams);
    next.delete('q');
    setSearchParams(next);
  };

  const chooseCategory = (slug) => {
    const next = new URLSearchParams(searchParams);
    if (slug === 'all' || slug === selectedCategory) next.delete('category');
    else next.set('category', slug);
    setSearchParams(next);
  };

  const clearFilters = () => {
    setSelectedCategory('all');
    setCondition('all');
    setLocation('all');
    setMinPrice('');
    setMaxPrice('');
    setSort('newest');
    setSearchInput('');
    setSearchParams(new URLSearchParams());
  };

  const hasFilters = selectedCategory !== 'all' || condition !== 'all' || location !== 'all'
    || minPrice !== '' || maxPrice !== '' || q !== '';

  return (
    <div className="min-h-screen bg-background">
      <section className="relative overflow-hidden bg-[#1b1310] text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_hsl(28_92%_48%/0.22),_transparent_60%)]" />
        <div className="container relative mx-auto max-w-7xl px-4 py-7 md:py-16">
          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-10">
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
              {(loading || listings.length > 0) && (
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-slate-200 sm:mb-5">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  {loading ? '...' : listings.length} {t(listings.length === 1 ? 'home.activeAuction' : 'home.activeAuctions')}
                </div>
              )}
              <h1 className="text-3xl leading-[1.12] sm:text-4xl md:text-display">
                {t('home.heroTitle')}
              </h1>
              <p className="mt-2 max-w-xl text-sm text-white/70 sm:mt-4 sm:text-base md:text-lead">
                {t('home.heroSubtitle')}
              </p>

              {/* Bitta yaxlit qidiruv maydoni: ichida qidiruv tugmasi —
                  mobil ekranda ham ixcham va chiroyli ko'rinadi. */}
              <form onSubmit={handleSearch} role="search" className="mt-4 max-w-xl sm:mt-7">
                <div className="flex items-center gap-1 rounded-2xl border border-white/15 bg-white/[0.07] p-1.5 transition focus-within:border-white/35 focus-within:bg-white/10 focus-within:ring-4 focus-within:ring-primary/20">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder={t('home.searchPlaceholder')}
                      aria-label={t('home.searchPlaceholder')}
                      className="h-11 w-full bg-transparent pl-9 pr-8 text-sm text-white outline-none placeholder:text-slate-400 sm:text-base"
                    />
                    {searchInput && (
                      <button
                        type="button"
                        onClick={clearSearch}
                        aria-label={t('filter.clear')}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-300 transition hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <Button type="submit" className="h-11 shrink-0 rounded-xl px-4 text-sm font-semibold shadow-md shadow-primary/25 sm:px-6">
                    <Search className="h-4 w-4 sm:mr-2" />
                    <span className="hidden sm:inline">{t('home.searchButton')}</span>
                  </Button>
                </div>
              </form>

              <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-5 sm:gap-3">
                <Link
                  to={user ? '/listings/create' : '/register'}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white transition hover:border-white/30 hover:bg-white/10 sm:text-sm"
                >
                  <Plus className="h-3.5 w-3.5 text-primary" />
                  {t('nav.create')}
                </Link>
                <button
                  type="button"
                  onClick={() => setSort('endingSoon')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white transition hover:border-white/30 hover:bg-white/10 sm:text-sm"
                >
                  <Clock className="h-3.5 w-3.5 text-primary" />
                  {t('home.endingSoon')}
                </button>
              </div>

              <div className="mt-5 hidden flex-wrap gap-x-5 gap-y-2 text-meta text-white/65 sm:mt-8 sm:flex sm:gap-x-6 sm:gap-y-3 sm:text-sm">
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  {t('home.trustSecure')}
                </span>
                <span className="flex items-center gap-2">
                  <BadgeCheck className="h-4 w-4 text-emerald-400" />
                  {t('home.trustVerified')}
                </span>
                <span className="flex items-center gap-2">
                  <Headset className="h-4 w-4 text-emerald-400" />
                  {t('home.trustSupport')}
                </span>
              </div>
            </div>

            {/* Uzum uslubidagi mobil promo kartochka — katta ustun o'rniga
                gorizontal, ixcham banner; desktopda esa katta karta qoladi. */}
            {lotOfDay && (
              <Link
                to={`/listings/${lotOfDay.id}`}
                className="mt-5 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-2.5 shadow-xl backdrop-blur transition hover:border-white/25 lg:hidden"
              >
                <img
                  src={lotOfDay.listing_images?.[0]?.image_url || '/placeholder.svg'}
                  alt={lotOfDay.title}
                  loading="lazy"
                  decoding="async"
                  className="h-[76px] w-[76px] shrink-0 rounded-xl object-cover"
                  onError={(e) => { e.target.src = '/placeholder.svg'; }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                      {t('home.lotOfDay')}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-300">
                      <CountdownTimer endTime={lotOfDay.end_time} compact className="text-[11px]" showIcon={false} />
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug">{lotOfDay.title}</p>
                  <p className="mt-0.5 text-base font-extrabold leading-tight text-white">
                    {formatPrice(lotOfDay.current_price || lotOfDay.starting_price)}
                    <span className="ml-1 text-[10px] font-medium text-slate-400">so'm</span>
                  </p>
                </div>
              </Link>
            )}

            <div className="hidden animate-in fade-in duration-700 lg:block">
              {lotOfDay ? (
                <Link
                  to={`/listings/${lotOfDay.id}`}
                  className="group block overflow-hidden rounded-3xl border border-white/10 bg-white/[0.06] shadow-2xl backdrop-blur transition hover:border-white/25"
                >
                  <div className="relative aspect-[16/10] overflow-hidden">
                    <img
                      src={lotOfDay.listing_images?.[0]?.image_url || '/placeholder.svg'}
                      alt={lotOfDay.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      onError={(e) => { e.target.src = '/placeholder.svg'; }}
                    />
                    <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
                      <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground shadow-md">
                        {t('home.lotOfDay')}
                      </span>
                      <span className="rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white backdrop-blur">
                        <CountdownTimer endTime={lotOfDay.end_time} compact className="text-xs" showIcon={false} />
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2 p-4">
                    <p className="line-clamp-1 font-semibold">{lotOfDay.title}</p>
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-400">{t('listing.currentBid')}</p>
                        <p className="text-xl font-bold text-white">
                          {formatPrice(lotOfDay.current_price || lotOfDay.starting_price)}
                          <span className="ml-1 text-xs font-normal text-slate-400">so'm</span>
                        </p>
                      </div>
                      <Badge className="bg-white/10 text-xs text-slate-200 ring-1 ring-white/15">
                        <Gavel className="mr-1 h-3 w-3" />
                        {formatBidCount(lotOfDay.bid_count || 0, lang)}
                      </Badge>
                    </div>
                  </div>
                </Link>
              ) : (
                <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center shadow-2xl">
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/20">
                    <Gavel className="h-7 w-7 text-primary" />
                  </div>
                  <p className="text-lg font-semibold">{t('home.lotOfDayEmptyTitle')}</p>
                  <p className="mx-auto mt-2 max-w-xs text-sm text-slate-300">{t('home.lotOfDayEmptyText')}</p>
                  <Button asChild className="mt-5">
                    <Link to={user ? '/listings/create' : '/register'}>
                      <Plus className="mr-1 h-4 w-4" />
                      {t('home.emptyCta')}
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-border/60 bg-card/70 backdrop-blur">
        <div className="container mx-auto max-w-7xl px-4 py-3 sm:py-5">
          <div className="relative">
            <div
              ref={catScrollRef}
              onScroll={updateCatArrows}
              className="flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-1.5"
            >
              {/* Uzum uslubidagi mobil qator: "Barchasi" plitkasi va doiraviy
                  ikonkalar; planshet/desktopda esa pill-chiplar qoladi. */}
              <button
                type="button"
                onClick={() => chooseCategory('all')}
                aria-pressed={selectedCategory === 'all'}
                className="group flex w-[72px] shrink-0 flex-col items-center gap-1 rounded-xl py-1 text-[11px] font-medium text-muted-foreground transition-colors sm:hidden"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                    selectedCategory === 'all'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-foreground/70'
                  }`}
                >
                  <LayoutGrid className="h-5 w-5" />
                </span>
                <span className="w-full truncate text-center sm:w-auto">{t('filter.all')}</span>
              </button>
              {categories.map((cat) => {
                const Icon = iconMap[cat.icon] || Package;
                const isActive = selectedCategory === cat.slug;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => chooseCategory(cat.slug)}
                    aria-pressed={isActive}
                    className={`group flex w-[72px] shrink-0 flex-col items-center gap-1 rounded-xl py-1 text-[11px] font-medium transition-colors duration-200 sm:w-auto sm:flex-row sm:gap-2 sm:rounded-full sm:border sm:px-4 sm:py-2 sm:text-sm sm:shadow-sm ${
                      isActive
                        ? 'text-primary sm:border-primary sm:bg-primary sm:text-primary-foreground'
                        : 'text-muted-foreground sm:border-border sm:bg-background hover:sm:border-primary/40 hover:sm:text-foreground'
                    }`}
                  >
                    <span
                      className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors sm:h-auto sm:w-auto sm:bg-transparent ${
                        isActive ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground/70'
                      }`}
                    >
                      <Icon className="h-5 w-5 transition-transform duration-200 group-hover:scale-110 sm:h-4 sm:w-4" />
                    </span>
                    <span className="w-full truncate text-center sm:w-auto">{getCategoryName(cat, lang)}</span>
                  </button>
                );
              })}
            </div>

            {catArrows.left && (
              <div className="pointer-events-none absolute inset-y-0 left-0 w-14 bg-gradient-to-r from-card to-transparent" />
            )}
            {catArrows.right && (
              <div className="pointer-events-none absolute inset-y-0 right-0 w-14 bg-gradient-to-l from-card to-transparent" />
            )}

            <button
              type="button"
              onClick={() => catScrollRef.current?.scrollBy({ left: -320, behavior: 'smooth' })}
              aria-label={t('home.scrollLeft')}
              className={`absolute left-0 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md transition-opacity hover:bg-muted sm:flex ${
                catArrows.left ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => catScrollRef.current?.scrollBy({ left: 320, behavior: 'smooth' })}
              aria-label={t('home.scrollRight')}
              className={`absolute right-0 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md transition-opacity hover:bg-muted sm:flex ${
                catArrows.right ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      <div className="container mx-auto max-w-7xl px-4 py-section-sm md:py-section">
        <div className="mb-4 flex flex-col gap-3 sm:mb-6 sm:gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <span className="eyebrow">{t('home.catalog')}</span>
            <h2 className="mt-1 text-h2">
              {t('home.activeAuctions')}
              {q && <span className="ml-2 text-base font-normal text-muted-foreground">· “{q}”</span>}
            </h2>

          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible md:pb-0">
            <Select value={condition} onValueChange={(v) => setFilter('condition', v)}>
              <SelectTrigger className="h-10 w-40 shrink-0 bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.allConditions')}</SelectItem>
                <SelectItem value="new">{t('filter.new')}</SelectItem>
                <SelectItem value="used">{t('filter.used')}</SelectItem>
                <SelectItem value="repair">{t('filter.repair')}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={location} onValueChange={(v) => setFilter('location', v)}>
              <SelectTrigger className="h-10 w-48 shrink-0 bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.allLocations')}</SelectItem>
                {regions.map((r) => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              min="0"
              placeholder={t('filter.minPrice')}
              value={minPrice}
              onChange={(e) => setFilter('minPrice', e.target.value)}
              className="h-10 w-28 shrink-0 bg-card"
            />
            <Input
              type="number"
              min="0"
              placeholder={t('filter.maxPrice')}
              value={maxPrice}
              onChange={(e) => setFilter('maxPrice', e.target.value)}
              className="h-10 w-28 shrink-0 bg-card"
            />
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger className="h-10 w-48 shrink-0 bg-card">
                <ArrowDownWideNarrow className="mr-2 h-4 w-4 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">{t('sort.newest')}</SelectItem>
                <SelectItem value="endingSoon">{t('sort.endingSoon')}</SelectItem>
                <SelectItem value="priceLow">{t('sort.priceLow')}</SelectItem>
                <SelectItem value="priceHigh">{t('sort.priceHigh')}</SelectItem>
              </SelectContent>
            </Select>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-10 text-muted-foreground">
                {t('filter.clear')}
              </Button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
            {[...Array(8)].map((_, i) => (
              <Skeleton key={i} className="h-64 rounded-xl sm:h-80" />
            ))}
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center py-24 text-center">
            <p className="mb-4 text-muted-foreground">{t('common.error')}</p>
            <Button variant="outline" onClick={() => fetchListings()}>
              <RefreshCw className="mr-2 h-4 w-4" />
              {t('common.retry')}
            </Button>
          </div>
        ) : listings.length === 0 ? (
          hasFilters ? (
            <div className="flex flex-col items-center rounded-2xl border border-dashed py-20 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
                <Search className="h-6 w-6 text-muted-foreground" />
              </div>
              <h3 className="text-lg font-semibold">{t('home.noResultsTitle')}</h3>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">{t('home.noResultsText')}</p>
              <Button variant="outline" className="mt-5" onClick={clearFilters}>
                {t('filter.clear')}
              </Button>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
              <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
                <Gavel className="h-8 w-8 text-primary" />
              </div>
              <h3 className="text-xl font-semibold tracking-tight">{t('home.emptyTitle')}</h3>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t('home.emptyText')}</p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Button asChild>
                  <Link to={user ? '/listings/create' : '/register'}>
                    <Plus className="mr-1 h-4 w-4" />
                    {t('home.emptyCta')}
                  </Link>
                </Button>
                {ended.length > 0 && (
                  <Button variant="outline" asChild>
                    <a href="#ended">{t('home.recentlyEnded')}</a>
                  </Button>
                )}
              </div>
            </div>
          )
        ) : (
          <>
          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
            {listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
          {hasMore && (
            <div className="mt-8 flex justify-center">
              <Button variant="outline" onClick={() => setPage((p) => p + 1)}>
                {t('home.loadMore')}
              </Button>
            </div>
          )}
          </>
        )}

        {ended.length > 0 && (
          <section id="ended" className="mt-section scroll-mt-28">
            <div className="mb-5 flex flex-col gap-1">
              <h2 className="text-h3">{t('home.recentlyEnded')}</h2>
              <p className="text-sm text-muted-foreground">{t('home.recentlyEndedSubtitle')}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
              {ended.map((listing) => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

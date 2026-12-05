import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Gavel, Package, Heart, Trophy, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ListingCard } from '@/components/auction/ListingCard';
import { useLanguage } from '@/lib/i18n/context';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';

const TABS = [
  { key: 'listings', labelKey: 'nav.myListings', icon: Package },
  { key: 'bids', labelKey: 'nav.myBids', icon: Gavel },
  { key: 'won', labelKey: 'nav.won', icon: Trophy },
  { key: 'watchlist', labelKey: 'nav.watchlist', icon: Heart },
];

const LISTING_SELECT = '*, category:categories(*), listing_images(*)';

export default function MyActivityPage() {
  const { t } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('listings');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!authLoading && !user) navigate('/login', { state: { from: '/my-activity' } });
  }, [authLoading, user, navigate]);

  const fetchTab = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    let result;
    if (tab === 'listings') {
      result = await supabase.from('listings').select(LISTING_SELECT).eq('seller_id', user.id).order('created_at', { ascending: false }).limit(100);
    } else if (tab === 'won') {
      // Faqat haqiqatan yutilgan (yakunlangan) lotlar — hozir eng yuqori
      // stavka qo'yilgan faol lotlar bu ro'yxatga tushmasligi kerak.
      result = await supabase
        .from('listings')
        .select(LISTING_SELECT)
        .eq('winner_id', user.id)
        .eq('status', 'sold')
        .order('end_time', { ascending: false })
        .limit(100);
    } else if (tab === 'bids') {
      const { data: bidRows, error: bidErr } = await supabase
        .from('bids')
        .select('listing_id, amount, created_at')
        .eq('bidder_id', user.id)
        .order('created_at', { ascending: false })
        .limit(300);
      if (bidErr) {
        setError(bidErr.message);
        setLoading(false);
        return;
      }
      const ids = [...new Set((bidRows || []).map((b) => b.listing_id))];
      if (ids.length === 0) {
        setItems([]);
        setLoading(false);
        return;
      }
      result = await supabase.from('listings').select(LISTING_SELECT).in('id', ids.slice(0, 100));
    } else {
      const { data: watchRows, error: watchErr } = await supabase
        .from('watchlist')
        .select('listing_id')
        .eq('user_id', user.id)
        .limit(100);
      if (watchErr) {
        setError(watchErr.message);
        setLoading(false);
        return;
      }
      const ids = (watchRows || []).map((w) => w.listing_id);
      if (ids.length === 0) {
        setItems([]);
        setLoading(false);
        return;
      }
      result = await supabase.from('listings').select(LISTING_SELECT).in('id', ids.slice(0, 100));
    }

    if (result.error) {
      setError(result.error.message);
    } else {
      setItems(result.data || []);
    }
    setLoading(false);
  }, [user, tab]);

  useEffect(() => {
    fetchTab();
  }, [fetchTab]);

  if (authLoading || !user) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-7xl px-4 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight">{t('nav.myActivity')}</h1>
        <p className="mt-1 text-muted-foreground">{t('myActivity.subtitle')}</p>
      </div>

      <div className="mb-8 flex gap-2 overflow-x-auto pb-1">
        {TABS.map(({ key, labelKey, icon: Icon }) => (
          <Button
            key={key}
            variant={tab === key ? 'default' : 'outline'}
            onClick={() => setTab(key)}
            className="shrink-0 transition-all"
          >
            <Icon className="h-4 w-4 mr-2" />
            {t(labelKey)}
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={fetchTab}>{t('common.retry')}</Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center py-20 text-center">
          <Package className="mb-3 h-12 w-12 text-muted-foreground" />
          <p className="text-muted-foreground">{t('myActivity.empty')}</p>
          {tab === 'listings' && (
            <Button asChild className="mt-6">
              <Link to="/listings/create">{t('nav.create')}</Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((listing) => (
            <ListingCard key={listing.id} listing={listing} />
          ))}
        </div>
      )}
    </div>
  );
}

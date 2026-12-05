import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Gavel, Tag, MapPin, Star, Flag, MessageSquare, Send, Copy, Lock, Eye, Phone,
  ChevronLeft, ChevronRight, Loader2, ShoppingCart, Heart, User as UserIcon,
  Calendar, Award, AlertCircle, BadgeCheck, ShieldCheck, HelpCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
  DialogFooter, DialogTrigger,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CountdownTimer } from '@/components/auction/CountdownTimer';
import { useLanguage } from '@/lib/i18n/context';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';
import { serverNowMs } from '@/lib/serverTime';
import { formatPrice, formatBidCount, formatImageCount, formatReviewCount, formatDateTime, formatMemberSince, formatDuration,
  getCategoryName, getConditionLabel, getStatusLabel, getFuelLabel, getTransmissionLabel,
} from '@/lib/format';
import { toast } from 'sonner';

const LISTING_SELECT = `*, category:categories(*),
  seller:profiles!listings_seller_id_fkey(id, full_name, avatar_url, city, region, rating_avg, rating_count, created_at, is_admin),
  listing_images(*)`;

// Sotuvchi ma'lumotini bir marta olamiz: auksion sahifasi har 5 sekundda
// yangilanadi, har safar profil so'rovi yuborilmasligi kerak.
const publicSellerCache = new Map();
let publicProfilesUnavailable = false;
// Savollar jadvali bazada yo'q bo'lsa, bir marta aniqlab, boshqa so'ramaymiz.
let qaTableMissing = false;

async function fetchPublicSeller(sellerId) {
  if (publicProfilesUnavailable || !sellerId) return null;
  if (publicSellerCache.has(sellerId)) return publicSellerCache.get(sellerId);
  const { data, error } = await supabase
    .from('public_profiles')
    .select('*')
    .eq('id', sellerId)
    .maybeSingle();
  if (error) {
    publicProfilesUnavailable = true;
    return null;
  }
  publicSellerCache.set(sellerId, data || null);
  return data || null;
}

function InfoItem({ label, value }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs mb-0.5">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}

export default function ListingDetailPage() {
  const { id } = useParams();
  const { lang, t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [listing, setListing] = useState(null);
  const [bids, setBids] = useState([]);
  const [latestBidderId, setLatestBidderId] = useState(null);
  const [seller, setSeller] = useState(null);
  const [ratings, setRatings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(0);
  const [bidAmount, setBidAmount] = useState('');
  const [placingBid, setPlacingBid] = useState(false);
  const [isWatching, setIsWatching] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportDesc, setReportDesc] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [myRating, setMyRating] = useState(null);
  const [messageText, setMessageText] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);

  const [sellerStats, setSellerStats] = useState({ sold: 0, active: 0 });
  const [sellerResponseMinutes, setSellerResponseMinutes] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [questionText, setQuestionText] = useState('');
  const [postingQuestion, setPostingQuestion] = useState(false);
  const [qaAvailable, setQaAvailable] = useState(!qaTableMissing);
  const [answerDrafts, setAnswerDrafts] = useState({});
  const [answeringId, setAnsweringId] = useState(null);
  const [sellerPhone, setSellerPhone] = useState(null);
  const [phoneRevealed, setPhoneRevealed] = useState(false);

  // Og'ir ma'lumotlar bir marta olinadi, yangilanish esa faqat o'zgaradigan
  // qismni (lot qatori + stavkalar) so'raydi — har 5 sekundda 6 so'rov emas.
  const sellerRef = useRef(null);
  const bidderKeyRef = useRef('');
  const peopleByIdRef = useRef({});
  const fetchListing = useCallback(async ({ full = false } = {}) => {
    const { data, error } = await supabase
      .from('listings')
      .select(LISTING_SELECT)
      .eq('id', id)
      .maybeSingle();

    if (error || !data) {
      setLoading(false);
      return;
    }

    setListing(data);

    // Sotuvchi ma'lumoti o'zgarmasa qayta so'ralmaydi.
    if (!sellerRef.current || sellerRef.current.id !== data.seller_id) {
      let sellerRow = data.seller || null;
      if (!sellerRow) sellerRow = await fetchPublicSeller(data.seller_id);
      sellerRef.current = sellerRow;
      setSeller(sellerRow);
    }

    const { data: bidsData } = await supabase
      .from('bids')
      .select('*')
      .eq('listing_id', id)
      .order('amount', { ascending: false })
      .limit(20);
    if (bidsData) {
      const bidderIds = [...new Set(bidsData.map((b) => b.bidder_id).filter(Boolean))];
      const key = bidderIds.slice().sort().join(',');
      if (key && key !== bidderKeyRef.current) {
        const { data: profs } = await supabase
          .from('public_profiles')
          .select('id, full_name, avatar_url')
          .in('id', bidderIds);
        const byId = { ...peopleByIdRef.current };
        (profs || []).forEach((p) => { byId[p.id] = p; });
        peopleByIdRef.current = byId;
        bidderKeyRef.current = key;
      }
      setBids(bidsData.map((b) => ({ ...b, bidder: peopleByIdRef.current[b.bidder_id] || null })));
      // Eng yuqori stavka — eng oxirgi stavka; alohida so'rov shart emas.
      setLatestBidderId(bidsData[0]?.bidder_id ?? null);
    }

    if (full) {
      const { data: ratingsData } = await supabase
        .from('ratings')
        .select('*')
        .eq('listing_id', id);
      if (ratingsData) {
        const raterIds = [...new Set(ratingsData.map((r) => r.rater_id).filter(Boolean))];
        let raters = [];
        if (raterIds.length > 0) {
          const { data: raterProfs } = await supabase
            .from('public_profiles')
            .select('id, full_name, avatar_url')
            .in('id', raterIds);
          raters = raterProfs || [];
        }
        const withRaters = ratingsData.map((r) => ({
          ...r,
          rater: raters.find((p) => p.id === r.rater_id) || null,
        }));
        setRatings(withRaters);
        if (user) {
          const existing = withRaters.find((r) => r.rater_id === user.id);
          setMyRating(existing || null);
        }
      }

      if (user) {
        const { data: watchData } = await supabase
          .from('watchlist')
          .select('id')
          .eq('user_id', user.id)
          .eq('listing_id', id)
          .maybeSingle();
        setIsWatching(!!watchData);
      }
    }

    if (user && data.status === 'active' && new Date(data.end_time).getTime() <= serverNowMs()) {
      await supabase.rpc('finalize_auction', { p_listing_id: id });
      const { data: updated } = await supabase
        .from('listings')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (updated) {
        setListing({ ...data, ...updated });
      }
    }

    setLoading(false);
  }, [id, user]);

  // Qo'lda (masalan stavkadan keyin) chaqirilgan yangilanish ham xuddi
  // realtime/poll kabi bitta navbat orqali o'tadi — ustma-ust so'rov yo'q.
  const refreshRef = useRef(null);
  const refreshNow = useCallback((full = false) => {
    if (refreshRef.current) refreshRef.current(full);
    else fetchListing({ full });
  }, [fetchListing]);

  // Sotuvchi statistikasi, savol-javob va aloqa ma'lumotlari — har 5 sekundda
  // emas, faqat kerak bo'lganda yangilanadi.
  const fetchExtras = useCallback(async (listingRow) => {
    if (!listingRow) return;
    const sellerId = listingRow.seller_id;

    const [{ count: soldCount }, { count: activeCount }] = await Promise.all([
      supabase.from('listings').select('id', { count: 'exact', head: true }).eq('seller_id', sellerId).eq('status', 'sold'),
      supabase.from('listings').select('id', { count: 'exact', head: true }).eq('seller_id', sellerId).eq('status', 'active'),
    ]);
    setSellerStats({ sold: soldCount || 0, active: activeCount || 0 });

    // Jadval yo'qligi bir marta aniqlansa, har sahifa ochilishida qayta
    // so'rov yubormaymiz (konsolda 404 to'planmasin).
    let questionsData = null;
    let questionsError = null;
    if (!qaTableMissing) {
      ({ data: questionsData, error: questionsError } = await supabase
        .from('listing_questions')
        .select('*')
        .eq('listing_id', listingRow.id)
        .order('created_at', { ascending: true }));
    }

    if (questionsError) {
      // Jadval hali yaratilmagan bo'lsa bo'limni yopamiz — foydalanuvchi xom
      // SQL xatosini emas, tushunarli izoh ko'radi.
      if (
        questionsError.code === 'PGRST205'
        || /could not find the table/i.test(questionsError.message || '')
      ) {
        qaTableMissing = true;
        setQaAvailable(false);
      }
    }

    if (!questionsError && questionsData) {
      const askerIds = [...new Set(questionsData.map((q) => q.asker_id).filter(Boolean))];
      let people = [];
      if (askerIds.length > 0) {
        const { data: profilesData } = await supabase
          .from('public_profiles')
          .select('id, full_name, avatar_url')
          .in('id', askerIds);
        people = profilesData || [];
      }
      setQuestions(questionsData.map((q) => ({
        ...q,
        asker: people.find((p) => p.id === q.asker_id) || null,
      })));
    }

    const { data: answered } = qaTableMissing
      ? { data: null }
      : await supabase
        .from('listing_questions')
        .select('created_at, answered_at')
        .eq('seller_id', sellerId)
        .not('answered_at', 'is', null)
        .limit(50);
    if (answered && answered.length > 0) {
      const minutes = answered
        .map((q) => (new Date(q.answered_at).getTime() - new Date(q.created_at).getTime()) / 60000)
        .filter((m) => Number.isFinite(m) && m >= 0);
      if (minutes.length > 0) {
        setSellerResponseMinutes(minutes.reduce((a, b) => a + b, 0) / minutes.length);
      }
    }

    // Telefon raqam faqat g'olib va sotuvchi uchun, auksion tugagandan keyin.
    const isParty = !!user
      && listingRow.status === 'sold'
      && !!listingRow.winner_id
      && (user.id === listingRow.winner_id || user.id === listingRow.seller_id);
    if (isParty) {
      const { data: phoneData } = await supabase.rpc('get_seller_phone', { p_listing_id: listingRow.id });
      setSellerPhone(typeof phoneData === 'string' ? phoneData : (phoneData ?? ''));
    } else {
      setSellerPhone(null);
    }
  }, [user]);

  useEffect(() => {
    setSelectedImage(0);
    setBids([]);
    setSeller(null);
    sellerRef.current = null;
    bidderKeyRef.current = '';
    peopleByIdRef.current = {};
    setRatings([]);
    setSellerPhone(null);
    setPhoneRevealed(false);

    let timer = null;
    let stopped = false;
    let inflight = false;
    let pending = false;
    let lastRun = 0;

    // Realtime hodisalari ham, 5 sekundlik zaxira poll ham bitta navbatga
    // birlashtiriladi: bir vaqtda bittadan ortiq yangilanish bo'lmaydi,
    // realtime hodisasi 1 sekund ichida ko'pi bilan bir marta ishlaydi.
    const schedule = (immediate) => {
      if (stopped || timer) return;
      const since = Date.now() - lastRun;
      const wait = immediate
        ? Math.max(0, 1000 - since)
        : Math.max(0, 5000 - since);
      timer = setTimeout(() => {
        timer = null;
        if (!stopped) run(false);
      }, wait);
    };

    const run = async (full = false) => {
      // Oldingi so'rov hali tugamagan bo'lsa, ikkinchisini ustiga yubormaymiz:
      // uni navbatga qo'yamiz, joriysi tugagach bittasi ishlaydi.
      if (inflight) {
        pending = true;
        return;
      }
      inflight = true;
      lastRun = Date.now();
      try {
        await fetchListing({ full });
      } finally {
        inflight = false;
        if (pending && !stopped) {
          pending = false;
          schedule(true);
        }
      }
    };

    refreshRef.current = run;
    // Bir marta to'liq yuklash — reyting, watchlist va savol-javob ham.
    run(true);

    const channel = supabase
      .channel(`listing-live-${id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bids', filter: `listing_id=eq.${id}` },
        () => schedule(true),
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'listings', filter: `id=eq.${id}` },
        () => schedule(true),
      )
      .subscribe();

    const interval = setInterval(() => schedule(false), 5000);
    return () => {
      stopped = true;
      refreshRef.current = null;
      clearInterval(interval);
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [fetchListing, id]);

  useEffect(() => {
    if (listing) fetchExtras(listing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing?.id, listing?.status, listing?.winner_id, user?.id]);

  const hasBids = (listing?.bid_count || bids.length || 0) > 0;
  const minBid = listing
    ? hasBids
      ? listing.current_price + listing.min_bid_step
      : Math.max(listing.starting_price, listing.current_price || 0)
    : 0;

  const handlePlaceBid = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    const amount = parseInt(bidAmount);
    if (!amount || amount < minBid) {
      toast.error(t('listing.minBid').replace('{price}', `${formatPrice(minBid)} so'm`));
      return;
    }
    setPlacingBid(true);
    const { data, error } = await supabase.rpc('place_bid', {
      p_listing_id: id,
      p_amount: amount,
    });
    setPlacingBid(false);

    if (error) {
      console.error(error);
      toast.error(t('common.error'));
      return;
    }

    if (data && !data.success) {
      toast.error(data.error || t('listing.bidError'));
      return;
    }

    toast.success(t('listing.bidPlaced'));
    setBidAmount('');
    // Anti-snipe uzaytirgan bo'lsa, hisoblagich darhol yangi vaqtga o'tadi.
    if (data?.end_time) {
      setListing((prev) => (prev ? { ...prev, end_time: data.end_time } : prev));
    }
    refreshNow();
  };

  const handleBuyNow = async () => {
    if (!user || !listing || !listing.buy_now_price) return;
    setPlacingBid(true);
    // Sotib olish bazadagi buy_now funksiyasida yakunlanadi: stavka yoziladi,
    // lot 'sold' bo'ladi va g'olib belgilanadi (mijoz tomonida end_time'ni
    // o'zgartirish RLS bilan taqiqlangan, shu sabab lot faol qolib ketardi).
    const { data, error } = await supabase.rpc('buy_now', { p_listing_id: id });
    if (!error && data?.success) {
      toast.success(t('listing.buyNowSuccess'));
      refreshNow(true);
    } else {
      toast.error(error?.message || data?.error || t('common.error'));
    }
    setPlacingBid(false);
  };

  const toggleWatch = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (isWatching) {
      await supabase
        .from('watchlist')
        .delete()
        .eq('user_id', user.id)
        .eq('listing_id', id);
      setIsWatching(false);
      toast.success(t('watch.removed'));
    } else {
      await supabase
        .from('watchlist')
        .insert({ user_id: user.id, listing_id: id });
      setIsWatching(true);
      toast.success(t('watch.added'));
    }
  };

  const shareUrl = `${window.location.origin}/listings/${id}`;
  const telegramShareUrl = listing
    ? `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(listing.title)}`
    : shareUrl;

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success(t('listing.linkCopied'));
    } catch {
      toast.error(shareUrl);
    }
  };

  const handleAskQuestion = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (!qaAvailable) {
      toast.error(t('listing.qaUnavailable'));
      return;
    }
    const text = questionText.trim();
    if (!text || !listing) return;
    setPostingQuestion(true);
    const { error } = await supabase.from('listing_questions').insert({
      listing_id: id,
      seller_id: listing.seller_id,
      asker_id: user.id,
      question: text,
    });
    setPostingQuestion(false);
    if (error) {
      console.error(error);
      toast.error(t('common.error'));
      return;
    }
    setQuestionText('');
    toast.success(t('listing.questionSent'));
    fetchExtras(listing);
  };

  const handleAnswer = async (question) => {
    const answer = (answerDrafts[question.id] || '').trim();
    if (!user || !answer) return;
    setAnsweringId(question.id);
    const { error } = await supabase
      .from('listing_questions')
      .update({ answer, answered_by: user.id, answered_at: new Date().toISOString() })
      .eq('id', question.id);
    setAnsweringId(null);
    if (error) {
      console.error(error);
      toast.error(t('common.error'));
      return;
    }
    setAnswerDrafts((prev) => ({ ...prev, [question.id]: '' }));
    toast.success(t('listing.answerSent'));
    fetchExtras(listing);
  };

  const handleReport = async () => {
    if (!user || !reportReason) return;
    setSubmittingReport(true);
    const { error } = await supabase.from('reports').insert({
      reporter_id: user.id,
      listing_id: id,
      reason: reportReason,
      description: reportDesc,
    });
    setSubmittingReport(false);
    if (error) {
      console.error(error);
      toast.error(t('common.error'));
      return;
    }
    toast.success(t('report.success'));
    setShowReport(false);
    setReportReason('');
    setReportDesc('');
  };

  const handleRating = async () => {
    if (!user || !listing) return;
    const rateeId = user.id === listing.seller_id ? listing.winner_id : listing.seller_id;
    if (!rateeId) return;
    setSubmittingRating(true);
    const { error } = await supabase.from('ratings').insert({
      listing_id: id,
      rater_id: user.id,
      ratee_id: rateeId,
      stars: ratingStars,
      comment: ratingComment,
    });
    setSubmittingRating(false);
    if (error) {
      console.error(error);
      toast.error(t('common.error'));
      return;
    }
    toast.success(t('listing.ratingSubmitted'));
    setShowRating(false);
    refreshNow(true);
  };

  const handleSendMessage = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!user || !listing || !messageText.trim() || sendingMessage) return;
    const receiverId = user.id === listing.seller_id ? listing.winner_id : listing.seller_id;
    if (!receiverId) {
      toast.error(t('common.error'));
      return;
    }
    setSendingMessage(true);
    const { error } = await supabase.from('messages').insert({
      listing_id: id,
      sender_id: user.id,
      receiver_id: receiverId,
      content: messageText.trim(),
    });
    setSendingMessage(false);
    if (error) {
      console.error(error);
      toast.error(t('common.error'));
      return;
    }
    toast.success(t('listing.messageSent'));
    setMessageText('');
  };

  const canRate = listing && listing.status === 'sold' && user &&
    (user.id === listing.seller_id || user.id === listing.winner_id) && !myRating;

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4">
        <AlertCircle className="h-12 w-12 text-muted-foreground" />
        <p className="text-muted-foreground">{t('listing.notFound')}</p>
        <Button asChild><Link to="/">{t('nav.home')}</Link></Button>
      </div>
    );
  }

  const images = [...(listing.listing_images || [])].sort(
    (a, b) => (a.order_index ?? 0) - (b.order_index ?? 0),
  );
  const attrs = listing.attributes || {};
  const isOwnListing = user?.id === listing.seller_id;
  const isActive = listing.status === 'active';
  const isSold = listing.status === 'sold';
  const isWaitingForAnotherBid = !!user && latestBidderId === user.id;
  const canContactSeller = !!user
    && listing.status === 'sold'
    && !!listing.winner_id
    && (user.id === listing.winner_id || user.id === listing.seller_id);
  const isVerifiedSeller = sellerStats.sold > 0;

  return (
    <div className="container mx-auto max-w-7xl px-3 py-6 sm:px-4 sm:py-10">
      <div className="mb-3 text-xs text-muted-foreground sm:mb-4 sm:text-sm">
        <Link to="/" className="hover:text-primary">{t('nav.home')}</Link>
        {' / '}
        {listing.category && (
          <Link to={`/?category=${listing.category.slug}`} className="hover:text-primary">
            {getCategoryName(listing.category, lang)}
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-3 lg:gap-8">
        <div className="lg:col-span-2 lg:space-y-6 max-lg:contents">
          <div className="max-lg:order-1">
            <h1 className="mb-1 text-lg font-bold sm:text-xl">{listing.title}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {listing.category && <span>{getCategoryName(listing.category, lang)}</span>}
              {listing.location && (
                <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{listing.location}</span>
              )}
            </div>
          </div>
          <div className="space-y-3 max-lg:order-2">
            <div className="relative aspect-[4/3] overflow-hidden rounded-xl border bg-muted sm:aspect-[16/10]">
              {images.length > 0 ? (
                <img
                  src={images[selectedImage]?.image_url}
                  alt={listing.title}
                  className="w-full h-full object-cover"
                  onError={(e) => { e.target.src = '/placeholder.svg'; }}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                  <UserIcon className="h-16 w-16" />
                </div>
              )}
              {images.length > 1 && (
                <>
                  <button
                    onClick={() => setSelectedImage((selectedImage - 1 + images.length) % images.length)}
                    aria-label={t('home.scrollLeft')}
                    className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 text-white rounded-full p-2 hover:bg-black/70"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => setSelectedImage((selectedImage + 1) % images.length)}
                    aria-label={t('home.scrollRight')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 text-white rounded-full p-2 hover:bg-black/70"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
              <div className="absolute top-3 left-3 flex gap-2">
                <Badge
                  className={`shadow-sm ring-1 ring-black/20 ${
                    isActive
                      ? 'bg-success text-success-foreground'
                      : isSold
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-foreground/85 text-background'
                  }`}
                >
                  {getStatusLabel(listing.status, lang)}
                </Badge>
                <Badge className="bg-white/95 text-slate-900 ring-1 ring-black/10">
                  {getConditionLabel(listing.condition, lang)}
                </Badge>
              </div>
            </div>
            {images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto scrollbar-thin pb-1">
                {images.map((img, i) => (
                  <button
                    key={img.id}
                    onClick={() => setSelectedImage(i)}
                    className={`h-14 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-all sm:h-16 sm:w-20 ${
                      selectedImage === i ? 'border-primary' : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={img.image_url} alt={listing.title} loading="lazy" decoding="async" className="w-full h-full object-cover"
                      onError={(e) => { e.target.src = '/placeholder.svg'; }} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <Card className="max-lg:order-3">
            <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-2">
              <CardTitle className="text-base sm:text-lg">{t('listing.description')}</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
              <p className="text-sm whitespace-pre-wrap">{listing.description}</p>
              <Separator className="my-4" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                {listing.category && (
                  <InfoItem label={t('listing.category')} value={getCategoryName(listing.category, lang)} />
                )}
                {listing.brand && <InfoItem label={t('listing.brand')} value={listing.brand} />}
                {listing.year && <InfoItem label={t('listing.year')} value={listing.year} />}
                {attrs.mileage != null && (
                  <InfoItem label={t('create.mileage')} value={`${formatPrice(attrs.mileage)} km`} />
                )}
                {attrs.fuel && <InfoItem label={t('create.fuel')} value={getFuelLabel(attrs.fuel, lang)} />}
                {attrs.transmission && (
                  <InfoItem label={t('create.transmission')} value={getTransmissionLabel(attrs.transmission, lang)} />
                )}
                {attrs.area != null && <InfoItem label={t('create.area')} value={`${attrs.area} m²`} />}
                {attrs.rooms != null && <InfoItem label={t('create.rooms')} value={attrs.rooms} />}
                {listing.location && (
                  <InfoItem label={t('listing.location')} value={listing.location} />
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="max-lg:order-5">
            <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-2">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Gavel className="h-5 w-5" />
                {t('listing.bidHistory')}
                <Badge variant="secondary" className="ml-1">{listing?.bid_count ?? bids.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
              {bids.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">{t('listing.noBids')}</p>
              ) : (
                <div className="space-y-2">
                  {bids.map((bid, i) => (
                    <div key={bid.id} className="flex items-center justify-between py-2 border-b last:border-0">
                      <div className="flex items-center gap-2">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="text-xs">
                            {bid.bidder?.full_name?.[0]?.toUpperCase() || '?'}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="flex items-center gap-1 text-sm font-medium">
                            {i === 0 && <Badge className="bg-success text-success-foreground text-[10px]">TOP</Badge>}
                            <span>{bid.bidder?.full_name || t('common.unknownUser')}</span>
                          </div>
                          <p className="text-xs text-muted-foreground">{formatDateTime(bid.created_at)}</p>
                        </div>
                      </div>
                      <p className="font-bold text-primary">{formatPrice(bid.amount)} so'm</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="max-lg:order-6">
            <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-2">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <HelpCircle className="h-5 w-5" />
                {t('listing.questions')}
                <Badge variant="secondary" className="ml-1">{questions.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
              {!qaAvailable ? null : questions.length === 0 ? (
                <p className="py-2 text-sm text-muted-foreground">{t('listing.noQuestions')}</p>
              ) : (
                <div className="space-y-3">
                  {questions.map((question) => (
                    <div key={question.id} className="rounded-lg border p-3">
                      <div className="flex items-start gap-2">
                        <Avatar className="h-7 w-7 shrink-0">
                          <AvatarFallback className="text-[10px]">
                            {question.asker?.full_name?.[0]?.toUpperCase() || '?'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">
                            {question.asker?.full_name || t('common.unknownUser')}
                            <span className="ml-2 text-xs font-normal text-muted-foreground">
                              {formatDateTime(question.created_at)}
                            </span>
                          </p>
                          <p className="mt-1 text-sm">{question.question}</p>
                          {question.answer ? (
                            <div className="mt-2 rounded-md bg-muted/60 p-2">
                              <p className="text-xs font-medium text-muted-foreground">
                                {t('listing.seller')}
                              </p>
                              <p className="text-sm">{question.answer}</p>
                            </div>
                          ) : isOwnListing ? (
                            <div className="mt-2 space-y-2">
                              <Textarea
                                rows={2}
                                value={answerDrafts[question.id] || ''}
                                onChange={(e) => setAnswerDrafts((prev) => ({ ...prev, [question.id]: e.target.value }))}
                                placeholder={t('listing.answerPlaceholder')}
                              />
                              <Button
                                size="sm"
                                onClick={() => handleAnswer(question)}
                                disabled={answeringId === question.id || !(answerDrafts[question.id] || '').trim()}
                              >
                                {answeringId === question.id
                                  ? <Loader2 className="h-4 w-4 animate-spin" />
                                  : t('listing.answer')}
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!qaAvailable ? (
                <p className="border-t pt-4 text-sm text-muted-foreground">
                  {t('listing.qaUnavailable')}
                </p>
              ) : user ? (
                <div className="space-y-2 border-t pt-4">
                  <Label htmlFor="question" className="text-xs text-muted-foreground">
                    {t('listing.ask')}
                  </Label>
                  <Textarea
                    id="question"
                    rows={3}
                    value={questionText}
                    onChange={(e) => setQuestionText(e.target.value)}
                    placeholder={t('listing.askPlaceholder')}
                    maxLength={500}
                  />
                  <Button
                    onClick={handleAskQuestion}
                    disabled={postingQuestion || !questionText.trim()}
                    size="sm"
                  >
                    {postingQuestion
                      ? <Loader2 className="h-4 w-4 animate-spin" />
                      : <><Send className="mr-1 h-4 w-4" />{t('listing.ask')}</>}
                  </Button>
                </div>
              ) : (
                <Button variant="outline" size="sm" asChild className="border-t pt-2">
                  <Link to="/login">{t('listing.answerLogin')}</Link>
                </Button>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Desktopda butun o'ng panel (stavka + sotuvchi) birga qotib turadi:
            aks holda sahifa aylantirilganda sotuvchi kartasi stavka paneli
            tagiga kirib ketardi. Panel baland bo'lsa, o'zi ichida aylanadi. */}
        <div className="lg:space-y-6 max-lg:contents">
        <div className="space-y-6 max-lg:contents lg:sticky lg:top-28 lg:self-start lg:space-y-3">
          <Card className="max-lg:order-4">
            <CardContent className="space-y-4 p-4 sm:p-6 lg:space-y-1.5 lg:p-2">
              {/* Narx — sahifaning eng yirik raqami; tugash vaqti shu kartada,
                  yonida turadi. Tor yon panelda ikkita ustun sig'maydi. */}
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 sm:p-4 lg:p-2">
                <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
                  <div className="min-w-0">
                    <p className="text-micro font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                      {isActive
                        ? t('listing.currentBid')
                        : isSold
                          ? t('listing.finalPrice')
                          : t('listing.startingPrice')}
                    </p>
                    <p className="mt-1 whitespace-nowrap text-2xl font-extrabold text-primary tabular-nums sm:text-h2">
                      {formatPrice(listing.current_price || listing.starting_price)}
                      <span className="ml-1.5 text-meta font-medium tracking-normal text-muted-foreground">so'm</span>
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro text-muted-foreground tabular-nums [@media(min-width:1024px)_and_(max-height:660px)]:hidden">
                      <span className="flex items-center gap-1">
                        <Gavel className="h-3 w-3" />{formatBidCount(listing?.bid_count ?? bids.length, lang)}
                      </span>
                      {bids.length > 0 && (
                        <span className="flex items-center gap-1">
                          <Tag className="h-3 w-3" />{t('listing.startingPrice')}: {formatPrice(listing.starting_price)}
                        </span>
                      )}
                    </div>
                  </div>

                  {isActive ? (
                    <div className="text-right">
                      <p className="text-micro font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                        {t('listing.endsIn')}
                        <span className="mt-0.5 block font-normal normal-case tracking-normal tabular-nums [@media(min-width:1024px)_and_(max-height:840px)]:hidden">
                          {formatDateTime(listing.end_time)}
                        </span>
                      </p>
                      <CountdownTimer
                        endTime={listing.end_time}
                        showIcon={false}
                        className="mt-0.5 block text-xl font-bold tabular-nums sm:text-2xl"
                      />
                    </div>
                  ) : (
                    <div className="text-right">
                      <p className="text-micro font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                        {t('listing.endsAt')}
                      </p>
                      <p className="mt-1 text-meta font-medium">{formatDateTime(listing.end_time)}</p>
                      {isSold && listing.winner_id && (
                        <p className="mt-1 flex items-center justify-end gap-1 text-micro text-emerald-600 dark:text-emerald-400">
                          <Award className="h-3 w-3" />
                          {t('listing.winner')}: {listing.winner_id === user?.id ? t('common.you') : t('listing.winnerSet')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {isActive && !isOwnListing && (
                <div className="space-y-3 rounded-lg border p-3 sm:p-4 lg:space-y-1.5 lg:p-2">
                  {/* Yon panel tor (~280px): yorliq va summa yonma-yon sig'may,
                      "so'm" keyingi qatorga tushib ketardi — doim ustma-ust. */}
                  <div className="space-y-0.5">
                    <span className="block text-micro uppercase tracking-[0.08em] text-muted-foreground">{t('listing.nextMinBid')}</span>
                    <span className="block whitespace-nowrap text-xl font-extrabold text-primary tabular-nums sm:text-h3 lg:text-lg">{formatPrice(minBid)} so'm</span>
                  </div>

                  {user ? (
                    <>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          type="number"
                          value={bidAmount}
                          onChange={(e) => setBidAmount(e.target.value)}
                          placeholder={String(minBid)}
                          min={minBid}
                          className="flex-1 lg:h-9"
                        />
                        <Button className="lg:h-9" onClick={handlePlaceBid} disabled={placingBid || isWaitingForAnotherBid}>
                          {placingBid ? <Loader2 className="h-4 w-4 animate-spin" /> : t('listing.placeBid')}
                        </Button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline lg:hidden">{t('listing.quickBid')}</span>
                        <div className="grid flex-1 grid-cols-3 gap-2">
                          {[0, 1, 2].map((i) => (
                            <Button
                              key={i}
                              type="button"
                              variant="outline"
                              size="sm"
                              className="px-2 text-xs tabular-nums lg:h-8"
                              disabled={isWaitingForAnotherBid}
                              onClick={() => setBidAmount(String(minBid + i * listing.min_bid_step))}
                            >
                              {formatPrice(minBid + i * listing.min_bid_step)}
                            </Button>
                          ))}
                        </div>
                      </div>
                      {isWaitingForAnotherBid && (
                        <p className="text-xs text-muted-foreground">
                          {t('listing.turnOther')}
                        </p>
                      )}
                    </>
                  ) : (
                    <Button className="w-full" asChild>
                      <Link to="/login">{t('auth.login')} — {t('listing.placeBid')}</Link>
                    </Button>
                  )}
                </div>
              )}

            </CardContent>
          </Card>

        <Card className="max-lg:order-4">
          <CardContent className="space-y-4 p-4 sm:p-6 lg:space-y-1.5 lg:p-2">
              {isActive && !isOwnListing && user && listing.buy_now_price && (listing.current_price || listing.starting_price) < listing.buy_now_price && (
                <div className="border-t pt-2 lg:pt-1.5">
                  <Button
                    className="h-9 w-full justify-between gap-2 lg:h-8"
                    onClick={handleBuyNow}
                    disabled={placingBid}
                  >
                    <span className="flex items-center gap-1">
                      <ShoppingCart className="h-4 w-4" /> {t('listing.buyNow')}
                    </span>
                    <span className="text-meta font-semibold tabular-nums">{formatPrice(listing.buy_now_price)} so'm</span>
                  </Button>
                </div>
              )}

              {isActive && isOwnListing && (
                <div className="text-center py-3 bg-muted/50 rounded-lg">
                  <p className="text-sm text-muted-foreground">{t('listing.yourListing')}</p>
                </div>
              )}

              <div className="flex gap-2 lg:gap-1.5">
                <Button
                  variant={isWatching ? 'default' : 'outline'}
                  size="sm"
                  className="flex-1 lg:h-8"
                  onClick={toggleWatch}
                >
                  <Heart className={`h-4 w-4 mr-1 ${isWatching ? 'fill-current' : ''}`} />
                  {isWatching ? t('listing.watching') : t('listing.watch')}
                </Button>
                <Button variant="outline" size="sm" className="flex-1 lg:h-8" asChild>
                  <a href={telegramShareUrl} target="_blank" rel="noopener noreferrer">
                    <Send className="h-4 w-4 mr-1" />
                    {t('listing.shareTelegram')}
                  </a>
                </Button>
                <Button variant="outline" size="sm" onClick={copyShareLink} aria-label={t('listing.copyLink')}>
                  <Copy className="h-4 w-4" />
                </Button>
                {/* Shikoyat qotib turgan panelni uzaytirmasligi uchun qator ichida
                    ikonka tugma sifatida turadi. */}
                {!isOwnListing && user && (
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setShowReport(true)}
                    aria-label={t('listing.report')}
                    title={t('listing.report')}
                  >
                    <Flag className="h-4 w-4" />
                  </Button>
                )}
              </div>

              {!isOwnListing && user && (
                <Dialog open={showReport} onOpenChange={setShowReport}>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>{t('report.title')}</DialogTitle>
                      <DialogDescription>{listing.title}</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3">
                      <div>
                        <Label>{t('report.reason')}</Label>
                        <Select value={reportReason} onValueChange={setReportReason}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="spam">{t('report.spam')}</SelectItem>
                            <SelectItem value="fake">{t('report.fake')}</SelectItem>
                            <SelectItem value="inappropriate">{t('report.inappropriate')}</SelectItem>
                            <SelectItem value="illegal">{t('report.illegal')}</SelectItem>
                            <SelectItem value="other">{t('report.other')}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>{t('report.description')}</Label>
                        <Textarea value={reportDesc} onChange={(e) => setReportDesc(e.target.value)} rows={3} />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setShowReport(false)}>{t('report.cancel')}</Button>
                      <Button onClick={handleReport} disabled={submittingReport || !reportReason}>
                        {submittingReport ? <Loader2 className="h-4 w-4 animate-spin" /> : t('report.submit')}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              )}

              {isSold && canRate && (
                <Dialog open={showRating} onOpenChange={setShowRating}>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="w-full">
                      <Star className="h-4 w-4 mr-1" />
                      {user.id === listing.seller_id ? t('listing.rateBuyer') : t('listing.rateSeller')}
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>{t('listing.leaveRating')}</DialogTitle>
                      <DialogDescription>{listing.title}</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3">
                      <div>
                        <Label>{t('listing.stars')}</Label>
                        <div className="flex gap-1 mt-2">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <button key={s} onClick={() => setRatingStars(s)} type="button">
                              <Star className={`h-8 w-8 ${s <= ratingStars ? 'fill-warning text-warning' : 'text-muted-foreground'}`} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <Label>{t('listing.comment')}</Label>
                        <Textarea value={ratingComment} onChange={(e) => setRatingComment(e.target.value)} rows={3} />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setShowRating(false)}>{t('common.cancel')}</Button>
                      <Button onClick={handleRating} disabled={submittingRating}>
                        {submittingRating ? <Loader2 className="h-4 w-4 animate-spin" /> : t('listing.submitRating')}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              )}

              {canContactSeller && (
                <div className="space-y-2 border-t pt-3">
                  <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    <Phone className="h-3 w-3" /> {t('listing.contactTitle')}
                  </p>
                  {sellerPhone ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm">
                        {phoneRevealed ? sellerPhone : '•• ••• ••• •• ••'}
                      </span>
                      {!phoneRevealed && (
                        <Button size="sm" variant="outline" onClick={() => setPhoneRevealed(true)}>
                          <Eye className="mr-1 h-4 w-4" />
                          {t('listing.contactReveal')}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('listing.contactNoPhone')}</p>
                  )}
                  <Label className="text-xs text-muted-foreground">{t('listing.contactSeller')}</Label>
                  <form onSubmit={handleSendMessage} className="flex gap-2">
                    <Input
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                      placeholder={t('message.typeMessage')}
                      className="flex-1"
                      disabled={sendingMessage}
                    />
                    <Button type="submit" size="icon" disabled={sendingMessage || !messageText.trim()}>
                      {sendingMessage ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquare className="h-4 w-4" />}
                    </Button>
                  </form>
                  <Button variant="outline" size="sm" className="w-full" asChild>
                    <Link to={`/messages?listing=${id}`}>{t('message.title')}</Link>
                  </Button>
                </div>
              )}

              {listing.status === 'unsold' && isOwnListing && (
                <Button variant="outline" className="w-full" asChild>
                  <Link to="/listings/create">{t('common.relist')}</Link>
                </Button>
              )}
          </CardContent>
        </Card>

          {seller && (
            <Card className="max-lg:order-7 overflow-hidden">
              <CardHeader className="pb-2 lg:pb-0.5">
                <CardTitle className="text-lg lg:text-base">{t('listing.seller')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 lg:space-y-1.5 lg:px-3 lg:pb-3">
                <Link to={`/profile/${seller.id}`} className="group flex items-start gap-3">
                  <Avatar className="h-12 w-12 shrink-0 lg:h-8 lg:w-8">
                    <AvatarFallback>
                      {seller.full_name?.[0]?.toUpperCase() || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-medium group-hover:text-primary transition-colors">
                      <span className="truncate">{seller.full_name || t('common.unknownUser')}</span>
                      {isVerifiedSeller && (
                        <BadgeCheck className="h-4 w-4 shrink-0 text-primary" title={t('listing.verifiedSeller')} />
                      )}
                    </p>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span className="flex items-center gap-0.5">
                        <Star className="h-3 w-3 fill-warning text-warning" />
                        {seller.rating_avg > 0 ? Number(seller.rating_avg).toFixed(1) : t('listing.newSeller')}
                      </span>
                      <span>•</span>
                      <span>{formatReviewCount(seller.rating_count, lang)}</span>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground [@media(min-width:1024px)_and_(max-height:840px)]:hidden">
                      <Calendar className="h-3 w-3" />
                      {formatMemberSince(seller.created_at, lang)}
                    </p>
                  </div>
                </Link>

                <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-3 text-center lg:p-1 [@media(min-width:1024px)_and_(max-height:760px)]:hidden">
                  <div>
                    <p className="text-lg font-bold lg:text-sm">{sellerStats.sold}</p>
                    <p className="text-[11px] leading-tight text-muted-foreground">{t('listing.soldLots')}</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold lg:text-sm">{sellerStats.active}</p>
                    <p className="text-[11px] leading-tight text-muted-foreground">{t('listing.activeLots')}</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold lg:text-sm">
                      {sellerResponseMinutes != null ? formatDuration(sellerResponseMinutes, lang) : '—'}
                    </p>
                    <p className="text-[11px] leading-tight text-muted-foreground">{t('listing.avgResponse')}</p>
                  </div>
                </div>

              </CardContent>
            </Card>
          )}
        </div>

        {seller && isActive && (
          <p className="hidden items-start gap-1.5 text-xs text-muted-foreground lg:flex">
            <Lock className="mt-0.5 h-3 w-3 shrink-0" />
            {t('listing.contactLocked')}
          </p>
        )}

          <div className="hidden items-center gap-2 text-xs text-muted-foreground lg:flex">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            {t('home.trustSecure')} · {t('home.trustVerified')}
          </div>

          {ratings.length > 0 && (
            <Card className="max-lg:order-8">
              <CardHeader>
                <CardTitle className="text-base sm:text-lg">{t('listing.reviews')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {ratings.map((rating) => (
                  <div key={rating.id} className="pb-3 border-b last:border-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Avatar className="h-6 w-6">
                        <AvatarFallback className="text-[10px]">
                          {rating.rater?.full_name?.[0]?.toUpperCase() || '?'}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm font-medium">{rating.rater?.full_name || t('common.unknownUser')}</span>
                      <div className="flex">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`h-3 w-3 ${s <= rating.stars ? 'fill-warning text-warning' : 'text-muted-foreground'}`}
                          />
                        ))}
                      </div>
                    </div>
                    {rating.comment && <p className="text-sm text-muted-foreground">{rating.comment}</p>}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

import { Link } from 'react-router-dom';
import { Gavel, Tag } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CountdownTimer } from './CountdownTimer';
import { useLanguage } from '@/lib/i18n/context';
import { formatPrice, formatBidCount, formatImageCount, getConditionLabel, getStatusLabel } from '@/lib/format';

// Fonlar rasmdan qat'i nazar o'qiladigan bo'lishi kerak — ochiq rangli
// rasmlarda ham oq matn yo'qolib qolmasligi uchun to'q ranglar ishlatiladi.
const STATUS_STYLES = {
  active: 'bg-success text-success-foreground',
  sold: 'bg-primary text-primary-foreground',
  unsold: 'bg-foreground/85 text-background',
  cancelled: 'bg-destructive text-destructive-foreground',
};

export function ListingCard({ listing }) {
  const { lang, t } = useLanguage();
  const images = [...(listing.listing_images || [])].sort(
    (a, b) => (a.order_index ?? 0) - (b.order_index ?? 0),
  );
  const imageUrl = images[0]?.image_url || '/placeholder.svg';
  const isActive = listing.status === 'active';
  const priceLabel = isActive
    ? t('listing.currentBid')
    : listing.status === 'sold'
      ? t('listing.finalPrice')
      : t('listing.startingPrice');

  return (
    <Link to={`/listings/${listing.id}`}>
      <Card className="group flex h-full flex-col overflow-hidden hover:shadow-lift transition-all duration-200 hover:border-primary/30 animate-fade-in">
        <div className="relative aspect-square overflow-hidden bg-muted sm:aspect-[4/3]">
          <img
            src={imageUrl}
            alt={listing.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            onError={(e) => {
              e.target.src = '/placeholder.svg';
            }}
          />
          {/* Tugagan lotning holati rasm ustida turmaydi — u pastdagi
              qatorda ko'rsatiladi, rasm esa toza qoladi. */}
          <div className="absolute left-1.5 top-1.5 flex gap-1 sm:left-2 sm:top-2 sm:gap-1.5">
            {listing.status !== 'unsold' && (
              <Badge className={`${STATUS_STYLES[listing.status] || 'bg-foreground/85 text-background'} px-1.5 text-[10px] shadow-sm ring-1 ring-black/20 sm:px-2.5 sm:text-xs`}>
                {getStatusLabel(listing.status, lang)}
              </Badge>
            )}
            <Badge className="bg-white/95 px-1.5 text-[10px] text-slate-900 shadow-sm ring-1 ring-black/10 sm:px-2.5 sm:text-xs">
              {getConditionLabel(listing.condition, lang)}
            </Badge>
          </div>
          {images.length > 1 && (
            <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-2 py-0.5 rounded-full">
              {formatImageCount(images.length, lang)}
            </div>
          )}
        </div>
        <CardContent className="flex flex-1 flex-col gap-2 p-2.5 sm:gap-3 sm:p-4">
          <h3 className="min-h-[2.5rem] text-meta font-semibold leading-snug line-clamp-2 group-hover:text-primary transition-colors sm:text-sm">
            {listing.title}
          </h3>

          {/* Narx ierarxiyasi: yorliq kichik va jim, summa esa kartaning eng
              katta matni — foydalanuvchi birinchi navbatda narxni o'qiydi. */}
          <div>
            <p className="truncate text-[10px] font-medium uppercase tracking-[0.06em] text-muted-foreground sm:text-micro sm:tracking-[0.08em]">
              {priceLabel}
            </p>
            <p className="mt-0.5 text-base font-extrabold leading-tight text-primary tabular-nums sm:text-h3">
              {formatPrice(listing.current_price || listing.starting_price)}
              <span className="ml-1 text-[10px] font-medium tracking-normal text-muted-foreground sm:ml-1.5 sm:text-micro">so'm</span>
            </p>
          </div>

          {/* Ikkinchi darajali narx: tinch fon va kichik harflar — asosiy
              summa bilan raqobatlashmaydi. */}
          {isActive && listing.buy_now_price && (
            <div className="hidden items-center justify-between gap-2 rounded-lg bg-muted/70 px-2.5 py-1.5 sm:flex">
              <span className="flex items-center gap-1 text-micro text-muted-foreground">
                <Tag className="h-3 w-3" />
                {t('listing.buyNow')}
              </span>
              <span className="text-meta font-semibold tabular-nums text-foreground/80">
                {formatPrice(listing.buy_now_price)}
              </span>
            </div>
          )}

          <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-1.5 text-[10px] text-muted-foreground sm:pt-2 sm:text-micro">
            <span className="flex items-center gap-1">
              <Gavel className="h-3 w-3" />
              {formatBidCount(listing.bid_count || 0, lang)}
            </span>
            {isActive ? (
              <CountdownTimer endTime={listing.end_time} compact showIcon={false} />
            ) : (
              <span className="truncate text-foreground/70">
                {listing.status === 'unsold'
                  ? getStatusLabel('unsold', lang)
                  : listing.location || getStatusLabel(listing.status, lang)}
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

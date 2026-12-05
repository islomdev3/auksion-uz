import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { timeLeft } from '@/lib/format';
import { useLanguage } from '@/lib/i18n/context';

export function CountdownTimer({ endTime, className = '', showIcon = true, compact = false }) {
  const { t } = useLanguage();
  const [time, setTime] = useState(() => timeLeft(endTime));

  useEffect(() => {
    const interval = setInterval(() => {
      setTime(timeLeft(endTime));
    }, 1000);
    return () => clearInterval(interval);
  }, [endTime]);

  if (time.ended) {
    return (
      <span className={`text-destructive font-medium ${className}`}>
        {showIcon && <Clock className="inline h-4 w-4 mr-1" />}
        {t('listing.ended')}
      </span>
    );
  }

  const isUrgent = time.days === 0 && time.hours === 0;
  const isEndingSoon = time.days === 0;

  return (
    <span
      className={`font-mono font-medium tabular-nums ${
        isUrgent ? 'text-destructive' : isEndingSoon ? 'text-warning' : 'text-foreground'
      } ${className}`}
    >
      {showIcon && <Clock className="inline h-4 w-4 mr-1" />}
      {/* Kunlar qisqa ko'rinishda ham ko'rsatiladi — aks holda 6 kunlik auksion
          "12:30:00" bo'lib, tugashiga soatlar qolgandek ko'rinadi. */}
      {time.days > 0 && <span>{time.days}d </span>}
      <span>
        {String(time.hours).padStart(2, '0')}:{String(time.minutes).padStart(2, '0')}
        {!compact && `:${String(time.seconds).padStart(2, '0')}`}
      </span>
    </span>
  );
}

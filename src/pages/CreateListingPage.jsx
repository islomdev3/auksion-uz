import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X, ImagePlus, AlertTriangle, Loader2, Tag, Calendar,
  DollarSign, Gavel, CheckCircle2, Camera, Car, Ruler, Fuel, Cog, Building, Gauge,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useLanguage } from '@/lib/i18n/context';
import { getCategoryName, getFuelLabel, getTransmissionLabel, FUEL_OPTIONS, TRANSMISSION_OPTIONS } from '@/lib/format';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';
import { toast } from 'sonner';

const regions = [
  'Toshkent shahri', "Toshkent viloyati", 'Andijon', 'Buxoro', "Farg'ona",
  'Jizzax', 'Xorazm', 'Namangan', 'Navoiy', 'Qashqadaryo', "Qoraqalpog'iston",
  'Samarqand', 'Sirdaryo', 'Surxondaryo',
];

const MIN_IMAGES = 3;
const MAX_IMAGES = 8;

// Har bir kategoriya o'z maydonlarini ko'rsatadi — ko'chmas mulkda "Yil: 2023"
// savolini bermaymiz, mashinada esa probeg va uzatmalar qutisini so'raymiz.
const CATEGORY_SPECS = {
  vehicles: { brand: true, year: true, vehicle: true },
  electronics: { brand: true, year: true },
  'real-estate': { realEstate: true },
  clothing: { brand: true },
  jewelry: { brand: true },
  'home-garden': { brand: true },
  sports: { brand: true },
  kids: { brand: true },
  agriculture: { brand: true, year: true },
  'books-music': { year: true },
  antiques: { year: true },
  art: { year: true },
  other: {},
};

export default function CreateListingPage() {
  const { t, lang } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [categories, setCategories] = useState([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [condition, setCondition] = useState('used');
  const [brand, setBrand] = useState('');
  const [year, setYear] = useState('');
  const [mileage, setMileage] = useState('');
  const [fuel, setFuel] = useState('');
  const [transmission, setTransmission] = useState('');
  const [area, setArea] = useState('');
  const [rooms, setRooms] = useState('');
  const [location, setLocation] = useState('');
  const [startingPrice, setStartingPrice] = useState('');
  const [minBidStep, setMinBidStep] = useState('1000');
  const [buyNowPrice, setBuyNowPrice] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('23:59');
  const [images, setImages] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const selectedCategory = categories.find((c) => c.id === categoryId);
  const specs = CATEGORY_SPECS[selectedCategory?.slug] || {};

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/login');
    }
  }, [authLoading, user, navigate]);

  useEffect(() => {
    const fetchCategories = async () => {
      const { data } = await supabase.from('categories').select('*').order('sort_order');
      if (data) setCategories(data);
    };
    fetchCategories();

    const defaultEnd = new Date();
    defaultEnd.setDate(defaultEnd.getDate() + 7);
    setEndDate(defaultEnd.toISOString().split('T')[0]);
  }, []);

  const handleImageSelect = (e) => {
    const files = Array.from(e.target.files || []);
    // Input qiymati tozalanadi — o'sha faylni o'chirib, qayta tanlash ishlashi
    // uchun (aks holda brauzer bir xil faylni "yangi" deb hisoblamaydi).
    e.target.value = '';
    if (images.length + files.length > MAX_IMAGES) {
      toast.error(t('create.tooManyImages').replace('{n}', MAX_IMAGES));
      return;
    }
    const validFiles = files.filter((f) => {
      if (!f.type.startsWith('image/')) {
        toast.error(t('create.notImage').replace('{name}', f.name));
        return false;
      }
      if (f.size > 5 * 1024 * 1024) {
        toast.error(t('create.imageTooBig').replace('{name}', f.name));
        return false;
      }
      return true;
    });
    setImages((prev) => [...prev, ...validFiles]);
    const previews = validFiles.map((f) => URL.createObjectURL(f));
    setImagePreviews((prev) => [...prev, ...previews]);
  };

  const removeImage = (index) => {
    URL.revokeObjectURL(imagePreviews[index]);
    setImages((prev) => prev.filter((_, i) => i !== index));
    setImagePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      toast.error(t('create.loginRequired'));
      navigate('/login');
      return;
    }
    if (!title.trim() || !description.trim() || !startingPrice || !endDate || !endTime) {
      toast.error(t('create.requiredFields'));
      return;
    }
    if (!categoryId) {
      toast.error(t('create.categoryError'));
      return;
    }
    if (!location) {
      toast.error(t('create.locationError'));
      return;
    }
    // Rasm sarlavhadagi mahsulotga mos bo'lishi va kamida 3 ta bo'lishi shart.
    if (images.length < MIN_IMAGES) {
      toast.error(t('create.imagesMinError'));
      return;
    }
    if (!agreed) {
      toast.error(t('create.agreeRules'));
      return;
    }

    const stepValue = parseInt(minBidStep) || 1000;
    const startValue = parseInt(startingPrice);
    if (isNaN(startValue) || startValue < 0 || stepValue < 1) {
      toast.error(t('create.invalidPrice'));
      return;
    }
    if (buyNowPrice && parseInt(buyNowPrice) <= startValue) {
      toast.error(t('create.buyNowError'));
      return;
    }

    const endDateTime = new Date(`${endDate}T${endTime}`).toISOString();
    if (new Date(endDateTime) <= new Date()) {
      toast.error(t('create.endInPast'));
      return;
    }

    const attributes = {};
    if (specs.vehicle) {
      if (mileage) attributes.mileage = parseInt(mileage, 10);
      if (fuel) attributes.fuel = fuel;
      if (transmission) attributes.transmission = transmission;
    }
    if (specs.realEstate) {
      if (area) attributes.area = parseInt(area, 10);
      if (rooms) attributes.rooms = parseInt(rooms, 10);
    }

    const payload = {
      seller_id: user.id,
      title: title.trim(),
      description: description.trim(),
      category_id: categoryId,
      condition,
      brand: specs.brand ? brand.trim() || null : null,
      year: specs.year && year ? parseInt(year, 10) : null,
      location,
      starting_price: startValue,
      min_bid_step: stepValue,
      buy_now_price: buyNowPrice ? parseInt(buyNowPrice, 10) : null,
      current_price: startValue,
      end_time: endDateTime,
      status: 'active',
    };
    if (Object.keys(attributes).length > 0) payload.attributes = attributes;

    setSubmitting(true);
    try {
      let listing = null;
      let listingError = null;
      ({ data: listing, error: listingError } = await supabase
        .from('listings')
        .insert(payload)
        .select()
        .single());

      // `attributes` ustuni hali qo'shilmagan bo'lsa, lotni baribir saqlaymiz.
      if (listingError && /attributes/i.test(listingError.message || '')) {
        const { attributes: _skipped, ...rest } = payload;
        ({ data: listing, error: listingError } = await supabase
          .from('listings')
          .insert(rest)
          .select()
          .single());
      }

      if (listingError) throw listingError;
      if (!listing) throw new Error('Lot yaratilmadi');

      try {
        const imageRecords = [];
        for (let i = 0; i < images.length; i++) {
          const file = images[i];
          const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
          const filePath = `${listing.id}/${Date.now()}-${i}.${ext}`;

          const { error: uploadError } = await supabase.storage
            .from('listing-images')
            .upload(filePath, file, { contentType: file.type });
          if (uploadError) throw uploadError;

          const { data: urlData } = supabase.storage
            .from('listing-images')
            .getPublicUrl(filePath);
          imageRecords.push({
            listing_id: listing.id,
            image_url: urlData.publicUrl,
            order_index: i,
          });
        }

        const { error: imgError } = await supabase
          .from('listing_images')
          .insert(imageRecords);
        if (imgError) throw imgError;
      } catch (imageErr) {
        await supabase.from('listings').delete().eq('id', listing.id);
        throw imageErr;
      }

      toast.success(t('create.success'));
      navigate(`/listings/${listing.id}`);
    } catch (err) {
      const msg = err?.message || 'Xato yuz berdi';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto max-w-4xl px-4 py-10">
        <div className="mb-8 text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 mb-4">
            <Gavel className="h-7 w-7 text-primary" />
          </div>
          <h1 className="text-3xl font-bold mb-2">{t('create.title')}</h1>
          <p className="text-muted-foreground">{t('create.subtitle')}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Tag className="h-5 w-5 text-primary" />
                {t('create.sectionMain')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">{t('create.listingTitle')} *</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  maxLength={120}
                  placeholder={t('create.titlePlaceholder')}
                  className="h-11"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">{t('create.description')} *</Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                  rows={5}
                  maxLength={2000}
                  placeholder={t('create.descPlaceholder')}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>{t('create.category')} *</Label>
                  <Select value={categoryId || undefined} onValueChange={setCategoryId}>
                    <SelectTrigger className="h-11">
                      <SelectValue placeholder={t('create.select')} />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {getCategoryName(cat, lang)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>{t('create.condition')} *</Label>
                  <RadioGroup value={condition} onValueChange={setCondition} className="flex gap-4 pt-2">
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="new" id="cond-new" />
                      <Label htmlFor="cond-new" className="font-normal cursor-pointer">{t('filter.new')}</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="used" id="cond-used" />
                      <Label htmlFor="cond-used" className="font-normal cursor-pointer">{t('filter.used')}</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="repair" id="cond-repair" />
                      <Label htmlFor="cond-repair" className="font-normal cursor-pointer">{t('filter.repair')}</Label>
                    </div>
                  </RadioGroup>
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t('create.location')} *</Label>
                <Select value={location || undefined} onValueChange={setLocation}>
                  <SelectTrigger className="h-11">
                    <SelectValue placeholder={t('create.select')} />
                  </SelectTrigger>
                  <SelectContent>
                    {regions.map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {(specs.brand || specs.year || specs.vehicle || specs.realEstate) && (
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  {specs.vehicle ? <Car className="h-5 w-5 text-primary" /> : specs.realEstate ? <Building className="h-5 w-5 text-primary" /> : <Tag className="h-5 w-5 text-primary" />}
                  {t('create.specsTitle')}
                </CardTitle>
                <CardDescription>
                  {selectedCategory ? getCategoryName(selectedCategory, lang) : ''}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {(specs.brand || specs.year) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {specs.brand && (
                      <div className="space-y-2">
                        <Label htmlFor="brand">{t('create.brand')}</Label>
                        <Input id="brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Toyota" className="h-11" />
                      </div>
                    )}
                    {specs.year && (
                      <div className="space-y-2">
                        <Label htmlFor="year">{t('create.year')}</Label>
                        <Input id="year" type="number" value={year} onChange={(e) => setYear(e.target.value)} placeholder="2019" min="1900" max="2030" className="h-11" />
                      </div>
                    )}
                  </div>
                )}

                {specs.vehicle && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="mileage" className="flex items-center gap-1">
                        <Gauge className="h-3.5 w-3.5" /> {t('create.mileage')}
                      </Label>
                      <Input id="mileage" type="number" min="0" value={mileage} onChange={(e) => setMileage(e.target.value)} placeholder="48000" className="h-11" />
                    </div>
                    <div className="space-y-2">
                      <Label className="flex items-center gap-1"><Fuel className="h-3.5 w-3.5" /> {t('create.fuel')}</Label>
                      <Select value={fuel || undefined} onValueChange={setFuel}>
                        <SelectTrigger className="h-11"><SelectValue placeholder={t('create.select')} /></SelectTrigger>
                        <SelectContent>
                          {FUEL_OPTIONS.map((f) => (
                            <SelectItem key={f} value={f}>{getFuelLabel(f, lang)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="flex items-center gap-1"><Cog className="h-3.5 w-3.5" /> {t('create.transmission')}</Label>
                      <Select value={transmission || undefined} onValueChange={setTransmission}>
                        <SelectTrigger className="h-11"><SelectValue placeholder={t('create.select')} /></SelectTrigger>
                        <SelectContent>
                          {TRANSMISSION_OPTIONS.map((tr) => (
                            <SelectItem key={tr} value={tr}>{getTransmissionLabel(tr, lang)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                {specs.realEstate && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="area" className="flex items-center gap-1"><Ruler className="h-3.5 w-3.5" /> {t('create.area')}</Label>
                      <Input id="area" type="number" min="0" value={area} onChange={(e) => setArea(e.target.value)} placeholder="58" className="h-11" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="rooms">{t('create.rooms')}</Label>
                      <Input id="rooms" type="number" min="1" max="50" value={rooms} onChange={(e) => setRooms(e.target.value)} placeholder="2" className="h-11" />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-primary" />
                {t('create.sectionPrice')}
              </CardTitle>
              <CardDescription>{t('create.priceHint')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="startingPrice">{t('create.startingPrice')} *</Label>
                  <div className="relative">
                    <Input
                      id="startingPrice"
                      type="number"
                      value={startingPrice}
                      onChange={(e) => setStartingPrice(e.target.value)}
                      required
                      min="0"
                      step="1"
                      placeholder="50000"
                      className="h-11 pl-16"
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">so'm</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="minBidStep">{t('create.minBidStep')} *</Label>
                  <div className="relative">
                    <Input
                      id="minBidStep"
                      type="number"
                      value={minBidStep}
                      onChange={(e) => setMinBidStep(e.target.value)}
                      required
                      min="1"
                      step="1"
                      placeholder="1000"
                      className="h-11 pl-16"
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">so'm</span>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="buyNowPrice">{t('create.buyNowPrice')}</Label>
                <div className="relative">
                  <Input
                    id="buyNowPrice"
                    type="number"
                    value={buyNowPrice}
                    onChange={(e) => setBuyNowPrice(e.target.value)}
                    min="0"
                    step="1000"
                    placeholder="500000"
                    className="h-11 pl-16"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">so'm</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Calendar className="h-5 w-5 text-primary" />
                {t('create.sectionEnd')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="endDate">{t('create.endDate')} *</Label>
                  <Input
                    id="endDate"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                    min={new Date().toISOString().split('T')[0]}
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endTime">{t('create.endTime')} *</Label>
                  <Input
                    id="endTime"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                    className="h-11"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Camera className="h-5 w-5 text-primary" />
                {t('create.imagesRange')} *
              </CardTitle>
              <CardDescription>{t('create.imagesHint')}</CardDescription>
            </CardHeader>
            <CardContent>
              <div
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all hover:border-primary/50 hover:bg-muted/30 ${
                  images.length > 0 && images.length < MIN_IMAGES ? 'border-amber-400/70 bg-amber-50/40' : 'border-border'
                }`}
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 mb-3">
                  <ImagePlus className="h-7 w-7 text-primary" />
                </div>
                <p className="text-sm font-medium">{t('create.uploadImages')}</p>
                <p className="text-xs text-muted-foreground mt-1">JPG, PNG, WebP — har biri maksimal 5MB</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleImageSelect}
                />
              </div>
              {images.length > 0 && images.length < MIN_IMAGES && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4" />
                  {t('create.imagesMinError')}
                </p>
              )}
              {imagePreviews.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-8 gap-2 mt-4">
                  {imagePreviews.map((preview, i) => (
                    <div key={i} className="relative group aspect-square rounded-lg overflow-hidden border">
                      <img src={preview} alt={`Preview ${i}`} className="w-full h-full object-cover" />
                      {i === 0 && (
                        <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                          Asosiy
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeImage(i)}
                        aria-label={t('common.delete')}
                        className="absolute top-1 right-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-amber-300/50 bg-amber-50/50 dark:bg-amber-950/10 shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" />
                {t('create.rules')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">{t('create.rulesWarning')}</p>
              <ul className="text-sm space-y-1 text-muted-foreground">
                <li className="flex items-start gap-2"><span className="text-destructive">•</span> {t('create.rule1')}</li>
                <li className="flex items-start gap-2"><span className="text-destructive">•</span> {t('create.rule2')}</li>
                <li className="flex items-start gap-2"><span className="text-destructive">•</span> {t('create.rule3')}</li>
                <li className="flex items-start gap-2"><span className="text-destructive">•</span> {t('create.rule4')}</li>
                <li className="flex items-start gap-2"><span className="text-destructive">•</span> {t('create.rule5')}</li>
                <li className="flex items-start gap-2"><span className="text-destructive">•</span> {t('create.rule6')}</li>
              </ul>
              <div className="flex items-center gap-2 pt-2">
                <Checkbox
                  id="agree"
                  checked={agreed}
                  onCheckedChange={(v) => setAgreed(v === true)}
                />
                <Label htmlFor="agree" className="text-sm font-normal cursor-pointer">
                  {t('create.rulesAgree')}
                </Label>
              </div>
            </CardContent>
          </Card>

          <Button type="submit" size="lg" className="w-full h-12 text-base" disabled={submitting}>
            {submitting ? (
              <><Loader2 className="h-5 w-5 mr-2 animate-spin" /> {t('common.loading')}</>
            ) : (
              <><CheckCircle2 className="h-5 w-5 mr-2" /> {t('create.submit')}</>
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}

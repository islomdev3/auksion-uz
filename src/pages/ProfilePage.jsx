import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Star, Calendar, MapPin, Phone, Pencil, Loader2, Package, Camera, Trash2, Lock, Gavel } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { ListingCard } from '@/components/auction/ListingCard';
import { SecuritySettings } from '@/components/profile/SecuritySettings';
import { useLanguage } from '@/lib/i18n/context';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';
import { formatMemberSince, formatBidCount } from '@/lib/format';
import { toast } from 'sonner';

const EMPTY_FORM = { full_name: '', city: '', region: '' };
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export default function ProfilePage() {
  const { id } = useParams();
  const { t, lang } = useLanguage();
  const { user, refreshProfile } = useAuth();

  const [profile, setProfile] = useState(null);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [privateProfile, setPrivateProfile] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const avatarInputRef = useRef(null);

  const isOwn = user?.id === id;

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    const [{ data: prof, error: profErr }, { data: lots, error: lotsErr }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', id).maybeSingle(),
      supabase
        .from('listings')
        .select('*, category:categories(*), listing_images(*)')
        .eq('seller_id', id)
        .order('created_at', { ascending: false })
        .limit(24),
    ]);
    if (profErr || !prof) {
      // Anonim foydalanuvchi uchun profillar jadvali yopiq — telefon raqamisiz
      // ochiq ko'rinishdan (public_profiles) o'qiymiz.
      const { data: publicProf, error: publicErr } = await supabase
        .from('public_profiles')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (publicProf) {
        setProfile(publicProf);
        setNotFound(false);
      } else if (publicErr?.code === 'PGRST205') {
        // Ochiq profil jadvali hali yaratilmagan: foydalanuvchi yo'qligini
        // aytish o'rniga tizimga kirishni taklif qilamiz.
        setPrivateProfile(true);
        setNotFound(false);
      } else {
        setNotFound(true);
      }
    } else {
      setProfile(prof);
      setNotFound(false);
    }
    if (lotsErr) toast.error(lotsErr.message);

    const rows = lots || [];
    if (rows.length > 0) {
      const { data: bidRows } = await supabase
        .from('bids')
        .select('listing_id')
        .in('listing_id', rows.map((l) => l.id));
      const counts = {};
      (bidRows || []).forEach((b) => {
        counts[b.listing_id] = (counts[b.listing_id] || 0) + 1;
      });
      rows.forEach((l) => {
        l.bid_count = counts[l.id] || 0;
      });
    }

    setListings(rows);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const openEdit = () => {
    setForm({
      full_name: profile.full_name || '',
      city: profile.city || '',
      region: profile.region || '',
    });
    setEditOpen(true);
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    if (!form.full_name.trim()) {
      toast.error(t('auth.fullName'));
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: form.full_name.trim(),
        city: form.city.trim(),
        region: form.region.trim(),
      })
      .eq('id', user.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t('common.saved'));
    setEditOpen(false);
    await refreshProfile();
    fetchProfile();
  };

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > MAX_AVATAR_BYTES) {
      toast.error(t('profile.photoError'));
      return;
    }
    setUploadingAvatar(true);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const path = `${user.id}/${Date.now()}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from('avatars')
      .upload(path, file, { contentType: file.type });
    if (uploadErr) {
      setUploadingAvatar(false);
      toast.error(uploadErr.message);
      return;
    }
    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
    const { error } = await supabase
      .from('profiles')
      .update({ avatar_url: urlData.publicUrl })
      .eq('id', user.id);
    setUploadingAvatar(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t('profile.photoUpdated'));
    await refreshProfile();
    fetchProfile();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    // Stavka qo'yilgan lotni o'chirish taqiqlangan — ishtirokchilar zarar ko'rmasin.
    if ((deleteTarget.bid_count || 0) > 0) {
      toast.error(t('profile.deleteBlocked'));
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    const { error } = await supabase
      .from('listings')
      .delete()
      .eq('id', deleteTarget.id)
      .eq('seller_id', user.id);
    setDeleting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setListings((prev) => prev.filter((l) => l.id !== deleteTarget.id));
    setDeleteTarget(null);
    toast.success(t('common.deleted'));
  };

  if (loading) {
    return (
      <div className="container mx-auto max-w-5xl px-4 py-12">
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  if (privateProfile && !profile) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <Lock className="h-10 w-10 text-muted-foreground" />
        <p className="text-muted-foreground">{t('profile.loginToView')}</p>
        {!user && (
          <Button asChild><Link to="/login">{t('auth.login')}</Link></Button>
        )}
      </div>
    );
  }

  if (notFound || !profile) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">{t('profile.notFound')}</p>
        <Button asChild><Link to="/">{t('nav.home')}</Link></Button>
      </div>
    );
  }

  const initial = profile.full_name?.[0]?.toUpperCase() || 'U';
  const rating = Number(profile.rating_avg) || 0;

  return (
    <div className="container mx-auto max-w-7xl px-4 py-10">
      <Card className="overflow-hidden shadow-sm">
        <div className="h-24 bg-gradient-to-r from-primary/20 via-primary/10 to-transparent" />
        <CardContent className="-mt-12 flex flex-col gap-6 p-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <div className="relative shrink-0">
              <Avatar className="h-24 w-24 border-4 border-card text-2xl shadow-md">
                <AvatarImage src={profile.avatar_url || undefined} alt={profile.full_name || ''} />
                <AvatarFallback className="text-2xl">{initial}</AvatarFallback>
              </Avatar>
              {isOwn && (
                <>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleAvatarChange}
                  />
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    title={t('profile.changePhoto')}
                    aria-label={t('profile.changePhoto')}
                    className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-md transition-transform hover:scale-105 disabled:opacity-60"
                  >
                    {uploadingAvatar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  </button>
                </>
              )}
            </div>
            <div className="pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">{profile.full_name || t('common.unknownUser')}</h1>
                {profile.is_admin && <Badge variant="secondary">{t('common.admin')}</Badge>}
                {profile.is_banned && <Badge variant="destructive">{t('common.banned')}</Badge>}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Star className="h-4 w-4 fill-warning text-warning" />
                  {rating > 0 ? rating.toFixed(1) : t('profile.rating')}
                  <span>({profile.rating_count || 0})</span>
                </span>
                {(profile.city || profile.region) && (
                  <span className="flex items-center gap-1">
                    <MapPin className="h-4 w-4" />
                    {[profile.city, profile.region].filter(Boolean).join(', ')}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <Calendar className="h-4 w-4" />
                  {formatMemberSince(profile.created_at, lang)}
                </span>
              </div>
            </div>
          </div>
          {isOwn && (
            <Button variant="outline" onClick={openEdit} className="self-start sm:self-auto">
              <Pencil className="mr-2 h-4 w-4" />
              {t('common.edit')}
            </Button>
          )}
        </CardContent>
      </Card>

      {profile.phone && isOwn && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <Phone className="h-4 w-4" />
            <span className="font-mono">{profile.phone}</span>
            <Badge variant="outline" className="gap-1 text-[10px] font-normal">
              <Lock className="h-2.5 w-2.5" />
              {t('profile.phoneOnlyYou')}
            </Badge>
          </span>
          <p className="w-full text-xs text-muted-foreground">{t('profile.phonePrivate')}</p>
        </div>
      )}

      {isOwn && <SecuritySettings />}

      <section className="mt-10">
        <h2 className="mb-4 text-xl font-semibold tracking-tight">
          {t('profile.listings')} <span className="text-muted-foreground">({listings.length})</span>
        </h2>
        {listings.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed py-16 text-center">
            <Package className="mb-3 h-10 w-10 text-muted-foreground" />
            <p className="text-muted-foreground">{t('home.noListings')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
            {listings.map((l) => (
              <div key={l.id} className="flex flex-col">
                <div className="flex-1">
                  <ListingCard listing={l} />
                </div>
                {isOwn && (
                  <div className="mt-2 flex items-center justify-end gap-2">
                    {(l.bid_count || 0) > 0 && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Gavel className="h-3 w-3" /> {formatBidCount(l.bid_count, lang)}
                      </span>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className={`text-destructive hover:bg-destructive/10 hover:text-destructive ${(l.bid_count || 0) > 0 ? 'opacity-60' : ''}`}
                      title={(l.bid_count || 0) > 0 ? t('profile.deleteBlocked') : t('common.delete')}
                      onClick={() => {
                        if ((l.bid_count || 0) > 0) {
                          toast.error(t('profile.deleteBlocked'));
                          return;
                        }
                        setDeleteTarget(l);
                      }}
                    >
                      {(l.bid_count || 0) > 0 ? <Lock className="mr-1 h-4 w-4" /> : <Trash2 className="mr-1 h-4 w-4" />}
                      {t('common.delete')}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t('common.edit')}</DialogTitle>
          </DialogHeader>
          <form id="profile-form" onSubmit={saveProfile} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="pf-name">{t('auth.fullName')}</Label>
              <Input id="pf-name" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="h-11" />
            </div>
            <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
              {t('security.phoneManaged')}
            </p>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="pf-city">{t('profile.city')}</Label>
                <Input id="pf-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="h-11" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pf-region">{t('profile.region')}</Label>
                <Input id="pf-region" value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} className="h-11" />
              </div>
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" form="profile-form" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('common.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('profile.deleteListingTitle')}</DialogTitle>
            <DialogDescription>
              {deleteTarget?.title ? `${deleteTarget.title} — ` : ''}
              {t('profile.deleteListingText')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>{t('common.cancel')}</Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deleting}>
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('common.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

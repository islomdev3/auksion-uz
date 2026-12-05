'use client';

import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { Gavel, Menu, Bell, User, LogOut, Plus, Activity, MessageSquare, Shield, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetClose,
} from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useLanguage, LANGUAGES } from '@/lib/i18n/context';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';
import { formatDateTime } from '@/lib/format';
import { toast } from 'sonner';

export function Header() {
  const { lang, setLang, t } = useLanguage();
  const cycleLang = () => {
    const index = LANGUAGES.findIndex((l) => l.code === lang);
    setLang(LANGUAGES[(index + 1) % LANGUAGES.length].code);
  };
  const { user, profile, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isAuthPage = ['/login', '/register'].includes(location.pathname);
  const [notifications, setNotifications] = useState([]);
  const [unreadMessages, setUnreadMessages] = useState(0);

  useEffect(() => {
    if (!user) {
      // Chiqishdan keyin oldingi foydalanuvchining bildirishnomalari
      // keyingi hisobga ko'rinib qolmasligi uchun ro'yxat tozalanadi.
      setNotifications([]);
      return;
    }
    const fetchNotifications = async () => {
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_read', false)
        .order('created_at', { ascending: false })
        .limit(10);
      if (data) setNotifications(data);
    };
    fetchNotifications();
    // Yangi bildirishnoma darhol keladi; 15 sekundlik poll — zaxira.
    const channel = supabase
      .channel(`notifications-live-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        fetchNotifications,
      )
      .subscribe();
    const interval = setInterval(fetchNotifications, 15000);
    // Tarix sahifasida o'qilgan deb belgilanganda belgi darhol yangilanadi.
    window.addEventListener('notifications-read', fetchNotifications);
    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
      window.removeEventListener('notifications-read', fetchNotifications);
    };
  }, [user]);

  // Xabarlar bildirishnomadan alohida: o'qilmagan xabarlar soni "Xabarlar"
  // havolasida ko'rinadi, shunda belgi qaysi sahifaga tegishli ekani aniq.
  useEffect(() => {
    if (!user) {
      setUnreadMessages(0);
      return;
    }
    const fetchUnreadMessages = async () => {
      const { count } = await supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('receiver_id', user.id)
        .is('read_at', null);
      if (typeof count === 'number') setUnreadMessages(count);
    };
    fetchUnreadMessages();
    const interval = setInterval(fetchUnreadMessages, 15000);
    // Xabar o'qilganda belgi darhol yo'qoladi — 15 sekund kutmaydi.
    window.addEventListener('messages-read', fetchUnreadMessages);
    return () => {
      clearInterval(interval);
      window.removeEventListener('messages-read', fetchUnreadMessages);
    };
  }, [user]);

  const unreadBadge = (
    <span className="ml-1.5 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
      {unreadMessages > 9 ? '9+' : unreadMessages}
    </span>
  );

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/');
  };

  const markAllRead = async () => {
    if (!user) return;
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('is_read', false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setNotifications([]);
  };

  // Xabarnomani bosganda o'qilgan deb belgilanadi va lot sahifasi ochiladi.
  const openNotification = async (notification) => {
    setNotifications((prev) => prev.filter((n) => n.id !== notification.id));
    if (notification.listing_id) navigate(`/listings/${notification.listing_id}`);
    if (user) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notification.id)
        .eq('user_id', user.id);
    }
  };

  // "Lot yaratish" faqat bitta joyda — o'ng tomondagi asosiy tugmada qoladi.
  const navLinks = [
    { href: '/', label: t('nav.home') },
    { href: '/?sort=endingSoon', label: t('home.endingSoon') },
  ];

  const [searchInput, setSearchInput] = useState('');

  const submitSearch = (e) => {
    e.preventDefault();
    const q = searchInput.trim();
    navigate(q ? `/?q=${encodeURIComponent(q)}` : '/');
  };

  if (isAuthPage) {
    return (
      <header className="sticky top-0 z-50 w-full border-b border-border/60 bg-background/85 backdrop-blur-xl">
        <div className="container mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Gavel className="h-[18px] w-[18px]" />
            </span>
            <span className="text-lg font-extrabold tracking-tight">Auksion UZ</span>
          </Link>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link to="/">{t('nav.home')}</Link>
            </Button>
            <Button variant="outline" size="sm" className="font-semibold" onClick={cycleLang}>
              {lang.toUpperCase()}
            </Button>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/60 bg-background/85 backdrop-blur-xl">
      <div className="container mx-auto max-w-7xl px-4">
        <div className="flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72">
                <div className="mb-6 flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                    <Gavel className="h-[18px] w-[18px]" />
                  </span>
                  <span className="text-lg font-extrabold tracking-tight">Auksion UZ</span>
                </div>
                <form onSubmit={submitSearch} role="search" className="mb-6">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder={t('nav.search')}
                      aria-label={t('nav.search')}
                      className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus:border-primary/50 focus:ring-2 focus:ring-ring"
                    />
                  </div>
                </form>
                <SheetClose asChild>
                  <Button asChild className="mb-5 w-full rounded-full">
                    <Link to={user ? '/listings/create' : '/login'}>
                      <Plus className="mr-1 h-4 w-4" />
                      {t('nav.create')}
                    </Link>
                  </Button>
                </SheetClose>
                <nav className="flex flex-col gap-3">
                  {navLinks.map((link) => (
                    <SheetClose asChild key={link.href}>
                      <Link
                        to={link.href}
                        className={`text-sm font-medium hover:text-primary transition-colors ${
                          location.pathname === link.href ? 'text-primary' : 'text-foreground'
                        }`}
                      >
                        {link.label}
                      </Link>
                    </SheetClose>
                  ))}
                  {user && (
                    <>
                      <SheetClose asChild>
                        <Link to="/my-activity" className="text-sm font-medium hover:text-primary transition-colors">
                          {t('nav.myActivity')}
                        </Link>
                      </SheetClose>
                      <SheetClose asChild>
                        <Link to="/messages" className="flex items-center text-sm font-medium hover:text-primary transition-colors">
                          {t('nav.messages')}
                          {unreadMessages > 0 && unreadBadge}
                        </Link>
                      </SheetClose>
                    </>
                  )}
                  {profile?.is_admin && (
                    <SheetClose asChild>
                      <Link to="/admin" className="text-sm font-medium hover:text-primary transition-colors flex items-center gap-2">
                        <Shield className="h-4 w-4" />
                        {t('nav.admin')}
                      </Link>
                    </SheetClose>
                  )}
                </nav>
              </SheetContent>
            </Sheet>
            <Link to="/" className="flex shrink-0 items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                <Gavel className="h-[18px] w-[18px]" />
              </span>
              <span className="hidden text-lg font-extrabold tracking-tight sm:inline">Auksion UZ</span>
            </Link>
          </div>

          <form onSubmit={submitSearch} className="hidden flex-1 justify-center md:flex" role="search">
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('nav.search')}
                aria-label={t('nav.search')}
                className="h-10 w-full rounded-full border border-input bg-card pl-9 pr-4 text-sm text-foreground shadow-sm outline-none transition-all placeholder:text-muted-foreground focus:border-primary/40 focus:ring-4 focus:ring-primary/10"
              />
            </div>
          </form>

          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="font-semibold">
                  {lang.toUpperCase()}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {LANGUAGES.map((l) => (
                  <DropdownMenuItem key={l.code} onClick={() => setLang(l.code)} className={lang === l.code ? 'font-semibold text-primary' : ''}>
                    {l.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {user && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="relative">
                    <Bell className="h-5 w-5" />
                    {notifications.length > 0 && (
                      <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold">
                        {notifications.length > 9 ? '9+' : notifications.length}
                      </span>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-80">
                  <div className="flex items-center justify-between px-2 py-1.5">
                    <span className="font-semibold text-sm">{t('nav.notifications')}</span>
                    {notifications.length > 0 && (
                      <button onClick={markAllRead} className="text-xs text-primary hover:underline">
                        {t('nav.markAllRead')}
                      </button>
                    )}
                  </div>
                  <DropdownMenuSeparator />
                  {notifications.length === 0 ? (
                    <div className="px-2 py-4 text-center text-sm text-muted-foreground">
                      {t('nav.noNotifications')}
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <DropdownMenuItem
                        key={n.id}
                        onSelect={() => openNotification(n)}
                        className="flex-col items-start py-2"
                      >
                        <span className="font-medium text-sm">{n.title}</span>
                        <span className="text-xs text-muted-foreground">{n.content}</span>
                        {n.created_at && (
                          <span className="text-[10px] text-muted-foreground/80">
                            {formatDateTime(n.created_at)}
                          </span>
                        )}
                      </DropdownMenuItem>
                    ))
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to="/notifications" className="cursor-pointer justify-center text-sm font-semibold text-primary">
                      {t('nav.allNotifications')}
                    </Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {loading ? (
              <div className="h-9 w-20 animate-pulse rounded-md bg-muted" />
            ) : user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="rounded-full">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={profile?.avatar_url || undefined} alt={profile?.full_name || ''} />
                      <AvatarFallback>
                        {profile?.full_name?.[0]?.toUpperCase() || 'U'}
                      </AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <div className="px-2 py-1.5">
                    <span className="block text-sm font-medium">
                      {profile?.full_name || 'User'}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {user.email}
                    </span>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to="/my-activity" className="cursor-pointer flex items-center gap-2">
                      <Activity className="h-4 w-4" />
                      {t('nav.myActivity')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/messages" className="cursor-pointer flex items-center gap-2">
                      <MessageSquare className="h-4 w-4" />
                      {t('nav.messages')}
                      {unreadMessages > 0 && unreadBadge}
                    </Link>
                  </DropdownMenuItem>
                  {profile && (
                    <DropdownMenuItem asChild>
                      <Link to={`/profile/${user.id}`} className="cursor-pointer flex items-center gap-2">
                        <User className="h-4 w-4" />
                        {t('nav.profile')}
                      </Link>
                    </DropdownMenuItem>
                  )}
                  {profile?.is_admin && (
                    <DropdownMenuItem asChild>
                      <Link to="/admin" className="cursor-pointer flex items-center gap-2">
                        <Shield className="h-4 w-4" />
                        {t('nav.admin')}
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout} className="cursor-pointer flex items-center gap-2 text-destructive">
                    <LogOut className="h-4 w-4" />
                    {t('nav.logout')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/login">{t('nav.login')}</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link to="/register">{t('nav.register')}</Link>
                </Button>
              </div>
            )}

            {user && (
              <Button size="sm" asChild className="hidden rounded-full lg:flex">
                <Link to="/listings/create">
                  <Plus className="h-4 w-4 mr-1" />
                  {t('nav.create')}
                </Link>
              </Button>
            )}
          </div>
        </div>

        <nav className="hidden h-11 items-center gap-1 border-t border-border/60 lg:flex">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              to={link.href}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                location.pathname === link.href
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              {link.label}
            </Link>
          ))}
          {user && (
            <>
              <Link to="/my-activity" className="rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
                {t('nav.myActivity')}
              </Link>
              <Link to="/messages" className="flex items-center rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
                {t('nav.messages')}
                {unreadMessages > 0 && unreadBadge}
              </Link>
            </>
          )}
          {profile?.is_admin && (
            <Link to="/admin" className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
              <Shield className="h-3.5 w-3.5" />
              {t('nav.admin')}
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
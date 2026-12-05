import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MessageSquare, Send, Loader2, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useLanguage } from '@/lib/i18n/context';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';
import { formatDateTime } from '@/lib/format';
import { toast } from 'sonner';

function conversationKey(message, userId) {
  const otherId = message.sender_id === userId ? message.receiver_id : message.sender_id;
  return `${message.listing_id}:${otherId}`;
}

export default function MessagesPage() {
  const { t } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const listingFilter = searchParams.get('listing');

  const [messages, setMessages] = useState([]);
  const [names, setNames] = useState({});
  const [listingTitles, setListingTitles] = useState({});
  const [loading, setLoading] = useState(true);
  const [activeKey, setActiveKey] = useState(null);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const threadEndRef = useRef(null);

  useEffect(() => {
    if (!authLoading && !user) navigate('/login', { state: { from: '/messages' } });
  }, [authLoading, user, navigate]);

  const fetchMessages = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
      .order('created_at', { ascending: true });
    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }
    const rows = data || [];
    setMessages(rows);

    const profileIds = [...new Set(rows.flatMap((m) => [m.sender_id, m.receiver_id]))].filter((id) => id !== user.id);
    const listingIds = [...new Set(rows.map((m) => m.listing_id))];

    if (profileIds.length > 0) {
      const { data: profiles } = await supabase.from('public_profiles').select('id, full_name, avatar_url').in('id', profileIds);
      setNames((prev) => {
        const next = { ...prev };
        (profiles || []).forEach((p) => {
          next[p.id] = { name: p.full_name, avatar: p.avatar_url };
        });
        return next;
      });
    }
    if (listingIds.length > 0) {
      const { data: listings } = await supabase.from('listings').select('id, title').in('id', listingIds);
      setListingTitles((prev) => {
        const next = { ...prev };
        (listings || []).forEach((l) => {
          next[l.id] = l.title;
        });
        return next;
      });
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    fetchMessages();
    const interval = setInterval(fetchMessages, 8000);
    return () => clearInterval(interval);
  }, [fetchMessages]);

  const conversations = useMemo(() => {
    if (!user) return [];
    const map = new Map();
    messages.forEach((m) => {
      const key = conversationKey(m, user.id);
      const otherId = m.sender_id === user.id ? m.receiver_id : m.sender_id;
      const entry = map.get(key) || { key, listingId: m.listing_id, otherId, last: m, unread: 0 };
      entry.last = m;
      if (m.receiver_id === user.id && !m.read_at) entry.unread += 1;
      map.set(key, entry);
    });
    return [...map.values()]
      .filter((c) => !listingFilter || c.listingId === listingFilter)
      .sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at));
  }, [messages, user, listingFilter]);

  useEffect(() => {
    if (conversations.length === 0) {
      setActiveKey(null);
      return;
    }
    if (!conversations.some((c) => c.key === activeKey)) setActiveKey(conversations[0].key);
  }, [conversations, activeKey]);

  const active = conversations.find((c) => c.key === activeKey) || null;

  const thread = useMemo(() => {
    if (!active || !user) return [];
    return messages.filter((m) => conversationKey(m, user.id) === active.key);
  }, [active, messages, user]);

  useEffect(() => {
    if (!active || !user) return;
    const unreadIds = thread.filter((m) => m.receiver_id === user.id && !m.read_at).map((m) => m.id);
    if (unreadIds.length === 0) return;
    supabase
      .from('messages')
      .update({ read_at: new Date().toISOString() })
      .in('id', unreadIds)
      .then(({ error }) => {
        if (!error) {
          window.dispatchEvent(new Event('messages-read'));
          fetchMessages();
        }
      });
  }, [active, thread, user, fetchMessages]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!active || !draft.trim()) return;
    setSending(true);
    const { error } = await supabase.from('messages').insert({
      listing_id: active.listingId,
      sender_id: user.id,
      receiver_id: active.otherId,
      content: draft.trim(),
    });
    setSending(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setDraft('');
    fetchMessages();
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const nameOf = (id) => (names[id] && names[id].name) || t('common.unknownUser');
  const avatarOf = (id) => (names[id] && names[id].avatar) || null;

  return (
    <div className="container mx-auto max-w-7xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold tracking-tight">{t('message.title')}</h1>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : conversations.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed py-20 text-center">
          <MessageSquare className="mb-3 h-12 w-12 text-muted-foreground" />
          <p className="text-muted-foreground">{listingFilter ? t('message.noMessagesForListing') : t('message.noMessages')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 overflow-hidden rounded-2xl border bg-card shadow-sm md:grid-cols-[320px_1fr] h-[70vh] min-h-[480px]">
          <ul className={`overflow-y-auto border-b md:border-b-0 md:border-r ${mobileThreadOpen ? 'hidden md:block' : 'block'}`}>
            {conversations.map((c) => (
              <li key={c.key}>
                <button
                  onClick={() => {
                    setActiveKey(c.key);
                    setMobileThreadOpen(true);
                  }}
                  className={`flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-muted/60 ${
                    activeKey === c.key ? 'bg-primary/5' : ''
                  }`}
                >
                  <Avatar className="h-10 w-10 shrink-0">
                    {avatarOf(c.otherId) && <AvatarImage src={avatarOf(c.otherId)} alt={nameOf(c.otherId)} />}
                    <AvatarFallback>{nameOf(c.otherId)[0]?.toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-medium">{nameOf(c.otherId)}</p>
                      {c.unread > 0 && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                          {c.unread}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{listingTitles[c.listingId] || ''}</p>
                    <p className="truncate text-sm text-muted-foreground">{c.last.content}</p>
                  </div>
                </button>
              </li>
            ))}
          </ul>

          {active ? (
            <div className={`min-h-0 flex-col md:flex ${mobileThreadOpen ? 'flex' : 'hidden'}`}>
              <div className="flex items-center gap-3 border-b px-6 py-4">
                <button
                  type="button"
                  onClick={() => setMobileThreadOpen(false)}
                  aria-label={t('common.back')}
                  className="-ml-2 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted md:hidden"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar className="h-9 w-9 shrink-0">
                    {avatarOf(active.otherId) && <AvatarImage src={avatarOf(active.otherId)} alt={nameOf(active.otherId)} />}
                    <AvatarFallback>{nameOf(active.otherId)[0]?.toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="font-semibold">{nameOf(active.otherId)}</p>
                <button
                  onClick={() => navigate(`/listings/${active.listingId}`)}
                  className="text-xs text-muted-foreground hover:text-primary"
                >
                  {listingTitles[active.listingId] || ''}
                </button>
                </div>
              </div>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-6">
                {thread.map((m) => {
                  const mine = m.sender_id === user.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2 text-sm shadow-sm ${
                          mine ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-card border'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.content}</p>
                        <p className={`mt-1 text-[10px] ${mine ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                          {formatDateTime(m.created_at)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={threadEndRef} />
              </div>
              <form onSubmit={handleSend} className="flex gap-2 border-t p-4">
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={t('message.typeMessage')}
                  className="h-11"
                  disabled={sending}
                />
                <Button type="submit" size="lg" className="h-11" disabled={sending || !draft.trim()}>
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  <span className="ml-2 hidden sm:inline">{t('message.send')}</span>
                </Button>
              </form>
            </div>
          ) : (
            <div className="flex items-center justify-center text-muted-foreground">{t('message.conversation')}</div>
          )}
        </div>
      )}
    </div>
  );
}

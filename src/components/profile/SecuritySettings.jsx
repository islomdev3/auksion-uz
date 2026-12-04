import { useState } from 'react';
import { KeyRound, Loader2, Mail, Phone, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { useLanguage } from '@/lib/i18n/context';
import { useAuth } from '@/lib/auth/context';
import { supabase } from '@/lib/supabase/client';
import { toast } from 'sonner';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

// +998 90 123 45 67, 998901234567 yoki 901234567 — hammasi E.164 ga keltiriladi.
function normalizePhone(value) {
  let digits = digitsOnly(value);
  if (digits.length === 9) digits = `998${digits}`;
  if (digits.length === 10 && digits.startsWith('8')) digits = `998${digits.slice(1)}`;
  if (digits.startsWith('998') && digits.length === 12) return `+${digits}`;
  return null;
}

// Parolni email kodi bilan almashtirish oqimining matnlari.
const PASSWORD_COPY = {
  uz: {
    hint: 'Joriy parolni tasdiqlang — keyin emailingizga tasdiqlash kodi yuboriladi.',
    sent: 'Tasdiqlash kodi emailingizga yuborildi.',
    send: 'Kod yuborish',
    change: "Parolni o'zgartirish",
  },
  ru: {
    hint: 'Подтвердите текущий пароль — затем на вашу почту придёт код подтверждения.',
    sent: 'Код подтверждения отправлен на вашу почту.',
    send: 'Отправить код',
    change: 'Изменить пароль',
  },
  en: {
    hint: 'Confirm your current password — a verification code will then be sent to your email.',
    sent: 'A verification code has been sent to your email.',
    send: 'Send code',
    change: 'Change password',
  },
};

export function SecuritySettings() {
  const { t, lang } = useLanguage();
  const copy = PASSWORD_COPY[lang] || PASSWORD_COPY.uz;
  const { user, profile, refreshProfile } = useAuth();

  const currentEmail = user?.email || '';
  const currentPhone = profile?.phone || user?.phone || '';

  const [emailOpen, setEmailOpen] = useState(false);
  const [emailStep, setEmailStep] = useState('request');
  const [newEmail, setNewEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [oldEmailCode, setOldEmailCode] = useState('');
  const [needsOldCode, setNeedsOldCode] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phoneStep, setPhoneStep] = useState('request');
  const [newPhone, setNewPhone] = useState('');
  const [pendingPhone, setPendingPhone] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [sendingPhone, setSendingPhone] = useState(false);
  const [verifyingPhone, setVerifyingPhone] = useState(false);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordStep, setPasswordStep] = useState('request');
  const [passwordCode, setPasswordCode] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const resetEmailDialog = () => {
    setEmailStep('request');
    setNewEmail('');
    setEmailCode('');
    setOldEmailCode('');
    setNeedsOldCode(false);
  };

  const resetPhoneDialog = () => {
    setPhoneStep('request');
    setNewPhone('');
    setPendingPhone('');
    setPhoneCode('');
  };

  const openEmailDialog = () => {
    resetEmailDialog();
    setEmailOpen(true);
  };

  const openPhoneDialog = () => {
    resetPhoneDialog();
    setPhoneOpen(true);
  };

  const resetPasswordDialog = () => {
    setPasswordStep('request');
    setPasswordCode('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const openPasswordDialog = () => {
    resetPasswordDialog();
    setPasswordOpen(true);
  };

  const finishEmailChange = async () => {
    // Sessiyani yangilaymiz — kontekstdagi email darhol yangi manzilga o'tadi.
    await supabase.auth.refreshSession();
    setEmailOpen(false);
    resetEmailDialog();
    toast.success(t('security.emailChanged'));
  };

  const requestEmailChange = async (e) => {
    e.preventDefault();
    const email = newEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      toast.error(t('auth.invalidEmail'));
      return;
    }
    if (email === currentEmail.toLowerCase()) {
      toast.error(t('security.emailSame'));
      return;
    }
    setSendingEmail(true);
    const { data, error } = await supabase.auth.updateUser({ email });
    setSendingEmail(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    // Email tasdiqlash o'chirilgan bo'lsa, o'zgarish darhol qo'llanadi.
    if (data?.user?.email?.toLowerCase() === email) {
      await finishEmailChange();
      return;
    }
    setEmailStep('code');
    toast.success(t('security.emailCodeSent'));
  };

  const verifyNewEmailCode = async (e) => {
    e.preventDefault();
    const token = emailCode.trim();
    if (!token) return;
    setVerifyingEmail(true);
    const { error } = await supabase.auth.verifyOtp({
      email: newEmail.trim().toLowerCase(),
      token,
      type: 'email_change',
    });
    if (error) {
      setVerifyingEmail(false);
      toast.error(/expired|invalid|token/i.test(error.message) ? t('security.codeInvalid') : error.message);
      return;
    }
    const { data } = await supabase.auth.getUser();
    setVerifyingEmail(false);
    if (data?.user?.email?.toLowerCase() === newEmail.trim().toLowerCase()) {
      await finishEmailChange();
      return;
    }
    // Secure email change yoqilgan bo'lsa, eski emailga yuborilgan kod ham kerak.
    setNeedsOldCode(true);
    toast.success(t('security.currentEmailCodeHint'));
  };

  const verifyOldEmailCode = async (e) => {
    e.preventDefault();
    const token = oldEmailCode.trim();
    if (!token) return;
    setVerifyingEmail(true);
    const { error } = await supabase.auth.verifyOtp({
      email: currentEmail,
      token,
      type: 'email_change',
    });
    if (error) {
      setVerifyingEmail(false);
      toast.error(/expired|invalid|token/i.test(error.message) ? t('security.codeInvalid') : error.message);
      return;
    }
    const { data } = await supabase.auth.getUser();
    setVerifyingEmail(false);
    if (data?.user?.email?.toLowerCase() === newEmail.trim().toLowerCase()) {
      await finishEmailChange();
      return;
    }
    toast.error(t('security.codeInvalid'));
  };

  const checkEmailStatus = async () => {
    const { data } = await supabase.auth.getUser();
    if (data?.user?.email?.toLowerCase() === newEmail.trim().toLowerCase()) {
      await finishEmailChange();
      return;
    }
    toast.error(t('security.notConfirmed'));
  };

  const resendEmailCode = async () => {
    const { error } = await supabase.auth.resend({
      type: 'email_change',
      email: newEmail.trim().toLowerCase(),
    });
    if (error) toast.error(error.message);
    else toast.success(t('security.emailCodeSent'));
  };

  const phoneErrorText = (error) => {
    const message = error?.message || '';
    if (/disabled|not enabled|not configured|provider/i.test(message)) {
      return t('security.phoneUnavailable');
    }
    if (/invalid|format/i.test(message)) return t('security.invalidPhone');
    return message || t('common.error');
  };

  const saveVerifiedPhone = async (phone) => {
    const { data, error } = await supabase.rpc('sync_verified_phone');
    if (!error) await refreshProfile();
    setPhoneOpen(false);
    resetPhoneDialog();
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t('security.phoneChanged'));
  };

  const requestPhoneChange = async (e) => {
    e.preventDefault();
    const phone = normalizePhone(newPhone);
    if (!phone) {
      toast.error(t('security.invalidPhone'));
      return;
    }
    if (digitsOnly(phone) === digitsOnly(currentPhone)) {
      toast.error(t('security.phoneSame'));
      return;
    }
    setSendingPhone(true);
    const { data, error } = await supabase.auth.updateUser({ phone });
    setSendingPhone(false);
    if (error) {
      toast.error(phoneErrorText(error));
      return;
    }
    // Telefon tasdiqlash o'chirilgan bo'lsa, o'zgarish darhol qo'llanadi.
    if (data?.user?.phone === phone) {
      await saveVerifiedPhone(phone);
      return;
    }
    setPendingPhone(phone);
    setPhoneStep('code');
    toast.success(t('security.phoneCodeSent'));
  };

  const verifyPhoneCode = async (e) => {
    e.preventDefault();
    const token = phoneCode.trim();
    if (!token || !pendingPhone) return;
    setVerifyingPhone(true);
    const { error } = await supabase.auth.verifyOtp({
      phone: pendingPhone,
      token,
      type: 'phone_change',
    });
    setVerifyingPhone(false);
    if (error) {
      toast.error(/expired|invalid|token/i.test(error.message) ? t('security.codeInvalid') : phoneErrorText(error));
      return;
    }
    await saveVerifiedPhone(pendingPhone);
  };

  const resendPhoneCode = async () => {
    const { error } = await supabase.auth.resend({ type: 'phone_change', phone: pendingPhone });
    if (error) toast.error(phoneErrorText(error));
    else toast.success(t('security.phoneCodeSent'));
  };

  // Birinchi qadam: joriy parol tekshiriladi va emailga bir martalik kod
  // yuboriladi (supabase.auth.reauthenticate).
  const requestPasswordCode = async (e) => {
    e.preventDefault();
    if (!user?.email) return;
    if (newPassword.length < 6) {
      toast.error(t('security.passwordTooShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(t('security.passwordMismatch'));
      return;
    }
    setSavingPassword(true);
    // Joriy parolni tekshiramiz — sessiya qo'lga tushsa ham parolni
    // bilmagan odam uni almashtira olmasligi kerak.
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (authError) {
      setSavingPassword(false);
      toast.error(t('security.wrongPassword'));
      return;
    }
    const { error } = await supabase.auth.reauthenticate();
    setSavingPassword(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setPasswordStep('code');
    setPasswordCode('');
    toast.success(copy.sent);
  };

  // Ikkinchi qadam: emailga kelgan kod (nonce) bilan parol o'zgartiriladi.
  const confirmPasswordChange = async (e) => {
    e.preventDefault();
    if (!user?.email) return;
    const nonce = passwordCode.trim();
    if (!nonce) return;
    setSavingPassword(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword, nonce });
    setSavingPassword(false);
    if (error) {
      const codeProblem = /reauthenticat|nonce|otp|code/i.test(error.message);
      toast.error(codeProblem ? t('security.codeInvalid') : error.message);
      return;
    }
    setPasswordOpen(false);
    resetPasswordDialog();
    toast.success(t('security.passwordChanged'));
  };

  const resendPasswordCode = async () => {
    const { error } = await supabase.auth.reauthenticate();
    if (error) toast.error(error.message);
    else toast.success(copy.sent);
  };

  if (!user) return null;

  return (
    <Card className="mt-6 shadow-sm">
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
        <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
          <ShieldCheck className="h-5 w-5 text-primary" />
          {t('security.title')}
        </CardTitle>
        <CardDescription>{t('security.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <div className="flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t('auth.email')}</p>
              <p className="truncate text-sm font-medium">{currentEmail || '—'}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="shrink-0" onClick={openEmailDialog}>
            {t('security.change')}
          </Button>
        </div>

        <div className="flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Phone className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t('profile.phone')}</p>
              <p className="truncate text-sm font-medium">{currentPhone || '—'}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="shrink-0" onClick={openPhoneDialog}>
            {t('security.change')}
          </Button>
        </div>

        <div className="flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t('auth.password')}</p>
              <p className="truncate text-sm font-medium">••••••••</p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="shrink-0" onClick={openPasswordDialog}>
            {t('security.change')}
          </Button>
        </div>
      </CardContent>

      <Dialog open={emailOpen} onOpenChange={(open) => { setEmailOpen(open); if (!open) resetEmailDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('auth.email')}</DialogTitle>
            <DialogDescription>
              {emailStep === 'request' ? t('security.subtitle') : t('security.emailCodeHint')}
            </DialogDescription>
          </DialogHeader>

          {emailStep === 'request' ? (
            <form onSubmit={requestEmailChange} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="security-new-email">{t('security.newEmail')}</Label>
                <Input
                  id="security-new-email"
                  type="email"
                  autoComplete="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={currentEmail}
                  required
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEmailOpen(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={sendingEmail}>
                  {sendingEmail && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t('security.change')}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form onSubmit={needsOldCode ? verifyOldEmailCode : verifyNewEmailCode} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="security-email-code">
                  {needsOldCode ? t('security.currentEmailCode') : t('security.code')}
                </Label>
                {needsOldCode ? (
                  <p className="text-xs text-muted-foreground">{t('security.currentEmailCodeHint')}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">{t('security.emailCodeHint')}</p>
                )}
                <Input
                  id="security-email-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={needsOldCode ? oldEmailCode : emailCode}
                  onChange={(e) => (needsOldCode ? setOldEmailCode(e.target.value) : setEmailCode(e.target.value))}
                  placeholder="123456"
                  required
                />
                <p className="text-xs text-muted-foreground">{t('security.emailLinkHint')}</p>
                <Button type="button" variant="link" size="sm" className="h-auto px-0 text-xs" onClick={checkEmailStatus}>
                  {t('security.checkStatus')}
                </Button>
              </div>
              <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <Button type="button" variant="ghost" onClick={resendEmailCode}>
                  {t('security.resend')}
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setEmailOpen(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={verifyingEmail}>
                    {verifyingEmail && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {t('security.verify')}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={phoneOpen} onOpenChange={(open) => { setPhoneOpen(open); if (!open) resetPhoneDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('profile.phone')}</DialogTitle>
            <DialogDescription>
              {phoneStep === 'request' ? t('security.phoneHint') : t('security.phoneCodeHint')}
            </DialogDescription>
          </DialogHeader>

          {phoneStep === 'request' ? (
            <form onSubmit={requestPhoneChange} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="security-new-phone">{t('security.newPhone')}</Label>
                <Input
                  id="security-new-phone"
                  type="tel"
                  autoComplete="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+998 90 123 45 67"
                  required
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setPhoneOpen(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={sendingPhone}>
                  {sendingPhone && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t('security.change')}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form onSubmit={verifyPhoneCode} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="security-phone-code">{t('security.code')}</Label>
                <p className="text-xs text-muted-foreground">{t('security.phoneCodeHint')}</p>
                <Input
                  id="security-phone-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={phoneCode}
                  onChange={(e) => setPhoneCode(e.target.value)}
                  placeholder="123456"
                  required
                />
                <p className="text-xs text-muted-foreground">{pendingPhone}</p>
              </div>
              <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <Button type="button" variant="ghost" onClick={resendPhoneCode}>
                  {t('security.resend')}
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setPhoneOpen(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={verifyingPhone}>
                    {verifyingPhone && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {t('security.verify')}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={passwordOpen}
        onOpenChange={(open) => {
          setPasswordOpen(open);
          if (!open) resetPasswordDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('auth.password')}</DialogTitle>
            <DialogDescription>
              {passwordStep === 'request' ? copy.hint : t('security.emailCodeHint')}
            </DialogDescription>
          </DialogHeader>

          {passwordStep === 'request' ? (
            <form onSubmit={requestPasswordCode} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="security-current-password">{t('security.currentPassword')}</Label>
                <Input
                  id="security-current-password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="security-new-password">{t('security.newPassword')}</Label>
                <Input
                  id="security-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="security-confirm-password">{t('security.confirmPassword')}</Label>
                <Input
                  id="security-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setPasswordOpen(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={savingPassword}>
                  {savingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {copy.send}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form onSubmit={confirmPasswordChange} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="security-password-code">{t('security.code')}</Label>
                <Input
                  id="security-password-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={passwordCode}
                  onChange={(e) => setPasswordCode(e.target.value)}
                  placeholder="12345678"
                  required
                />
              </div>
              <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <Button type="button" variant="ghost" onClick={resendPasswordCode}>
                  {t('security.resend')}
                </Button>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPasswordStep('request')}
                    disabled={savingPassword}
                  >
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={savingPassword}>
                    {savingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {copy.change}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

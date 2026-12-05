import { Component } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Butun ilova yiqilib qolmasligi uchun: bitta sahifadagi xato faqat shu
// sahifani almashtiradi, header/footer esa joyida qoladi.
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    // Konsolda qoladi — foydalanuvchiga texnik matn ko'rsatilmaydi.
    console.error(error, info?.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <div className="container mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
        <p className="text-6xl font-extrabold tracking-tight text-foreground/15">!</p>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight">Sahifani yuklab bo'lmadi</h1>
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
          Nimadir xato ketdi. Sahifani yangilab ko'ring — ma'lumotlaringiz saqlangan.
        </p>
        <Button className="mt-5" onClick={() => window.location.reload()}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Yangilash
        </Button>
      </div>
    );
  }
}

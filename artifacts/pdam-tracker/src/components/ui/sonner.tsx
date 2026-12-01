import { Toaster as Sonner } from 'sonner';
import { AlertTriangle, Check, Info, Loader2, X } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { useIsMobile } from '@/hooks/use-mobile';

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Lencana = ({ children }: { children: React.ReactNode }) => (
  <span className="notif-lencana" aria-hidden="true">
    {children}
  </span>
);

/** Pemberitahuan hasil aksi (tersimpan, gagal, peringatan) untuk seluruh aplikasi. */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme();
  const hp = useIsMobile();

  return (
    <Sonner
      theme={theme}
      position={hp ? 'top-center' : 'bottom-right'}
      className="notif"
      closeButton
      gap={10}
      visibleToasts={3}
      duration={4000}
      offset={20}
      mobileOffset={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)', left: 12, right: 12 }}
      containerAriaLabel="Pemberitahuan"
      icons={{
        success: <Lencana><Check strokeWidth={3} /></Lencana>,
        error: <Lencana><X strokeWidth={3} /></Lencana>,
        warning: <Lencana><AlertTriangle strokeWidth={2.5} /></Lencana>,
        info: <Lencana><Info strokeWidth={2.5} /></Lencana>,
        loading: <Loader2 className="notif-putar" />,
        close: <X strokeWidth={2.25} />,
      }}
      {...props}
    />
  );
};

export { Toaster };

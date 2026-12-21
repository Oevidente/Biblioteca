import { useState, useEffect } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  User as UserIcon,
  Menu,
  X,
  LogIn,
  LogOut,
  Library,
  Users,
  Shield,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { isFirestoreQuotaExceeded } from '../lib/firebase';
import { AuthModal } from './AuthModal';
import { InkoraLogo } from './InkoraLogo';

function FlagIcon({
  lang,
  className = 'w-5 h-3.5 shadow-sm rounded-sm overflow-hidden shrink-0',
}: {
  lang: string;
  className?: string;
}) {
  if (lang === 'pt') {
    return (
      <svg
        className={className}
        viewBox="0 0 30 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="30" height="20" fill="#009739" />
        <path d="M 15 2 L 27 10 L 15 18 L 3 10 Z" fill="#FEDF00" />
        <circle cx="15" cy="10" r="4.2" fill="#002776" />
        <path
          d="M 10.8 11.2 Q 15 8.5 19.2 11.2"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="0.8"
        />
      </svg>
    );
  }
  if (lang === 'en') {
    return (
      <svg
        className={className}
        viewBox="0 0 30 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect
          width="30"
          height="20"
          fill="#FFFFFF"
          stroke="#CCCCCC"
          strokeWidth="0.2"
        />
        <rect x="13" width="4" height="20" fill="#CE1124" />
        <rect y="8" width="30" height="4" fill="#CE1124" />
      </svg>
    );
  }
  if (lang === 'es') {
    return (
      <svg
        className={className}
        viewBox="0 0 30 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="30" height="5" fill="#AA151B" />
        <rect y="5" width="30" height="10" fill="#F1BF00" />
        <rect y="15" width="30" height="5" fill="#AA151B" />
        <rect
          x="6"
          y="7"
          width="2"
          height="4"
          fill="#AA151B"
          opacity="0.8"
          rx="0.5"
        />
      </svg>
    );
  }
  if (lang === 'id') {
    return (
      <svg
        className={className}
        viewBox="0 0 30 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="30" height="10" fill="#FF0000" />
        <rect
          y="10"
          width="30"
          height="10"
          fill="#FFFFFF"
          stroke="#CCCCCC"
          strokeWidth="0.2"
        />
      </svg>
    );
  }
  if (lang === 'zh') {
    return (
      <svg
        className={className}
        viewBox="0 0 30 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="30" height="20" fill="#DE2910" />
        <polygon points="5,2 6.2,5.7 2.5,3.4 7.5,3.4 3.8,5.7" fill="#FFDE00" />
        <polygon
          points="10,1.5 10.4,2.5 9.5,1.9 10.8,1.9 9.9,2.5"
          fill="#FFDE00"
        />
        <polygon
          points="12,3.5 12.4,4.5 11.5,3.9 12.8,3.9 11.9,4.5"
          fill="#FFDE00"
        />
        <polygon
          points="12,6.5 12.4,7.5 11.5,6.9 12.8,6.9 11.9,7.5"
          fill="#FFDE00"
        />
        <polygon
          points="10,8.5 10.4,9.5 9.5,8.9 10.8,8.9 9.9,9.5"
          fill="#FFDE00"
        />
      </svg>
    );
  }
  return null;
}

export function Layout() {
  const { user, profile, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const location = useLocation();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalInitialMode, setAuthModalInitialMode] = useState<
    'login' | 'register' | 'forgot' | 'profile'
  >('login');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(() => isFirestoreQuotaExceeded());

  useEffect(() => {
    const handleQuotaChange = () => setQuotaExceeded(isFirestoreQuotaExceeded());
    window.addEventListener('firestore-quota-status-changed', handleQuotaChange);
    return () => window.removeEventListener('firestore-quota-status-changed', handleQuotaChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('dark');
    localStorage.setItem('theme', 'dark');
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Close mobile drawer on Escape and lock body scroll while open
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const openAuth = (
    mode: 'login' | 'register' | 'forgot' | 'profile' = 'login',
  ) => {
    setAuthModalInitialMode(mode);
    setAuthModalOpen(true);
  };

  useEffect(() => {
    const handleOpenAuth = (e: Event) => {
      const customEvent = e as CustomEvent<{
        mode?: 'login' | 'register' | 'forgot' | 'profile';
      }>;
      openAuth(customEvent.detail?.mode || 'login');
    };
    window.addEventListener('open-auth-modal', handleOpenAuth);
    return () => window.removeEventListener('open-auth-modal', handleOpenAuth);
  }, []);

  return (
    <div className="inkora-shell min-h-screen text-[#1A1A1A] dark:text-[#F5F5F0] font-sans transition-colors duration-300 flex flex-col">
      <header className="flex justify-between items-center px-4 sm:px-6 md:px-8 pt-4 pb-4 w-full max-w-[1400px] mx-auto border-b border-white/10">
        <div className="flex items-center space-x-3">
          <Link
            to="/"
            className="w-10 h-10 flex items-center justify-center rounded-full overflow-hidden shadow-sm hover:scale-105 transition-transform shrink-0 bg-[#121212]"
          >
            <InkoraLogo
              variant="symbol"
              tone="light"
              shaded
              symbolClassName="w-7 h-7"
              alt="INKORA Logo"
            />
          </Link>
          <Link to="/" className="flex flex-col">
            <h1 className="font-sans text-xs font-bold tracking-[0.2em] uppercase opacity-90">
              {t('appBrand')}
            </h1>
            <span className="text-[9px] font-mono opacity-40 uppercase tracking-widest hidden sm:inline">
              {t('bthDigital')}
            </span>
          </Link>
        </div>

        {/* Desktop Navigation */}
        <nav className="hidden md:flex items-center space-x-6 md:space-x-8" aria-label={t('appBrand')}>
          <Link
            to="/"
            aria-current={location.pathname === '/' ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase transition-opacity rounded-md py-1 ${
              location.pathname === '/'
                ? 'border-b-2 border-[#1A1A1A] dark:border-[#F5F5F0] pb-1 opacity-100'
                : 'opacity-60 hover:opacity-100'
            }`}
          >
            <Library className="w-4 h-4 shrink-0" strokeWidth={location.pathname === '/' ? 2.25 : 1.75} />
            <span>{t('library')}</span>
          </Link>

          <Link
            to="/community"
            aria-current={location.pathname === '/community' ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase transition-opacity rounded-md py-1 ${
              location.pathname === '/community'
                ? 'border-b-2 border-[#1A1A1A] dark:border-[#F5F5F0] pb-1 opacity-100'
                : 'opacity-60 hover:opacity-100'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" strokeWidth={location.pathname === '/community' ? 2.25 : 1.75} />
            <span>{t('community')}</span>
          </Link>

          {(profile?.role === 'admin' || profile?.role === 'author') && (
            <Link
              to="/admin"
              aria-current={location.pathname === '/admin' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase transition-opacity rounded-md py-1 ${
                location.pathname === '/admin'
                  ? 'border-b-2 border-[#1A1A1A] dark:border-[#F5F5F0] pb-1 opacity-100'
                  : 'opacity-60 hover:opacity-100'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" strokeWidth={location.pathname === '/admin' ? 2.25 : 1.75} />
              <span>{t('admin')}</span>
            </Link>
          )}

          {/* Language Selector */}
          <div className="flex items-center gap-2">
            <FlagIcon lang={language} />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as any)}
              className="rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest focus:outline-none cursor-pointer paper-card"
              aria-label={t('language')}
              title={t('language')}
            >
              <option value="pt" className="bg-white dark:bg-[#1A1A1A]">
                Português
              </option>
              <option value="es" className="bg-white dark:bg-[#1A1A1A]">
                Español
              </option>
              <option value="en" className="bg-white dark:bg-[#1A1A1A]">
                English
              </option>
              <option value="id" className="bg-white dark:bg-[#1A1A1A]">
                Indonesia
              </option>
              <option value="zh" className="bg-white dark:bg-[#1A1A1A]">
                中文 (Chinese)
              </option>
            </select>
          </div>

          {/* User Auth Button & Profile Nav */}
          {user ? (
            <div className="flex items-center gap-3">
              <Link
                to="/profile"
                aria-current={location.pathname === '/profile' ? 'page' : undefined}
                className="flex items-center gap-2 px-4 py-2 rounded-full font-bold text-[10px] uppercase tracking-widest transition-transform duration-200 paper-btn-dark shadow-sm hover:scale-105"
                title="Meu Perfil Social"
              >
                <UserIcon className="w-4 h-4 shrink-0" strokeWidth={location.pathname === '/profile' ? 2.25 : 1.75} />
                <span className="max-w-[120px] truncate">
                  {profile?.username
                    ? `@${profile.username}`
                    : profile?.displayName || user.email?.split('@')[0]}
                </span>
              </Link>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                }}
                className="min-h-[40px] flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase opacity-65 hover:opacity-100 hover:text-red-500 transition-colors px-3 py-1.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40"
                title={t('logout')}
                aria-label={t('logout')}
              >
                <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span className="hidden lg:inline">{t('logout')}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="min-h-[40px] flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase opacity-80 hover:opacity-100 px-3 py-1.5 rounded-full transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
              >
                <LogIn className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{t('login')}</span>
              </button>
              <button
                type="button"
                onClick={() => openAuth('register')}
                className="min-h-[40px] px-4 py-2 rounded-full font-bold text-[10px] uppercase tracking-widest transition-opacity duration-200 paper-btn-dark shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
              >
                {t('register')}
              </button>
            </div>
          )}
        </nav>

        {/* Mobile Header Controls */}
        <div className="flex md:hidden items-center gap-2">
          {/* Language Selector Mobile Dropdown */}
          <div className="flex items-center gap-1.5">
            <FlagIcon
              lang={language}
              className="w-4 h-2.5 rounded-sm overflow-hidden shrink-0"
            />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as any)}
              className="min-h-[44px] bg-transparent dark:bg-[#0A0A0A] border border-[#1A1A1A]/15 dark:border-white/15 rounded-xl px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest focus:outline-none focus:ring-1 focus:ring-[#1A1A1A] text-[#1A1A1A] dark:text-[#F5F5F0]"
              aria-label={t('language')}
            >
              <option value="pt" className="bg-white dark:bg-[#1A1A1A]">
                PT
              </option>
              <option value="es" className="bg-white dark:bg-[#1A1A1A]">
                ES
              </option>
              <option value="en" className="bg-white dark:bg-[#1A1A1A]">
                EN
              </option>
              <option value="id" className="bg-white dark:bg-[#1A1A1A]">
                ID
              </option>
              <option value="zh" className="bg-white dark:bg-[#1A1A1A]">
                ZH
              </option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl paper-btn-light transition-opacity duration-200"
            aria-label="Menu de navegação"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" strokeWidth={1.75} />
            ) : (
              <Menu className="w-5 h-5" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Slide-in Side Drawer Menu (Twitter/X pattern) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              aria-hidden="true"
            />
            <motion.aside
              id="mobile-nav-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Menu de navegação"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-[min(82vw,320px)] h-full paper-card rounded-l-3xl shadow-2xl flex flex-col justify-between px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain"
            >
              <div className="space-y-6">
                <div className="flex items-center justify-between pb-3 border-b border-[#1A1A1A]/10 dark:border-white/10">
                  <span className="font-sans text-xs font-bold tracking-[0.2em] uppercase opacity-90">
                    {t('appBrand')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full paper-btn-light opacity-80 hover:opacity-100 transition-opacity duration-200"
                    aria-label="Fechar menu"
                  >
                    <X className="w-5 h-5" strokeWidth={1.75} />
                  </button>
                </div>

                <nav className="flex flex-col gap-1.5" aria-label="Menu principal">
                  <Link
                    to="/"
                    aria-current={location.pathname === '/' ? 'page' : undefined}
                    className={`min-h-[48px] flex items-center gap-3 px-4 rounded-2xl text-xs font-bold tracking-widest uppercase transition-colors duration-200 ${
                      location.pathname === '/'
                        ? 'paper-btn-dark opacity-100'
                        : 'opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <Library
                      className="w-5 h-5 shrink-0"
                      strokeWidth={location.pathname === '/' ? 2.25 : 1.75}
                    />
                    <span className="truncate">{t('library')}</span>
                  </Link>
                  <Link
                    to="/community"
                    aria-current={location.pathname === '/community' ? 'page' : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`min-h-[48px] flex items-center gap-3 px-4 rounded-2xl text-xs font-bold tracking-widest uppercase transition-colors duration-200 ${
                      location.pathname === '/community'
                        ? 'paper-btn-dark opacity-100'
                        : 'opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <Users
                      className="w-5 h-5 shrink-0"
                      strokeWidth={location.pathname === '/community' ? 2.25 : 1.75}
                    />
                    <span className="truncate">{t('community')}</span>
                  </Link>
                  {(profile?.role === 'admin' || profile?.role === 'author') && (
                    <Link
                      to="/admin"
                      aria-current={location.pathname === '/admin' ? 'page' : undefined}
                      className={`min-h-[48px] flex items-center gap-3 px-4 rounded-2xl text-xs font-bold tracking-widest uppercase transition-colors duration-200 ${
                        location.pathname === '/admin'
                          ? 'paper-btn-dark opacity-100'
                          : 'opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5'
                      }`}
                    >
                      <Shield
                        className="w-5 h-5 shrink-0"
                        strokeWidth={location.pathname === '/admin' ? 2.25 : 1.75}
                      />
                      <span className="truncate">{t('adminPanel')}</span>
                    </Link>
                  )}
                </nav>
              </div>

              <div className="pt-4 border-t border-[#1A1A1A]/10 dark:border-white/10">
                {user ? (
                  <div className="space-y-2.5">
                    <Link
                      to="/profile"
                      aria-current={location.pathname === '/profile' ? 'page' : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full min-h-[48px] flex items-center justify-center gap-2 px-4 rounded-full font-bold text-xs uppercase tracking-widest paper-btn-dark"
                    >
                      <UserIcon
                        className="w-5 h-5 shrink-0"
                        strokeWidth={location.pathname === '/profile' ? 2.25 : 1.75}
                      />
                      <span className="truncate">
                        {t('profile')} (
                        {profile?.username
                          ? `@${profile.username}`
                          : profile?.displayName || user.email?.split('@')[0]}
                        )
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={async () => {
                        setMobileMenuOpen(false);
                        await logout();
                      }}
                      className="w-full min-h-[48px] flex items-center justify-center gap-2 px-4 rounded-full font-bold text-xs uppercase tracking-widest text-center paper-btn-light text-red-500 hover:bg-red-500/5 transition-colors duration-200"
                    >
                      <LogOut className="w-5 h-5 shrink-0" strokeWidth={1.75} />
                      <span>{t('logout')}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        openAuth('login');
                      }}
                      className="w-full min-h-[48px] rounded-full font-bold text-xs uppercase tracking-widest text-center paper-btn-light inline-flex items-center justify-center gap-1.5"
                    >
                      <LogIn className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      <span>{t('login')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        openAuth('register');
                      }}
                      className="w-full min-h-[48px] rounded-full font-bold text-xs uppercase tracking-widest text-center paper-btn-dark"
                    >
                      {t('register')}
                    </button>
                  </div>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <main
        className={`flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 md:px-8 pt-4 ${
          location.pathname.startsWith('/writer/')
            ? 'pb-2'
            : location.pathname === '/'
              ? 'pb-12'
              : 'pb-16 md:pb-12'
        }`}
      >
        <Outlet />
      </main>

      <footer className="w-full bg-[#1A1A1A] dark:bg-[#0A0A0A] text-[#F5F5F0] flex items-center px-6 md:px-16 justify-between h-16 mt-auto">
        <div className="flex items-center space-x-3 md:space-x-6">
          <span className="inline-flex items-center gap-1.5 text-[9px] uppercase font-bold tracking-widest opacity-80">
            <InkoraLogo
              variant="symbol"
              tone="light"
              shaded={false}
              symbolClassName="w-3.5 h-3.5 shrink-0"
              alt="INKORA"
            />
            {t('appBrand')}
          </span>
          {quotaExceeded ? (
            <>
              <div className="w-1.5 h-1.5 bg-amber-500 rounded-full"></div>
              <div className="h-3 w-[1px] bg-white/20"></div>
              <span className="text-[9px] uppercase font-bold tracking-widest text-amber-400 opacity-90 hidden sm:inline" title="Cota diária gratuita de escrita do Firestore atingida hoje. Os dados estão preservados no seu navegador até o reset diário.">
                Firebase (Cota Diária • Modo Local)
              </span>
            </>
          ) : (
            <>
              <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></div>
              <div className="h-3 w-[1px] bg-white/20"></div>
              <span className="text-[9px] uppercase font-bold tracking-widest opacity-60 hidden sm:inline">
                Firebase {t('online')}
              </span>
            </>
          )}
        </div>
        <div className="flex items-center space-x-4">
          <span className="text-[9px] uppercase font-bold tracking-widest opacity-40 italic">
            {t('version')} 3.1.19-beta
          </span>
        </div>
      </footer>

      {/* Global Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authModalInitialMode}
      />
    </div>
  );
}

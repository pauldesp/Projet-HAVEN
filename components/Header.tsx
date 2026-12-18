
import { UserAvatar } from './UserAvatar';
import React, { useState, useRef, useEffect } from 'react';
import { UserRole } from '../types';
import { Button } from './Button';
import { Globe, LayoutDashboard, ChevronDown, ArrowRight, LogOut, User as UserIcon, Settings, Shield, MessageSquare, UserRoundCog, ArrowRightLeft , Gift } from 'lucide-react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Logo } from './Logo';
import { LANGUAGE_CHOICE_ENABLED, useLanguage } from '../contexts/LanguageContext';
import { Language } from '../services/translations';
import { useAuth } from '../contexts/AuthContext';
import { apiService } from '../services/api';

export const Header: React.FC = () => {
  const { currentUser, logout, updateUserRole, isLoading } = useAuth();
  const navigate = useNavigate();
  const isOwnerMode = currentUser?.role === UserRole.OWNER;
  const isAdmin = currentUser?.role === UserRole.ADMIN;
  const { language, setLanguage, t, tr } = useLanguage();
  
  const [isLangOpen, setIsLangOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  // A soft shadow appears only once the page scrolls under the header, instead of a permanent hard line.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 4);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  
  // In the back office the language choice and the link to it are of no use (Paul, 5 Dec 2026).
  const inBackOffice = useLocation().pathname.startsWith('/admin');
  const langRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentUser) {
      setUnreadCount(0);
      return;
    }

    const unsubscribe = apiService.messages.listenToConversations(currentUser.id, (convs) => {
      const total = convs.reduce((acc, curr) => acc + curr.unreadCount, 0);
      setUnreadCount(total);
    });

    return () => unsubscribe();
  }, [currentUser]);

  useEffect(() => {
    function handleClickOutside(event: PointerEvent) {
      if (langRef.current && !langRef.current.contains(event.target as Node)) {
        setIsLangOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setIsLangOpen(false); setIsUserMenuOpen(false); } };
    document.addEventListener("pointerdown", handleClickOutside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener("pointerdown", handleClickOutside); document.removeEventListener('keydown', escape); };
  }, []);

  const handleLangChange = (lang: Language) => {
    setLanguage(lang);
    setIsLangOpen(false);
  };

  const handleRoleSwitch = async () => {
    if (!currentUser) return;
    const newRole = currentUser.role === UserRole.TENANT ? UserRole.OWNER : UserRole.TENANT;
    await updateUserRole(newRole);
    setIsUserMenuOpen(false);
    
    if (newRole === UserRole.OWNER) {
      navigate('/owner/dashboard');
    } else {
      navigate('/dashboard');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
    setIsUserMenuOpen(false);
  };

  return (
    <header className={`haven-header sticky top-0 z-50 w-full bg-haven-cream/90 backdrop-blur-md transition-shadow duration-300 ${scrolled ? 'shadow-[0_1px_0_rgba(27,30,41,0.07)]' : ''}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16 md:h-20">
          <Link to="/" className="flex items-center gap-2 hover:opacity-90 transition-opacity">
            <Logo className="h-7 sm:h-8 md:h-9 w-auto" />
          </Link>

          <nav className="flex items-center gap-2 md:gap-8">
            {!inBackOffice && LANGUAGE_CHOICE_ENABLED && <div className="relative" ref={langRef}>
              <Button 
                variant="ghost" 
                size="sm" 
                aria-label={tr("Choisir la langue")} aria-expanded={isLangOpen} className="flex items-center gap-2 px-2 md:px-3 uppercase text-haven-ink/70 hover:text-haven-ink text-sm font-medium"
                onClick={() => setIsLangOpen(!isLangOpen)}
              >
                <Globe size={18} /> <span className="hidden sm:inline">{language}</span> <ChevronDown size={14} className="hidden md:block" />
              </Button>

              {isLangOpen && (
                <div className="absolute top-full right-0 mt-2 w-32 bg-white rounded-xl shadow-xl border border-gray-100 py-2 animate-fade-in-up">
                   <button onClick={() => handleLangChange('fr')} className={`w-full text-left px-4 py-2 hover:bg-gray-50 text-sm ${language === 'fr' ? 'font-bold text-haven-ink' : 'text-gray-600'}`}>Français</button>
                   <button onClick={() => handleLangChange('en')} className={`w-full text-left px-4 py-2 hover:bg-gray-50 text-sm ${language === 'en' ? 'font-bold text-haven-ink' : 'text-gray-600'}`}>English</button>
                </div>
              )}
            </div>}
            
            {currentUser && (
              <div className="flex items-center gap-2 md:gap-6 md:pl-6 md:border-l border-haven-gray">
                 {!isAdmin && (
                   <button 
                    onClick={handleRoleSwitch}
                    className={`hidden md:flex items-center gap-2 text-sm font-bold px-4 py-2 rounded-full transition-all ${
                      isOwnerMode 
                      ? 'text-haven-red bg-haven-red/5 hover:bg-haven-red/10' 
                      : 'text-haven-ink/70 hover:text-haven-ink hover:bg-gray-200'
                    }`}
                  >
                    {isOwnerMode ? (
                      <><ArrowRightLeft size={16} aria-hidden="true"/> {tr("Locataire")}</>
                    ) : (
                      <><ArrowRightLeft size={16} aria-hidden="true"/> {tr("Mode propriétaire")}</>
                    )}
                  </button>
                 )}

                 {isAdmin && !inBackOffice && (
                   <Link 
                    to="/admin/dashboard"
                    className="hidden md:flex items-center gap-2 text-sm font-bold px-4 py-2 rounded-full transition-all text-haven-red bg-haven-red/5 hover:bg-haven-red/10"
                   >
                     <Shield size={16}/> {tr("Back-Office Admin")} </Link>
                 )}

                <div className="relative flex items-center gap-4" ref={userMenuRef}>
                  <button 
                    aria-label={tr("Ouvrir le menu du compte")}
                    aria-expanded={isUserMenuOpen}
                    onClick={() => { setIsUserMenuOpen(!isUserMenuOpen); setIsLangOpen(false); }}
                    className="relative flex items-center gap-2 p-1 pl-3 pr-1 bg-white border border-gray-100 rounded-full hover:shadow-md transition-all group"
                  >
                    <span className="text-xs font-bold text-haven-ink hidden lg:block">{currentUser.firstName}</span>
                    <div className="relative">
                      <UserAvatar user={currentUser} className="h-9 w-9 border-2 border-white text-xs" />
                      {unreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-haven-red border-2 border-white rounded-full shadow-sm animate-pulse" />
                      )}
                    </div>
                  </button>

                  {isUserMenuOpen && (
                    <div className="absolute top-full right-0 mt-3 w-72 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-6rem)] overflow-y-auto bg-white rounded-[2rem] shadow-premium border border-gray-50 py-4 px-2 animate-fade-in-up z-50">
                      <div className="px-4 py-3 mb-2 border-b border-gray-50">
                        <p className="text-sm font-bold text-haven-ink">{currentUser.firstName} {currentUser.lastName}</p>
                        <p className="break-all text-[11px] text-gray-400">{currentUser.email}</p>
                      </div>
                      
                      <div className="space-y-1">
                        {isAdmin ? (<>
                          <Link
                            to="/admin/dashboard"
                            onClick={() => setIsUserMenuOpen(false)}
                            className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-haven-ink rounded-xl transition-colors"
                          >
                            <Shield size={18} /> {tr("Administration")} </Link>
                          <Link
                            to="/admin/governance"
                            onClick={() => setIsUserMenuOpen(false)}
                            className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-haven-ink rounded-xl transition-colors"
                          >
                            <UserRoundCog size={18} /> {tr("Gouvernance admin")} </Link>
                        </>) : (
                          <Link 
                            to={isOwnerMode ? "/owner/dashboard" : "/dashboard"}
                            onClick={() => setIsUserMenuOpen(false)}
                            className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-haven-ink rounded-xl transition-colors"
                          >
                            <LayoutDashboard size={18} /> {tr("Tableau de bord")} </Link>
                        )}
                        
                        {!isAdmin && (
                          <Link
                            to="/inbox"
                            onClick={() => setIsUserMenuOpen(false)}
                            className="flex items-center justify-between px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-haven-ink rounded-xl transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <MessageSquare size={18} />
                              <span>{tr("Messages")}</span>
                            </div>
                            {unreadCount > 0 && (
                              <span className="px-2 py-0.5 bg-haven-red text-white text-[11px] font-bold rounded-full">
                                {unreadCount}
                              </span>
                            )}
                          </Link>
                        )}

                        <Link 
                          to={`/profile/${currentUser.id}`}
                          onClick={() => setIsUserMenuOpen(false)}
                          className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-haven-ink rounded-xl transition-colors"
                        >
                          {isAdmin ? <Shield size={18} /> : <UserIcon size={18} />} {isAdmin ? tr("Mon espace") : tr("Mon profil")}
                        </Link>
                        {!isAdmin && (
                          <Link
                            to="/account"
                            onClick={() => setIsUserMenuOpen(false)}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-haven-ink rounded-xl transition-colors"
                          >
                            <Settings size={18} /> {tr("Mon compte")} </Link>
                        )}
                        {!isAdmin && (
                          <Link
                            to="/recommandations"
                            onClick={() => setIsUserMenuOpen(false)}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-haven-ink rounded-xl transition-colors"
                          >
                            <Gift size={18} /> {tr("Parrainage")} </Link>
                        )}
                      </div>

                      {!isAdmin && <button type="button" onClick={() => void handleRoleSwitch()} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-bold text-haven-ink"><ArrowRightLeft size={18} />{isOwnerMode ? tr("Passer en mode locataire") : tr("Passer en mode propriétaire")}</button>}
                      <div className="mt-2 pt-2 border-t border-gray-50">
                        <button 
                          onClick={handleLogout}
                          className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-bold text-haven-red hover:bg-red-50 rounded-xl transition-colors"
                        >
                          <LogOut size={18} /> {t('nav.logout')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* While the saved session is being restored, show nothing rather than a misleading « Connexion ». */}
            {!currentUser && !isLoading && (
              <div className="flex items-center gap-4">
                 <Link to="/login">
                   <Button variant="primary" size="md" className="px-4 md:px-6 gap-2">
                     {t('nav.login')} <ArrowRight size={16} aria-hidden="true" />
                   </Button>
                 </Link>
              </div>
            )}
          </nav>


        </div>
      </div>
    </header>
  );
};

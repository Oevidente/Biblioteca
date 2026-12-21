import { useState, FormEvent, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { useAuth } from "../contexts/AuthContext";
import { useLanguage } from "../contexts/LanguageContext";
import { formatCoverUrl } from "../utils/imageUtils";
import { X, Lock, Mail, User as UserIcon, KeyRound, CheckCircle2, AlertCircle, ShieldCheck, Eye, EyeOff, AtSign, Award, BookOpen, MessageSquare, Moon, ListPlus, Globe, Feather, ChevronRight, LogOut } from "lucide-react";
import { ACHIEVEMENTS, getUnlockedAchievements, unlockAchievement } from "../lib/achievements";
import { db, collection, query, where, getDocs, doc, updateDoc } from "../lib/firebase";
import { InkoraLogo } from "./InkoraLogo";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: "login" | "register" | "forgot" | "profile";
}

export function AuthModal({ isOpen, onClose, initialMode = "login" }: AuthModalProps) {
  const { user, profile, login, register, logout, changePassword, checkEmailExists, resetPasswordDirect } = useAuth();
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  
  const [profileTab, setProfileTab] = useState<"security" | "achievements">("achievements");
  const [unlockedBadges, setUnlockedBadges] = useState<string[]>([]);

  useEffect(() => {
    if (isOpen && initialMode === "profile") {
      onClose();
      navigate("/profile");
    }
  }, [isOpen, initialMode, navigate, onClose]);

  useEffect(() => {
    const checkAchievementsAndLoad = async () => {
      if (!user) return;
      
      // Get current achievements
      let unlocked = getUnlockedAchievements(user.uid);
      let changed = false;
      
      try {
        const storiesRef = collection(db, "stories");
        
        // 1. Check if they have a story with their authorUid
        const qUid = query(storiesRef, where("authorUid", "==", user.uid));
        const snapUid = await getDocs(qUid);
        let hasPublished = !snapUid.empty;
        
        // 2. Check if author name matches displayName or username (for manual input cases)
        if (!hasPublished && profile) {
          const namesToCheck: string[] = [];
          if (profile.displayName) namesToCheck.push(profile.displayName.trim());
          if (profile.username) {
            namesToCheck.push(profile.username.trim());
            namesToCheck.push(`@${profile.username.trim()}`);
          }
          
          if (namesToCheck.length > 0) {
            for (const nameToCheck of namesToCheck) {
              const qName = query(storiesRef, where("author", "==", nameToCheck));
              const snapName = await getDocs(qName);
              if (!snapName.empty) {
                hasPublished = true;
                
                // Backfill authorUid so they are permanently recognized in the future
                for (const docSnap of snapName.docs) {
                  try {
                    await updateDoc(doc(db, "stories", docSnap.id), { authorUid: user.uid });
                    console.log(`Successfully linked story ${docSnap.id} to user ${user.uid}`);
                  } catch (updateErr) {
                    console.warn(`Could not update authorUid for story ${docSnap.id}:`, updateErr);
                  }
                }
                break;
              }
            }
          }
        }
        
        // If we found any story, unlock the achievement!
        if (hasPublished) {
          if (!unlocked.includes("published_author")) {
            unlockAchievement("published_author", user.uid);
            changed = true;
          }
        }
      } catch (err) {
        console.error("Error checking achievements:", err);
      }
      
      setUnlockedBadges(getUnlockedAchievements(user.uid));
    };

    if (isOpen && user) {
      checkAchievementsAndLoad();
    }
  }, [isOpen, user, profile]);
  
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "changePassword">(
    user ? "changePassword" : initialMode === "profile" ? "login" : initialMode
  );

  // Sync mode whenever modal opens with an explicit initialMode
  useEffect(() => {
    if (!isOpen) return;
    if (user) {
      setMode("changePassword");
    } else if (initialMode !== "profile") {
      setMode(initialMode);
    }
    setErrorMessage("");
    setSuccessMessage("");
  }, [isOpen, initialMode, user]);

  // Forgot password flow steps: 1 = Enter Email, 2 = Enter New Password, 3 = Success
  const [forgotStep, setForgotStep] = useState<1 | 2 | 3>(1);

  // Forms state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [requestedRole, setRequestedRole] = useState<"user" | "author">("user");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Status
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Keyboard & visualViewport protection + focus restoration
  const [viewportBox, setViewportBox] = useState<{
    height: number | null;
    offsetTop: number;
  }>({ height: null, offsetTop: 0 });
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const updateViewport = () => {
      if (typeof window === "undefined" || !window.visualViewport) {
        setViewportBox({ height: null, offsetTop: 0 });
        return;
      }
      setViewportBox({
        height: window.visualViewport.height,
        offsetTop: window.visualViewport.offsetTop,
      });
    };

    updateViewport();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", updateViewport);
    vv?.addEventListener("scroll", updateViewport);

    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.focus({ preventScroll: true });
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      vv?.removeEventListener("resize", updateViewport);
      vv?.removeEventListener("scroll", updateViewport);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen, onClose]);

  const resetForm = () => {
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setName("");
    setUsername("");
    setRequestedRole("user");
    setCurrentPassword("");
    setNewPassword("");
    setErrorMessage("");
    setSuccessMessage("");
    setForgotStep(1);
  };

  const switchMode = (newMode: "login" | "register" | "forgot" | "changePassword") => {
    setMode(newMode);
    resetForm();
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);

    const res = await login(email, password);
    setIsSubmitting(false);

    if (res.success) {
      resetForm();
      onClose();
    } else {
      setErrorMessage(res.error || "E-mail ou senha são inválidos.");
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    if (password !== confirmPassword) {
      setErrorMessage(t("passwordMismatch"));
      return;
    }

    setIsSubmitting(true);
    const res = await register(email, password, name, username, requestedRole);
    setIsSubmitting(false);

    if (res.success) {
      resetForm();
      onClose();
    } else {
      setErrorMessage(res.error || t("errorLabel"));
    }
  };

  const handleVerifyEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);

    const res = await checkEmailExists(email);
    setIsSubmitting(false);

    if (res.success) {
      setForgotStep(2);
    } else {
      setErrorMessage(res.error || "E-mail não encontrado no sistema.");
    }
  };

  const handleResetPasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    if (newPassword !== confirmPassword) {
      setErrorMessage(t("passwordMismatch"));
      return;
    }

    if (newPassword.length < 6) {
      setErrorMessage(t("passwordMinLength"));
      return;
    }

    setIsSubmitting(true);
    const res = await resetPasswordDirect(email, newPassword);
    setIsSubmitting(false);

    if (res.success) {
      setForgotStep(3);
    } else {
      setErrorMessage(res.error || t("errorLabel"));
    }
  };

  const handleChangePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    if (!currentPassword || !newPassword) {
      setErrorMessage(t("fillAllFields"));
      return;
    }

    if (newPassword.length < 6) {
      setErrorMessage(t("passwordMinLength"));
      return;
    }

    setIsSubmitting(true);
    const res = await changePassword(currentPassword, newPassword);
    setIsSubmitting(false);

    if (res.success) {
      setSuccessMessage(t("passwordChangedSuccess"));
      setCurrentPassword("");
      setNewPassword("");
    } else {
      setErrorMessage(res.error || t("errorLabel"));
    }
  };

  const feedbackBanner = (
    <>
      {errorMessage && (
        <div
          role="alert"
          aria-live="assertive"
          className="p-3 bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 rounded-xl text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          aria-live="polite"
          className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-xl text-xs flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{successMessage}</span>
        </div>
      )}
    </>
  );

  const avatarUrl = profile?.photoURL ? formatCoverUrl(profile.photoURL) : "";

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="auth-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          style={
            viewportBox.height
              ? {
                  top: `${viewportBox.offsetTop}px`,
                  height: `${viewportBox.height}px`,
                  bottom: "auto",
                }
              : undefined
          }
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.98 }}
            transition={{
              type: "spring",
              stiffness: 360,
              damping: 32,
              mass: 0.85,
            }}
            style={{
              maxHeight: viewportBox.height
                ? `${Math.max(280, viewportBox.height - 24)}px`
                : "calc(100dvh - 1.5rem)",
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl p-5 sm:p-7 pb-[max(1.25rem,env(safe-area-inset-bottom))] relative my-auto overflow-y-auto overscroll-contain paper-card focus:outline-none"
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="absolute top-3.5 right-3.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-opacity duration-200 opacity-75 hover:opacity-100 paper-btn-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" strokeWidth={1.75} />
            </button>

            {/* LOGGED IN USER VIEW */}
            {user ? (
              <div className="space-y-5">
                {/* X-style compact profile header */}
                <div className="flex items-center gap-3.5 pr-12">
                  <div className="w-14 h-14 rounded-full overflow-hidden flex items-center justify-center font-serif font-bold text-xl shrink-0 paper-btn-dark">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={profile?.displayName || profile?.username || "Avatar"}
                        width={56}
                        height={56}
                        loading="eager"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>
                        {(profile?.displayName || profile?.username || user.email || "U")[0].toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 text-left">
                    <h2 id="auth-modal-title" className="font-serif font-bold text-xl tracking-tight truncate">
                      {profile?.displayName || (profile?.username ? `@${profile.username}` : t("myProfile"))}
                    </h2>
                    {profile?.username && (
                      <p className="text-xs font-mono opacity-65 truncate">@{profile.username}</p>
                    )}
                    <p className="text-[11px] opacity-55 font-mono truncate mt-0.5">{user.email}</p>
                  </div>
                </div>

                {/* Monochromatic Segmented Switcher */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#1A1A1A]/[0.04] dark:bg-white/[0.04] border border-[#1A1A1A]/10 dark:border-white/10">
                  <button
                    type="button"
                    aria-pressed={profileTab === "achievements"}
                    onClick={() => setProfileTab("achievements")}
                    className={`min-h-[44px] px-3 rounded-xl text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 ${
                      profileTab === "achievements"
                        ? "paper-btn-dark opacity-100 shadow-sm"
                        : "opacity-65 hover:opacity-100"
                    }`}
                  >
                    <Award className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>{t("achievements")}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={profileTab === "security"}
                    onClick={() => setProfileTab("security")}
                    className={`min-h-[44px] px-3 rounded-xl text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 ${
                      profileTab === "security"
                        ? "paper-btn-dark opacity-100 shadow-sm"
                        : "opacity-65 hover:opacity-100"
                    }`}
                  >
                    <KeyRound className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>{t("changePassword")}</span>
                  </button>
                </div>

                <AnimatePresence mode="wait">
                  {profileTab === "achievements" ? (
                    <motion.div
                      key="auth-tab-achievements"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-3"
                    >
                      <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider opacity-70">
                        <span>{t("badges")} ({unlockedBadges.length}/{ACHIEVEMENTS.length})</span>
                        <span>{Math.round((unlockedBadges.length / ACHIEVEMENTS.length) * 100)}%</span>
                      </div>

                      <div className="rounded-2xl border border-[#1A1A1A]/10 dark:border-white/10 bg-[#1A1A1A]/[0.02] dark:bg-white/[0.02] divide-y divide-[#1A1A1A]/10 dark:divide-white/10 max-h-[280px] overflow-y-auto custom-scrollbar overscroll-contain">
                        {ACHIEVEMENTS.map((a) => {
                          const isUnlocked = unlockedBadges.includes(a.id);
                          const renderIcon = () => {
                            if (a.icon === "BookOpen") return <BookOpen className="w-4 h-4" strokeWidth={1.75} />;
                            if (a.icon === "Award") return <Award className="w-4 h-4" strokeWidth={1.75} />;
                            if (a.icon === "MessageSquare") return <MessageSquare className="w-4 h-4" strokeWidth={1.75} />;
                            if (a.icon === "Moon") return <Moon className="w-4 h-4" strokeWidth={1.75} />;
                            if (a.icon === "ListPlus") return <ListPlus className="w-4 h-4" strokeWidth={1.75} />;
                            if (a.icon === "Globe") return <Globe className="w-4 h-4" strokeWidth={1.75} />;
                            if (a.icon === "Feather") return <Feather className="w-4 h-4" strokeWidth={1.75} />;
                            return <Award className="w-4 h-4" strokeWidth={1.75} />;
                          };

                          return (
                            <div
                              key={a.id}
                              className={`p-3.5 flex items-center gap-3 transition-colors ${
                                isUnlocked ? "text-[#1A1A1A] dark:text-[#F5F5F0]" : "opacity-45 grayscale"
                              }`}
                            >
                              <div
                                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                  isUnlocked ? "paper-btn-dark" : "paper-btn-light"
                                }`}
                              >
                                {renderIcon()}
                              </div>
                              <div className="flex-1 min-w-0">
                                <h4 className="font-bold text-xs flex items-center justify-between gap-2">
                                  <span className="truncate">{a.title[language] || a.title.pt}</span>
                                  {isUnlocked && (
                                    <span className="text-[9px] bg-[#1A1A1A]/10 dark:bg-white/15 px-2 py-0.5 rounded-full uppercase tracking-wider font-bold shrink-0">
                                      OK
                                    </span>
                                  )}
                                </h4>
                                <p className="text-[11px] opacity-70 line-clamp-1 leading-tight mt-0.5">
                                  {a.description[language] || a.description.pt}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  ) : (
                    <motion.form
                      key="auth-tab-security"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      onSubmit={handleChangePasswordSubmit}
                      className="space-y-4"
                    >
                      <div className="rounded-2xl border border-[#1A1A1A]/10 dark:border-white/10 bg-[#1A1A1A]/[0.02] dark:bg-white/[0.02] divide-y divide-[#1A1A1A]/10 dark:divide-white/10 overflow-hidden">
                        <div className="p-3.5 space-y-1.5">
                          <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t("currentPassword")}
                          </label>
                          <div className="relative">
                            <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                            <input
                              type={showPassword ? "text" : "password"}
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="w-full min-h-[44px] pl-9 pr-12 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                              placeholder={t("currentPasswordPlaceholder")}
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              aria-pressed={showPassword}
                              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                              className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg opacity-55 hover:opacity-100 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
                            </button>
                          </div>
                        </div>

                        <div className="p-3.5 space-y-1.5">
                          <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t("newPassword")}
                          </label>
                          <div className="relative">
                            <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                            <input
                              type={showPassword ? "text" : "password"}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="w-full min-h-[44px] pl-9 pr-4 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                              placeholder={t("newPasswordPlaceholder")}
                              required
                            />
                          </div>
                          <p className="text-[10px] opacity-50">{t("passwordStrengthTip")}</p>
                        </div>
                      </div>

                      {feedbackBanner}

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full min-h-[48px] py-3.5 rounded-full text-[10px] uppercase font-bold tracking-widest disabled:opacity-50 paper-btn-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                      >
                        {isSubmitting ? t("updating") : t("saveNewPassword")}
                      </button>
                    </motion.form>
                  )}
                </AnimatePresence>

                <div className="rounded-2xl border border-[#1A1A1A]/10 dark:border-white/10 bg-[#1A1A1A]/[0.02] dark:bg-white/[0.02] overflow-hidden">
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      onClose();
                    }}
                    className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400 hover:bg-red-500/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      <span>{t("logout")}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 opacity-60 shrink-0" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            ) : (
              /* NOT LOGGED IN VIEWS */
              <div className="space-y-5">
                <div className="text-center pt-1">
                  <div className="mb-3 flex justify-center">
                    <InkoraLogo
                      variant="vertical"
                      tone="light"
                      shaded={false}
                      symbolClassName="w-11 h-11"
                      wordmarkClassName="h-5 w-auto"
                      className="hidden dark:inline-flex"
                      alt="Inkora"
                    />
                    <InkoraLogo
                      variant="vertical"
                      tone="dark"
                      shaded={false}
                      symbolClassName="w-11 h-11"
                      wordmarkClassName="h-5 w-auto"
                      className="inline-flex dark:hidden"
                      alt="Inkora"
                    />
                  </div>
                  <h2 id="auth-modal-title" className="font-serif font-bold text-2xl tracking-tight">
                    {mode === "login" && t("enterLibrary")}
                    {mode === "register" && t("createAccount")}
                    {mode === "forgot" && t("recoverPassword")}
                  </h2>
                  <p className="text-xs opacity-60 mt-1">
                    {mode === "login" && t("accessFavorites")}
                    {mode === "register" && t("signupToSave")}
                    {mode === "forgot" && t("forgotPasswordInstructions")}
                  </p>
                </div>

                <AnimatePresence mode="wait">
                  {/* LOGIN FORM */}
                  {mode === "login" && (
                    <motion.form
                      key="auth-mode-login"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      onSubmit={handleLoginSubmit}
                      className="space-y-4"
                    >
                      <div className="rounded-2xl border border-[#1A1A1A]/10 dark:border-white/10 bg-[#1A1A1A]/[0.02] dark:bg-white/[0.02] divide-y divide-[#1A1A1A]/10 dark:divide-white/10 overflow-hidden">
                        <div className="p-3.5 space-y-1.5">
                          <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t("emailOrUsername", "E-mail ou Usuário")}
                          </label>
                          <div className="relative">
                            <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                            <input
                              type="text"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="w-full min-h-[44px] pl-9 pr-4 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                              placeholder="seu@email.com ou usuario"
                              required
                            />
                          </div>
                        </div>

                        <div className="p-3.5 space-y-1.5">
                          <div className="flex justify-between items-center gap-2">
                            <label className="text-[10px] uppercase font-bold tracking-widest opacity-60">
                              {t("password")}
                            </label>
                            <button
                              type="button"
                              onClick={() => switchMode("forgot")}
                              className="min-h-[44px] inline-flex items-center px-1.5 text-[10px] font-bold uppercase tracking-wider opacity-65 hover:opacity-100 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                            >
                              {t("forgotPasswordLink")}
                            </button>
                          </div>
                          <div className="relative">
                            <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                            <input
                              type={showPassword ? "text" : "password"}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="w-full min-h-[44px] pl-9 pr-12 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                              placeholder="Sua senha"
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              aria-pressed={showPassword}
                              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                              className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg opacity-55 hover:opacity-100 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
                            </button>
                          </div>
                        </div>
                      </div>

                      {feedbackBanner}

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full min-h-[48px] py-3.5 rounded-full text-[10px] uppercase font-bold tracking-widest disabled:opacity-50 paper-btn-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                      >
                        {isSubmitting ? t("entering") : t("login")}
                      </button>

                      <div className="text-center pt-1">
                        <p className="text-xs opacity-60">
                          {t("dontHaveAccount")}{" "}
                          <button
                            type="button"
                            onClick={() => switchMode("register")}
                            className="inline-flex items-center min-h-[44px] px-1 font-bold underline text-[#1A1A1A] dark:text-[#F5F5F0] hover:opacity-80 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                          >
                            {t("register")}
                          </button>
                        </p>
                      </div>
                    </motion.form>
                  )}

                  {/* REGISTER FORM */}
                  {mode === "register" && (
                    <motion.form
                      key="auth-mode-register"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      onSubmit={handleRegisterSubmit}
                      className="space-y-4"
                    >
                      <div className="rounded-2xl border border-[#1A1A1A]/10 dark:border-white/10 bg-[#1A1A1A]/[0.02] dark:bg-white/[0.02] divide-y divide-[#1A1A1A]/10 dark:divide-white/10 overflow-hidden">
                        <div className="p-3.5 space-y-1.5">
                          <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t("nameLabel")}
                          </label>
                          <div className="relative">
                            <UserIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                            <input
                              type="text"
                              value={name}
                              onChange={(e) => setName(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="w-full min-h-[44px] pl-9 pr-4 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                              placeholder={t("namePlaceholder")}
                            />
                          </div>
                        </div>

                        <div className="p-3.5 space-y-1.5">
                          <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t("usernameLabel", "Nome de Usuário (@)")}
                          </label>
                          <div className="relative">
                            <AtSign className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                            <input
                              type="text"
                              value={username}
                              onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="w-full min-h-[44px] pl-9 pr-4 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                              placeholder={t("usernamePlaceholder", "seu_usuario")}
                              required
                            />
                          </div>
                        </div>

                        <div className="p-3.5 space-y-1.5">
                          <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t("email")}
                          </label>
                          <div className="relative">
                            <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                            <input
                              type="email"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="w-full min-h-[44px] pl-9 pr-4 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                              placeholder="seu@email.com"
                              required
                            />
                          </div>
                        </div>

                        <div className="p-3.5 space-y-2">
                          <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t("accountType")}
                          </label>
                          <div className="grid grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              aria-pressed={requestedRole === "user"}
                              onClick={() => setRequestedRole("user")}
                              className={`min-h-[44px] py-2 px-3 text-[11px] font-bold rounded-xl transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 ${
                                requestedRole === "user"
                                  ? "paper-btn-dark"
                                  : "opacity-65 hover:opacity-100 paper-btn-light"
                              }`}
                            >
                              {t("readerRole")}
                            </button>
                            <button
                              type="button"
                              aria-pressed={requestedRole === "author"}
                              onClick={() => setRequestedRole("author")}
                              className={`min-h-[44px] py-2 px-3 text-[11px] font-bold rounded-xl transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 ${
                                requestedRole === "author"
                                  ? "paper-btn-dark"
                                  : "opacity-65 hover:opacity-100 paper-btn-light"
                              }`}
                            >
                              {t("authorRole")}
                            </button>
                          </div>
                        </div>

                        <div className="p-3.5 space-y-1.5">
                          <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t("password")}
                          </label>
                          <div className="relative">
                            <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                            <input
                              type={showPassword ? "text" : "password"}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="w-full min-h-[44px] pl-9 pr-12 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                              placeholder={t("newPasswordPlaceholder")}
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              aria-pressed={showPassword}
                              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                              className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg opacity-55 hover:opacity-100 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
                            </button>
                          </div>
                        </div>

                        <div className="p-3.5 space-y-1.5">
                          <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t("confirmPassword")}
                          </label>
                          <div className="relative">
                            <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                            <input
                              type={showPassword ? "text" : "password"}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                              className="w-full min-h-[44px] pl-9 pr-4 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                              placeholder={t("confirmPasswordPlaceholder")}
                              required
                            />
                          </div>
                          <p className="text-[10px] opacity-50">{t("passwordGuideline")}</p>
                        </div>
                      </div>

                      {feedbackBanner}

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full min-h-[48px] py-3.5 rounded-full text-[10px] uppercase font-bold tracking-widest disabled:opacity-50 paper-btn-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                      >
                        {isSubmitting ? t("creatingAccount") : t("createAccount")}
                      </button>

                      <div className="text-center pt-1">
                        <p className="text-xs opacity-60">
                          {t("alreadyHaveAccount")}{" "}
                          <button
                            type="button"
                            onClick={() => switchMode("login")}
                            className="inline-flex items-center min-h-[44px] px-1 font-bold underline text-[#1A1A1A] dark:text-[#F5F5F0] hover:opacity-80 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                          >
                            {t("login")}
                          </button>
                        </p>
                      </div>
                    </motion.form>
                  )}

                  {/* FORGOT PASSWORD FORM (IN-APP RESET WITHOUT EMAIL) */}
                  {mode === "forgot" && (
                    <motion.div
                      key="auth-mode-forgot"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    >
                      {forgotStep === 1 && (
                        <form onSubmit={handleVerifyEmailSubmit} className="space-y-4">
                          <div className="rounded-2xl border border-[#1A1A1A]/10 dark:border-white/10 bg-[#1A1A1A]/[0.02] dark:bg-white/[0.02] p-3.5 space-y-1.5">
                            <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                              {t("email")}
                            </label>
                            <div className="relative">
                              <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                              <input
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                                className="w-full min-h-[44px] pl-9 pr-4 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                                placeholder="seu@email.com"
                                required
                              />
                            </div>
                            <p className="text-[10px] opacity-50 leading-relaxed">
                              {t("forgotPasswordStep1Instructions")}
                            </p>
                          </div>

                          {feedbackBanner}

                          <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full min-h-[48px] py-3.5 rounded-full text-[10px] uppercase font-bold tracking-widest disabled:opacity-50 paper-btn-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                          >
                            {isSubmitting ? t("checking") : t("continueReading")}
                          </button>

                          <div className="text-center pt-1">
                            <button
                              type="button"
                              onClick={() => switchMode("login")}
                              className="min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-bold uppercase tracking-wider opacity-65 hover:opacity-100 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                            >
                              {t("forgotStep3Button")}
                            </button>
                          </div>
                        </form>
                      )}

                      {forgotStep === 2 && (
                        <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                          <div className="p-3.5 rounded-2xl border border-[#1A1A1A]/10 dark:border-white/10 bg-[#1A1A1A]/[0.02] dark:bg-white/[0.02] text-xs space-y-1">
                            <p className="font-bold flex items-center gap-1.5 text-[#1A1A1A] dark:text-[#F5F5F0]">
                              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} /> {t("passwordGuidelineStrengthTitle")}
                            </p>
                            <p className="opacity-70 leading-relaxed text-[11px]">
                              {t("passwordGuidelineStrength")}
                            </p>
                          </div>

                          <div className="rounded-2xl border border-[#1A1A1A]/10 dark:border-white/10 bg-[#1A1A1A]/[0.02] dark:bg-white/[0.02] divide-y divide-[#1A1A1A]/10 dark:divide-white/10 overflow-hidden">
                            <div className="p-3.5 space-y-1.5">
                              <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                                {t("newPassword")}
                              </label>
                              <div className="relative">
                                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                                <input
                                  type={showPassword ? "text" : "password"}
                                  value={newPassword}
                                  onChange={(e) => setNewPassword(e.target.value)}
                                  onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                                  className="w-full min-h-[44px] pl-9 pr-12 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                                  placeholder={t("newPasswordPlaceholder")}
                                  required
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowPassword(!showPassword)}
                                  aria-pressed={showPassword}
                                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg opacity-55 hover:opacity-100 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                                >
                                  {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
                                </button>
                              </div>
                            </div>

                            <div className="p-3.5 space-y-1.5">
                              <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                                {t("confirmPassword")}
                              </label>
                              <div className="relative">
                                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40" strokeWidth={1.75} />
                                <input
                                  type={showPassword ? "text" : "password"}
                                  value={confirmPassword}
                                  onChange={(e) => setConfirmPassword(e.target.value)}
                                  onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                                  className="w-full min-h-[44px] pl-9 pr-4 py-2.5 text-xs rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 paper-card"
                                  placeholder={t("confirmPasswordPlaceholder")}
                                  required
                                />
                              </div>
                            </div>
                          </div>

                          {feedbackBanner}

                          <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full min-h-[48px] py-3.5 rounded-full text-[10px] uppercase font-bold tracking-widest disabled:opacity-50 paper-btn-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                          >
                            {isSubmitting ? t("saving") : t("saveNewPassword")}
                          </button>

                          <div className="text-center pt-1">
                            <button
                              type="button"
                              onClick={() => setForgotStep(1)}
                              className="min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-bold uppercase tracking-wider opacity-65 hover:opacity-100 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                            >
                              {t("cancel")}
                            </button>
                          </div>
                        </form>
                      )}

                      {forgotStep === 3 && (
                        <div className="text-center space-y-4 py-2">
                          <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-full mx-auto flex items-center justify-center">
                            <CheckCircle2 className="w-6 h-6" strokeWidth={1.75} />
                          </div>
                          <div>
                            <h3 className="font-bold text-base text-[#1A1A1A] dark:text-[#F5F5F0]">{t("forgotStep3Title")}</h3>
                            <p className="text-xs opacity-70 mt-1 leading-relaxed">
                              {t("forgotStep3Success")}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setMode("login");
                              setPassword("");
                            }}
                            className="w-full min-h-[48px] py-3.5 rounded-full text-[10px] uppercase font-bold tracking-widest paper-btn-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                          >
                            {t("forgotStep3Button")}
                          </button>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

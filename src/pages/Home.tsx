import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookCoverImage } from '../components/BookCoverImage';
import { getStoryLink } from '../utils/urlUtils';
import { TranslatedText } from '../components/TranslatedText';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  db,
  collection,
  query,
  orderBy,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  getDocs,
  deleteDoc,
  writeBatch,
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  isFirestoreDailyWriteQuotaError,
} from '../lib/firebase';
import {
  BookOpen,
  Search,
  Heart,
  Clock,
  Library,
  Star,
  ListPlus,
  Download,
  Calendar,
  Plus,
  Trash2,
  Feather,
} from 'lucide-react';
import { useAuth, ADMIN_EMAIL } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { getCanonicalTag, getLocalizedTag } from '../lib/tagger';
import {
  getAllOfflineStories,
  OfflineStory,
  removeOfflineStory,
} from '../lib/offlineStorage';
import {
  fetchPublicPlaylists,
  fetchUserPlaylists,
  ReadingList,
  createOrUpdatePlaylist,
  deletePlaylist,
  toggleStoryInPlaylist,
} from '../lib/playlists';
import { unlockAchievement } from '../lib/achievements';
import { Check, FolderPlus, X } from 'lucide-react';
import { logUserActivity } from '../lib/social';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Story {
  id: string;
  title: string;
  author?: string;
  coverImage: string;
  tags: string[];
  rating?: number;
  ratingsCount?: number;
  wordCount?: number;
  totalPages?: number;
  createdAt?: any;
  publicationDate?: string;
  scheduledReleaseAt?: string;
  authorUid?: string;
  isDraft?: boolean;
}

interface HistoryItem {
  id: string;
  title: string;
  coverImage?: string;
  page: number;
  totalPages: number;
  timestamp: string;
}

export function Home() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { t, language } = useLanguage();
  const heroSlogan: Record<string, string> = {
    pt: 'Leia. Escreva. Pertença.',
    en: 'Read. Write. Belong.',
    es: 'Lee. Escribe. Pertenece.',
    id: 'Baca. Menulis. Menjadi bagian.',
    zh: '阅读。写作。归属。',
  };

  const readingStatusCopy: Record<
    string,
    {
      inProgressLabel: string;
      continueCta: string;
      recentReadings: string;
      emptyTitle: string;
      emptyDesc: string;
      exploreCta: string;
      lastReadOn: string;
      completedLabel: string;
      progressLabel: string;
    }
  > = {
    pt: {
      inProgressLabel: 'Leitura em andamento',
      continueCta: 'Continuar lendo',
      recentReadings: 'Recentes de leitura',
      emptyTitle: 'Nenhuma leitura em andamento',
      emptyDesc:
        'Explore o acervo para começar uma história e acompanhar seu progresso aqui.',
      exploreCta: 'Explorar acervo',
      lastReadOn: 'Última leitura',
      completedLabel: 'Concluída',
      progressLabel: 'Progresso de leitura',
    },
    en: {
      inProgressLabel: 'Currently reading',
      continueCta: 'Continue reading',
      recentReadings: 'Recent reads',
      emptyTitle: 'No reading in progress',
      emptyDesc:
        'Explore the collection to start a story and track your progress here.',
      exploreCta: 'Explore collection',
      lastReadOn: 'Last read',
      completedLabel: 'Completed',
      progressLabel: 'Reading progress',
    },
    es: {
      inProgressLabel: 'Lectura en curso',
      continueCta: 'Continuar leyendo',
      recentReadings: 'Lecturas recientes',
      emptyTitle: 'Ninguna lectura en curso',
      emptyDesc:
        'Explora el acervo para comenzar una historia y seguir tu progreso aquí.',
      exploreCta: 'Explorar acervo',
      lastReadOn: 'Última lectura',
      completedLabel: 'Completada',
      progressLabel: 'Progreso de lectura',
    },
    id: {
      inProgressLabel: 'Sedang dibaca',
      continueCta: 'Lanjut membaca',
      recentReadings: 'Bacaan terbaru',
      emptyTitle: 'Belum ada bacaan berjalan',
      emptyDesc:
        'Jelajahi koleksi untuk memulai cerita dan memantau progres Anda di sini.',
      exploreCta: 'Jelajahi koleksi',
      lastReadOn: 'Terakhir dibaca',
      completedLabel: 'Selesai',
      progressLabel: 'Progres membaca',
    },
    zh: {
      inProgressLabel: '正在阅读',
      continueCta: '继续阅读',
      recentReadings: '最近阅读',
      emptyTitle: '暂无进行中的阅读',
      emptyDesc: '浏览馆藏开始阅读故事，并在此跟踪进度。',
      exploreCta: '浏览馆藏',
      lastReadOn: '上次阅读',
      completedLabel: '已读完',
      progressLabel: '阅读进度',
    },
  };
  const statusText = readingStatusCopy[language] || readingStatusCopy.pt;

  const [stories, setStories] = useState<Story[]>(() => {
    try {
      const cached = localStorage.getItem('inkora_cached_stories');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  const [loading, setLoading] = useState(() => stories.length === 0);
  const [activeTab, setActiveTab] = useState<
    'library' | 'history' | 'favorites' | 'playlists' | 'offline'
  >('library');
  const [isNavCompact, setIsNavCompact] = useState(false);
  const lastScrollYRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const scrollEndTimerRef = useRef<number | null>(null);
  const topSearchInputRef = useRef<HTMLInputElement | null>(null);

  // Filters and search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'recent' | 'popular'>('popular');

  const [favorites, setFavorites] = useState<string[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [offlineStories, setOfflineStories] = useState<OfflineStory[]>([]);
  const [playlists, setPlaylists] = useState<ReadingList[]>([]);
  const [playlistFilter, setPlaylistFilter] = useState<'mine' | 'public'>(
    'mine',
  );

  // Playlist Modal State
  const [showCreatePlaylistModal, setShowCreatePlaylistModal] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [newPlaylistPublic, setNewPlaylistPublic] = useState(true);

  // Detailed Playlist View/Edit Modal State
  const [selectedPlaylistForDetail, setSelectedPlaylistForDetail] =
    useState<ReadingList | null>(null);
  const [showAddStoriesToPlaylistModal, setShowAddStoriesToPlaylistModal] =
    useState(false);
  const [playlistPickerSearch, setPlaylistPickerSearch] = useState('');

  // Story Card -> Playlist Selector Modal State
  const [storyForPlaylistModal, setStoryForPlaylistModal] =
    useState<Story | null>(null);

  // Confirm Modal State
  const [confirmModalConfig, setConfirmModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  useEffect(() => {
    const hasOpenModal =
      showCreatePlaylistModal ||
      Boolean(selectedPlaylistForDetail) ||
      showAddStoriesToPlaylistModal ||
      Boolean(storyForPlaylistModal);

    if (!hasOpenModal) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || confirmModalConfig.isOpen) return;
      if (showAddStoriesToPlaylistModal) {
        setShowAddStoriesToPlaylistModal(false);
        return;
      }
      if (storyForPlaylistModal) {
        setStoryForPlaylistModal(null);
        return;
      }
      if (selectedPlaylistForDetail) {
        setSelectedPlaylistForDetail(null);
        return;
      }
      if (showCreatePlaylistModal) {
        setShowCreatePlaylistModal(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    showCreatePlaylistModal,
    selectedPlaylistForDetail,
    showAddStoriesToPlaylistModal,
    storyForPlaylistModal,
    confirmModalConfig.isOpen,
  ]);

  // Mobile floating pill morph: compact on scroll down, expand on scroll up / top / bottom stop
  useEffect(() => {
    const mobileQuery = window.matchMedia('(max-width: 767px)');
    lastScrollYRef.current = window.scrollY;

    const evaluateScroll = () => {
      scrollRafRef.current = null;
      if (!mobileQuery.matches) {
        setIsNavCompact((prev) => (prev ? false : prev));
        return;
      }

      const currentY = window.scrollY;
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      const isAtTop = currentY <= 48;
      const isAtBottom = maxScroll > 0 && currentY >= maxScroll - 80;
      const delta = currentY - lastScrollYRef.current;

      if (isAtTop || isAtBottom) {
        setIsNavCompact((prev) => (prev ? false : prev));
      } else if (delta > 10 && currentY > 80) {
        setIsNavCompact((prev) => (prev ? prev : true));
      } else if (delta < -10) {
        setIsNavCompact((prev) => (prev ? false : prev));
      }

      if (Math.abs(delta) > 4 || isAtTop || isAtBottom) {
        lastScrollYRef.current = currentY;
      }

      if (scrollEndTimerRef.current !== null) {
        window.clearTimeout(scrollEndTimerRef.current);
      }
      scrollEndTimerRef.current = window.setTimeout(() => {
        const settledY = window.scrollY;
        const settledMax = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight,
        );
        if (settledMax > 0 && settledY >= settledMax - 80) {
          setIsNavCompact((prev) => (prev ? false : prev));
        }
      }, 180);
    };

    const handleScroll = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = window.requestAnimationFrame(evaluateScroll);
    };

    const handleMediaChange = () => {
      if (!mobileQuery.matches) {
        setIsNavCompact(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    mobileQuery.addEventListener('change', handleMediaChange);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      mobileQuery.removeEventListener('change', handleMediaChange);
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      if (scrollEndTimerRef.current !== null) {
        window.clearTimeout(scrollEndTimerRef.current);
        scrollEndTimerRef.current = null;
      }
    };
  }, []);

  const handleSelectTab = (
    tab: 'library' | 'history' | 'favorites' | 'playlists' | 'offline',
  ) => {
    setActiveTab(tab);
    setIsNavCompact(false);
  };

  // Load offline stories
  const loadOfflineData = async () => {
    if (!user) {
      setOfflineStories([]);
      return;
    }
    try {
      const list = await getAllOfflineStories();
      setOfflineStories(list);
    } catch (e) {
      console.error('Error loading offline stories:', e);
    }
  };

  // Load playlists
  const loadPlaylistsData = async () => {
    try {
      if (playlistFilter === 'mine') {
        if (!user) {
          setPlaylists([]);
          return;
        }
        const myLists = await fetchUserPlaylists(user.uid);
        setPlaylists(myLists);
      } else {
        const publicLists = await fetchPublicPlaylists();
        setPlaylists(publicLists);
      }
    } catch (e) {
      console.error('Error loading playlists:', e);
    }
  };

  useEffect(() => {
    loadOfflineData();
  }, [user]);

  useEffect(() => {
    if (activeTab !== 'playlists' && !storyForPlaylistModal) return;
    loadPlaylistsData();
  }, [playlistFilter, user, activeTab, storyForPlaylistModal]);

  // Load stories real-time from Firestore
  useEffect(() => {
    const q = query(collection(db, 'stories'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const loaded: Story[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.isDraft) {
            // Do not display draft stories on public home catalog
            return;
          }
          loaded.push({
            id: docSnap.id,
            title: data.title,
            author: data.author,
            coverImage: data.coverImage,
            tags: data.tags || [],
            rating: data.rating || 0,
            ratingsCount: data.ratingsCount || 0,
            wordCount: data.wordCount,
            totalPages: data.totalPages,
            createdAt: data.createdAt,
            publicationDate: data.publicationDate || '',
            scheduledReleaseAt: data.scheduledReleaseAt || '',
            authorUid: data.authorUid,
            isDraft: data.isDraft || false,
          });
        });
        setStories(loaded);
        setLoading(false);
        try {
          localStorage.setItem('inkora_cached_stories', JSON.stringify(loaded));
        } catch (e) {
          console.error('Cache save error', e);
        }
      },
      (err) => {
        console.error('Failed to load stories', err);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, []);

  // Sync user favorites from AuthContext profile (avoids duplicate users/{uid} read)
  useEffect(() => {
    if (!user) {
      setFavorites([]);
      return;
    }

    if (profile?.uid === user.uid && Array.isArray(profile.favorites)) {
      setFavorites(profile.favorites);
      try {
        localStorage.setItem(
          `favorites_${user.uid}`,
          JSON.stringify(profile.favorites),
        );
      } catch (e) {}
      return;
    }

    try {
      const cachedFavs = localStorage.getItem(`favorites_${user.uid}`);
      if (cachedFavs) setFavorites(JSON.parse(cachedFavs));
    } catch (e) {}
  }, [user, profile?.uid, profile?.favorites]);

  // Load user specific reading history once per user session
  useEffect(() => {
    let cancelled = false;

    async function loadReadingHistory() {
      if (user) {
        // Hydrate immediately from existing local cache so returning to Home shows real progress without flash
        try {
          const cachedHist = localStorage.getItem(`reading_history_${user.uid}`);
          if (cachedHist && !cancelled) {
            const parsed = JSON.parse(cachedHist);
            if (Array.isArray(parsed)) setHistory(parsed);
          }
        } catch (e) {}

        try {
          const progSnap = await getDocs(
            collection(db, `users/${user.uid}/progress`),
          );
          if (cancelled) return;

          const firestoreHistory: HistoryItem[] = [];
          progSnap.forEach((docSnap) => {
            const data = docSnap.data();
            firestoreHistory.push({
              id: docSnap.id,
              title: data.storyTitle || 'História',
              coverImage: data.coverImage || '',
              page: data.page || 0,
              totalPages: data.totalPages || 1,
              timestamp: data.updatedAt || new Date().toISOString(),
            });
          });

          if (firestoreHistory.length > 0) {
            firestoreHistory.sort(
              (a, b) =>
                new Date(b.timestamp).getTime() -
                new Date(a.timestamp).getTime(),
            );
            setHistory(firestoreHistory);
            localStorage.setItem(
              `reading_history_${user.uid}`,
              JSON.stringify(firestoreHistory),
            );
          } else {
            const cachedHist = localStorage.getItem(
              `reading_history_${user.uid}`,
            );
            if (cachedHist && !cancelled) setHistory(JSON.parse(cachedHist));
          }
        } catch (e) {
          console.error(
            'Error loading user reading history from Firestore:',
            e,
          );
          if (cancelled) return;
          const cachedHist = localStorage.getItem(
            `reading_history_${user.uid}`,
          );
          if (cachedHist) setHistory(JSON.parse(cachedHist));
        }
      } else {
        try {
          const cachedHist = localStorage.getItem('reading_history');
          if (!cancelled) {
            setHistory(cachedHist ? JSON.parse(cachedHist) : []);
          }
        } catch (e) {
          console.error('Error loading guest reading history:', e);
          if (!cancelled) setHistory([]);
        }
      }
    }

    loadReadingHistory();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const toggleFavorite = async (e: MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();

    if (!user) {
      window.dispatchEvent(
        new CustomEvent('open-auth-modal', { detail: { mode: 'login' } }),
      );
      return;
    }

    let newFavs: string[];
    const isAdding = !favorites.includes(id);
    if (favorites.includes(id)) {
      newFavs = favorites.filter((f) => f !== id);
    } else {
      newFavs = [...favorites, id];
    }

    setFavorites(newFavs);
    localStorage.setItem(`favorites_${user.uid}`, JSON.stringify(newFavs));

    // Sync to Firestore if user is logged in and quota is healthy
    if (user && !isFirestoreQuotaExceeded()) {
      try {
        const userRef = doc(db, 'users', user.uid);
        await updateDoc(userRef, { favorites: newFavs }).catch(async (err) => {
          if (isFirestoreDailyWriteQuotaError(err)) {
            markFirestoreQuotaExceeded();
            return;
          }
          await setDoc(userRef, { favorites: newFavs }, { merge: true }).catch((setErr) => {
            if (isFirestoreDailyWriteQuotaError(setErr)) {
              markFirestoreQuotaExceeded();
            }
          });
        });

        // Log social activity if they are favoriting a story
        if (isAdding && profile && !isFirestoreQuotaExceeded()) {
          const story = stories.find((s) => s.id === id);
          if (story) {
            await logUserActivity({
              uid: user.uid,
              userName: profile.displayName || profile.email.split('@')[0],
              userUsername: profile.username || '',
              userPhoto: profile.photoURL || '',
              type: 'read',
              title: `Adicionou "${story.title}" aos favoritos`,
              targetId: id,
              targetTitle: story.title,
              createdAt: new Date().toISOString(),
            }).catch((actErr) => {
              if (isFirestoreDailyWriteQuotaError(actErr)) markFirestoreQuotaExceeded();
            });
          }
        }
      } catch (err) {
        if (isFirestoreDailyWriteQuotaError(err)) {
          markFirestoreQuotaExceeded();
        } else {
          console.error('Failed to update user favorites in Firestore:', err);
        }
      }
    }
  };

  const handleRemoveFromHistory = async (storyId: string, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const updated = history.filter((item) => item.id !== storyId);
    setHistory(updated);
    if (user) {
      try {
        localStorage.setItem(
          `reading_history_${user.uid}`,
          JSON.stringify(updated),
        );
      } catch (err) {
        console.error('Error updating local reading history:', err);
      }

      try {
        await deleteDoc(doc(db, `users/${user.uid}/progress`, storyId));
      } catch (err) {
        console.error('Error deleting reading progress from Firestore:', err);
      }
    }
  };

  const handleClearAllHistory = async () => {
    setConfirmModalConfig({
      isOpen: true,
      title: t('clearHistory') || 'Limpar Histórico',
      message:
        t('confirmClearHistory') ||
        'Tem certeza que deseja limpar todo o histórico de leitura?',
      onConfirm: async () => {
        setHistory([]);
        if (user) {
          try {
            localStorage.setItem(
              `reading_history_${user.uid}`,
              JSON.stringify([]),
            );
          } catch (err) {
            console.error('Error clearing local reading history:', err);
          }

          try {
            const progSnap = await getDocs(
              collection(db, `users/${user.uid}/progress`),
            );
            const batch = writeBatch(db);
            progSnap.forEach((docSnap) => {
              batch.delete(docSnap.ref);
            });
            await batch.commit();
          } catch (err) {
            console.error(
              'Error clearing reading history from Firestore:',
              err,
            );
          }
        }
      },
    });
  };

  // Derive genres
  const canonicalGenres = new Set<string>();
  stories.forEach((s) => {
    if (s.tags) {
      s.tags.forEach((t) => canonicalGenres.add(getCanonicalTag(t)));
    }
  });
  const allGenres = [
    'All',
    ...Array.from(canonicalGenres).sort((a, b) =>
      getLocalizedTag(a, language).localeCompare(getLocalizedTag(b, language)),
    ),
  ].slice(0, 16);

  const isAdminUser =
    profile?.role === 'admin' ||
    (user?.email || '').toLowerCase().trim() === ADMIN_EMAIL;

  const isStoryVisible = (story: Story) => {
    const isScheduledFuture =
      story.scheduledReleaseAt &&
      new Date(story.scheduledReleaseAt).getTime() > Date.now();
    const isAuthor = story.authorUid === user?.uid;
    return !(isScheduledFuture && !isAdminUser && !isAuthor);
  };

  // Derive visible stories once for catalog shelf
  const visibleStories = stories.filter(isStoryVisible);

  // Normalize real reading history items (logged-in Firestore/cache or guest localStorage)
  const normalizedHistory = history
    .map((item) => {
      const matchedStory = stories.find((s) => s.id === item.id);
      if (matchedStory && !isStoryVisible(matchedStory)) return null;
      const totalPages = Math.max(
        1,
        Number(matchedStory?.totalPages || item.totalPages) || 1,
      );
      const pageIndex = Math.min(
        Math.max(0, Number(item.page) || 0),
        totalPages - 1,
      );
      const rawPercent = ((pageIndex + 1) / totalPages) * 100;
      const percent = Math.min(100, Math.max(0, Math.round(rawPercent)));
      const progress = Math.min(1, Math.max(0.02, (pageIndex + 1) / totalPages));
      const isCompleted = totalPages <= 1 || pageIndex + 1 >= totalPages;
      return {
        ...item,
        title: matchedStory?.title || item.title,
        author: matchedStory?.author || '',
        coverImage: item.coverImage || matchedStory?.coverImage || '',
        pageIndex,
        totalPages,
        percent,
        progress,
        isCompleted,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => {
      const tA = new Date(a.timestamp).getTime() || 0;
      const tB = new Date(b.timestamp).getTime() || 0;
      return tB - tA;
    });

  // Most recent in-progress reading (real data only; null when none in progress)
  const resumeReading =
    normalizedHistory.find((item) => !item.isCompleted) || null;

  // Additional real recent readings (excluding the primary active item to avoid duplication)
  const recentReadings = normalizedHistory
    .filter((item) => item.id !== resumeReading?.id)
    .slice(0, 4);

  // Filter & Sort stories for library shelf
  const filteredStories = visibleStories
    .filter((story) => {
      const normalizedQuery = searchQuery.toLowerCase();
      const matchSearch =
        story.title.toLowerCase().includes(normalizedQuery) ||
        (story.author &&
          story.author.toLowerCase().includes(normalizedQuery)) ||
        story.tags.some((t) => {
          const canonical = getCanonicalTag(t);
          const localized = getLocalizedTag(canonical, language);
          return (
            localized.toLowerCase().includes(normalizedQuery) ||
            canonical.toLowerCase().includes(normalizedQuery)
          );
        });
      const matchGenre =
        selectedGenre === 'All' ||
        story.tags.some((t) => getCanonicalTag(t) === selectedGenre);
      return matchSearch && matchGenre;
    })
    .sort((a, b) => {
      if (sortBy === 'popular') {
        const aAvg = a.ratingsCount ? a.rating! / a.ratingsCount : 0;
        const bAvg = b.ratingsCount ? b.rating! / b.ratingsCount : 0;
        return bAvg - aAvg;
      }
      return 0; // Default is already sorted by recent via Firestore
    });

  const renderShelfSkeletonCard = (i: number) => (
    <div key={i} className="flex flex-col h-full opacity-75">
      <div className="aspect-[2/3] w-full bg-[#EAE8E2] dark:bg-[#2A2A2A] rounded-2xl" />
      <div className="mt-2 px-0.5 flex-1 flex flex-col justify-between space-y-1.5">
        <div className="space-y-1.5">
          <div className="h-3.5 bg-black/10 dark:bg-white/10 rounded w-4/5" />
          <div className="h-3.5 bg-black/10 dark:bg-white/10 rounded w-3/5" />
          <div className="h-2.5 bg-black/10 dark:bg-white/10 rounded w-2/3 mt-1" />
        </div>
        <div className="flex gap-1 pt-1">
          <div className="h-3.5 w-10 bg-black/10 dark:bg-white/10 rounded-md" />
          <div className="h-3.5 w-12 bg-black/10 dark:bg-white/10 rounded-md" />
        </div>
      </div>
    </div>
  );

  const renderStoryCard = (story: Story, index = 99) => {
    const isFav = favorites.includes(story.id);
    const avgRating =
      story.ratingsCount && story.ratingsCount > 0
        ? (story.rating! / story.ratingsCount).toFixed(1)
        : '0';

    const isScheduledFuture =
      story.scheduledReleaseAt &&
      new Date(story.scheduledReleaseAt).getTime() > Date.now();

    return (
      <div
        key={story.id}
        role="button"
        tabIndex={0}
        onClick={() => navigate(`${getStoryLink(story.id, story.title)}`)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            navigate(`${getStoryLink(story.id, story.title)}`);
          }
        }}
        className="feed-card-item group flex flex-col h-full cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
      >
        {/* Cover Image Container */}
        <div className="relative aspect-[2/3] w-full rounded-2xl overflow-hidden transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 paper-card feed-cover-frame">
          <BookCoverImage
            src={story.coverImage}
            alt={story.title}
            title={story.title}
            priority={activeTab === 'library' && index < 6}
            className="w-full h-full object-cover rounded-2xl transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
          />

          <div className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 z-10">
            <button
              type="button"
              onClick={(e) => toggleFavorite(e, story.id)}
              className="relative w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full paper-glass after:content-[''] after:absolute after:-inset-1.5"
              title={
                isFav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'
              }
              aria-label={
                isFav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'
              }
              aria-pressed={isFav}
            >
              <Heart
                className={cn(
                  'w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform duration-200 hover:scale-110',
                  isFav ? 'fill-red-500 text-red-500' : 'text-white',
                )}
                strokeWidth={isFav ? 2 : 1.75}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!user) {
                window.dispatchEvent(
                  new CustomEvent('open-auth-modal', {
                    detail: { mode: 'login' },
                  }),
                );
                return;
              }
              setStoryForPlaylistModal(story);
            }}
            className={cn(
              "z-10 w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full text-white paper-glass after:content-[''] after:absolute after:-inset-1.5",
              isScheduledFuture
                ? 'absolute top-11 right-1.5 sm:top-12 sm:right-2'
                : 'absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2',
            )}
            title={t('addToPlaylist')}
            aria-label={t('addToPlaylist')}
          >
            <ListPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={1.75} />
          </button>

          <div className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 rounded-full text-white text-[9px] sm:text-[10px] font-bold paper-glass">
            <Star
              className={cn(
                'w-3 h-3 sm:w-3.5 sm:h-3.5 text-blue-400',
                story.ratingsCount && story.ratingsCount > 0 && 'fill-blue-400',
              )}
              strokeWidth={1.75}
            />{' '}
            {avgRating}
          </div>

          {isScheduledFuture && (
            <div className="absolute bottom-1.5 left-1.5 right-1.5 text-black px-2 py-1 rounded-xl text-[8px] sm:text-[9px] font-bold uppercase tracking-wider flex items-center justify-center gap-1 paper-btn-accent opacity-90 backdrop-blur-md">
              <Calendar className="w-3 h-3 shrink-0" strokeWidth={1.75} />
              <span className="truncate">
                {t('isScheduledBadge')} (
                {new Date(story.scheduledReleaseAt!).toLocaleDateString()})
              </span>
            </div>
          )}
        </div>

        {/* Appendix Info Below Cover */}
        <div className="mt-2 px-0.5 flex-1 flex flex-col justify-between">
          <div>
            <h3 className="font-serif font-bold text-xs sm:text-sm md:text-base line-clamp-2 leading-snug group-hover:opacity-80 transition-opacity duration-200">
              <TranslatedText text={story.title} />
            </h3>
            {story.author && (
              <p className="text-[9px] sm:text-[10px] uppercase font-bold tracking-wider opacity-60 mt-1 flex items-center gap-1 flex-wrap leading-tight">
                <Link
                  to={
                    story.authorUid
                      ? `/profile/${story.authorUid}`
                      : `/user/${story.author}`
                  }
                  onClick={(e) => e.stopPropagation()}
                  className="hover:underline hover:opacity-100 transition-opacity inline-flex items-center gap-1 truncate max-w-full"
                >
                  {t('by')} {story.author}
                </Link>
                <span className="w-1 h-1 rounded-full bg-current opacity-40 shrink-0"></span>
                <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                  <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  {Math.ceil(
                    (story.wordCount || (story.totalPages || 1) * 250) / 250,
                  )}{' '}
                  {t('readTime')}
                </span>
              </p>
            )}
            {(() => {
              let pubDateStr = story.publicationDate;
              if (!pubDateStr && story.createdAt) {
                try {
                  const d = story.createdAt.toDate
                    ? story.createdAt.toDate()
                    : new Date(story.createdAt);
                  pubDateStr = d.toISOString().split('T')[0];
                } catch (e) {}
              }
              if (pubDateStr) {
                return (
                  <p className="text-[8px] font-mono opacity-40 mt-0.5 uppercase tracking-wider">
                    {t('publishedOn')}{' '}
                    {pubDateStr.split('-').reverse().join('/')}
                  </p>
                );
              }
              return null;
            })()}
          </div>
          {story.tags &&
            story.tags.length > 0 &&
            (() => {
              const displayTags = Array.from(
                new Set(story.tags.map((t) => getCanonicalTag(t))),
              )
                .map((c) => getLocalizedTag(c, language))
                .slice(0, 3);
              return (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {displayTags.map((tag, tagIdx) => (
                    <span
                      key={tag}
                      className={cn(
                        'text-[8px] bg-[#1A1A1A]/5 dark:bg-white/10 text-[#1A1A1A] dark:text-[#F5F5F0] px-1.5 py-0.5 rounded-md uppercase font-bold tracking-wider',
                        tagIdx >= 2 && 'hidden sm:inline-block',
                      )}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              );
            })()}
        </div>
      </div>
    );
  };

  return (
    <div className="home-page pb-safe-floating md:pb-20">
      <section className="home-hero relative isolate flex min-h-[310px] items-center overflow-hidden rounded-xl border border-white/10 px-6 py-10 sm:px-10 md:min-h-[350px] md:px-12">
        <div className="home-hero-art" aria-hidden="true" />
        <div className="relative z-10 max-w-xl">
          <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">
            {t('appBrand')}
          </p>
          <h1 className="font-sans text-5xl font-semibold leading-none text-white sm:text-6xl md:text-7xl">
            Inkora
          </h1>
          <p className="mt-3 font-serif text-xl text-white/85 sm:text-2xl">
            {heroSlogan[language] || heroSlogan.pt}
          </p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-white/65">
            {t('exploreStories')}
          </p>
        </div>
      </section>

      {/* Persistent Top Reading Progress + Search + Recents */}
      <section
        aria-label={statusText.progressLabel}
        className="mt-4 sm:mt-5 space-y-3"
      >
        <div className="paper-card rounded-2xl p-4 sm:p-5 space-y-4">
          {/* Primary Reading Task & Live Progress Status */}
          {resumeReading ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <Link
                to={`${getStoryLink(resumeReading.id, resumeReading.title)}`}
                className="flex items-start sm:items-center gap-3.5 sm:gap-4 flex-1 min-w-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40 rounded-xl"
              >
                <div className="w-16 sm:w-[72px] aspect-[2/3] rounded-xl overflow-hidden shrink-0 bg-[#EAE8E2] dark:bg-[#2A2A2A] feed-cover-frame shadow-sm">
                  <BookCoverImage
                    src={resumeReading.coverImage}
                    alt={resumeReading.title}
                    title={resumeReading.title}
                    priority
                    className="w-full h-full object-cover transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest opacity-70">
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-current shrink-0"
                        aria-hidden="true"
                      />
                      {statusText.inProgressLabel}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider opacity-50 whitespace-nowrap">
                      {t('pageOf', {
                        page: resumeReading.pageIndex + 1,
                        total: resumeReading.totalPages,
                      })}
                    </span>
                    <span className="text-[10px] font-mono font-bold opacity-80 whitespace-nowrap">
                      {resumeReading.percent}%
                    </span>
                  </div>

                  <h2 className="font-serif font-bold text-lg sm:text-xl md:text-2xl leading-snug line-clamp-2 group-hover:opacity-85 transition-opacity duration-200">
                    <TranslatedText text={resumeReading.title} />
                  </h2>

                  <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] opacity-60">
                    {resumeReading.author && (
                      <span className="font-bold uppercase tracking-wider text-[10px] truncate max-w-[200px]">
                        {t('by')} {resumeReading.author}
                      </span>
                    )}
                    {resumeReading.timestamp &&
                      !Number.isNaN(new Date(resumeReading.timestamp).getTime()) && (
                        <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider whitespace-nowrap">
                          <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                          {statusText.lastReadOn}:{' '}
                          {new Date(resumeReading.timestamp).toLocaleDateString()}
                        </span>
                      )}
                  </div>

                  <div
                    role="progressbar"
                    aria-label={statusText.progressLabel}
                    aria-valuenow={resumeReading.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="pt-1 max-w-md"
                  >
                    <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/15 overflow-hidden">
                      <div
                        className="h-full w-full origin-left bg-[#1A1A1A] dark:bg-[#F5F5F0] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{ transform: `scaleX(${resumeReading.progress})` }}
                      />
                    </div>
                  </div>
                </div>
              </Link>

              <Link
                to={`${getStoryLink(resumeReading.id, resumeReading.title)}`}
                className="w-full sm:w-auto min-h-[50px] px-6 sm:px-7 rounded-full font-bold text-xs uppercase tracking-widest paper-btn-dark inline-flex items-center justify-center gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
              >
                <BookOpen className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>{statusText.continueCta}</span>
              </Link>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex items-center gap-3.5 sm:gap-4 flex-1 min-w-0">
                <div className="w-14 sm:w-16 aspect-[2/3] rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0">
                  <BookOpen
                    className="w-6 h-6 opacity-45 shrink-0"
                    strokeWidth={1.75}
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-widest opacity-55">
                    {statusText.progressLabel}
                  </p>
                  <h2 className="font-serif font-bold text-lg sm:text-xl leading-snug">
                    {statusText.emptyTitle}
                  </h2>
                  <p className="text-xs sm:text-sm opacity-65 leading-relaxed">
                    {statusText.emptyDesc}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('library');
                  const target = document.getElementById('home-library');
                  if (target) {
                    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }
                  window.setTimeout(() => {
                    topSearchInputRef.current?.focus();
                  }, 120);
                }}
                className="w-full sm:w-auto min-h-[50px] px-6 sm:px-7 rounded-full font-bold text-xs uppercase tracking-widest paper-btn-dark inline-flex items-center justify-center gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
              >
                <Search className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>{statusText.exploreCta}</span>
              </button>
            </div>
          )}

          {/* Persistent Search Input alongside Reading Status */}
          <div className="pt-3 border-t border-black/10 dark:border-white/10">
            <div className="relative w-full flex items-center rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/10 dark:border-white/10 min-h-[44px] focus-within:ring-2 focus-within:ring-[#1A1A1A]/35 dark:focus-within:ring-[#F5F5F0]/35 transition-shadow duration-200">
              <Search
                className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 opacity-55 pointer-events-none shrink-0"
                strokeWidth={1.85}
              />
              <input
                ref={topSearchInputRef}
                type="search"
                placeholder={t('searchPlaceholder')}
                value={searchQuery || ''}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeTab !== 'library' && e.target.value.trim()) {
                    setActiveTab('library');
                  }
                }}
                aria-label={t('searchPlaceholder')}
                className="w-full min-h-[44px] pl-11 pr-11 py-2 bg-transparent rounded-full focus:outline-none text-xs sm:text-sm placeholder:text-stone-500/80 dark:placeholder:text-stone-400/80 placeholder:opacity-100 [&::-webkit-search-cancel-button]:hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('close')}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full opacity-60 hover:opacity-100 transition-opacity duration-200"
                >
                  <X className="w-4 h-4 shrink-0" strokeWidth={1.85} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Real Recent Readings Strip (only rendered when real history items exist) */}
        {recentReadings.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-[10px] font-bold uppercase tracking-widest opacity-60 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                {statusText.recentReadings}
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className="text-[10px] font-bold uppercase tracking-wider opacity-60 hover:opacity-100 transition-opacity duration-200 min-h-[32px] px-1"
              >
                {t('history')}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              {recentReadings.map((item) => (
                <Link
                  key={item.id}
                  to={`${getStoryLink(item.id, item.title)}`}
                  className="paper-card rounded-2xl p-2.5 sm:p-3 flex items-center gap-3 min-w-0 group hover:-translate-y-0.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/40 dark:focus-visible:ring-[#F5F5F0]/40"
                >
                  <div className="w-10 aspect-[2/3] rounded-lg overflow-hidden shrink-0 bg-[#EAE8E2] dark:bg-[#2A2A2A] feed-cover-frame">
                    <BookCoverImage
                      src={item.coverImage}
                      alt={item.title}
                      title={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="font-serif font-bold text-xs sm:text-sm truncate leading-snug group-hover:opacity-80 transition-opacity duration-200">
                      <TranslatedText text={item.title} />
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[9px] uppercase font-bold tracking-wider opacity-55">
                      <span className="truncate">
                        {item.isCompleted
                          ? statusText.completedLabel
                          : t('pageOf', {
                              page: item.pageIndex + 1,
                              total: item.totalPages,
                            })}
                      </span>
                      <span className="font-mono shrink-0">{item.percent}%</span>
                    </div>
                    <div
                      className="w-full h-1 rounded-full bg-black/10 dark:bg-white/15 overflow-hidden"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full w-full origin-left bg-[#1A1A1A] dark:bg-[#F5F5F0]"
                        style={{ transform: `scaleX(${item.progress})` }}
                      />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>

      <div
        id="home-library"
        className="mt-6 sm:mt-8 flex flex-col lg:flex-row justify-between items-start lg:items-center mb-4 sm:mb-5 gap-4 scroll-mt-6"
      >
        <div>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight">
            {t('archive')}
          </h2>
          <p className="opacity-60 text-xs sm:text-sm mt-1.5 font-serif">
            {user
              ? t('welcomeUser', {
                  name: profile?.username
                    ? `@${profile.username}`
                    : profile?.displayName || user.email?.split('@')[0] || '',
                })
              : t('exploreStories')}
          </p>
        </div>

        {/* Navigation Tabs - Desktop Inline / Mobile X-style Floating Pill + Detached Compose Button */}
        {(() => {
          const canWrite =
            profile?.role === 'admin' || profile?.role === 'author';
          const navItems: {
            id: 'library' | 'history' | 'favorites' | 'playlists' | 'offline';
            label: string;
            Icon: typeof Library;
            fillWhenActive?: boolean;
          }[] = [
            { id: 'library', label: t('library'), Icon: Library },
            { id: 'history', label: t('history'), Icon: Clock },
            {
              id: 'favorites',
              label: t('favorites'),
              Icon: Heart,
              fillWhenActive: true,
            },
            { id: 'playlists', label: t('playlists'), Icon: ListPlus },
            { id: 'offline', label: t('offlineMode'), Icon: Download },
          ];

          return (
            <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-3 right-3 sm:left-4 sm:right-4 max-w-md mx-auto z-40 pointer-events-none md:static md:bottom-auto md:left-auto md:right-auto md:max-w-none md:mx-0 md:w-full lg:w-auto md:pointer-events-auto">
              <div className="relative w-full md:w-auto flex items-center justify-center">
                <div
                  className={cn(
                    'w-full flex items-center justify-center transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:block md:translate-x-0 md:transition-none',
                    isNavCompact && canWrite ? '-translate-x-[26px]' : 'translate-x-0',
                  )}
                >
                  <nav
                    aria-label={t('archive')}
                    data-compact={isNavCompact ? 'true' : 'false'}
                    onClick={() => {
                      if (isNavCompact) setIsNavCompact(false);
                    }}
                    className={cn(
                      'pointer-events-auto w-full mx-auto rounded-full grid grid-cols-5 md:grid-cols-5 lg:flex lg:justify-start items-center transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:w-full lg:w-auto md:max-w-none md:mx-0 md:p-1.5 md:gap-1 md:transition-none',
                      // Liquid Glass styling matching André's approved Twitter/X reference
                      'bg-white/70 dark:bg-[#121214]/75 backdrop-blur-xl border border-white/40 dark:border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.12)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]',
                      isNavCompact
                        ? 'max-w-[260px] p-1 gap-0.5'
                        : 'max-w-full p-1.5 gap-1',
                    )}
                  >
                    {navItems.map(({ id, label, Icon, fillWhenActive }) => {
                      const isActive = activeTab === id;
                      const [showTooltip, setShowTooltip] = useState(false);
                      const timerRef = useRef<number | null>(null);

                      const handleTouchStart = () => {
                        timerRef.current = window.setTimeout(() => {
                          setShowTooltip(true);
                        }, 180);
                      };

                      const handleTouchEnd = () => {
                        if (timerRef.current) {
                          window.clearTimeout(timerRef.current);
                          timerRef.current = null;
                        }
                        setShowTooltip(false);
                      };

                      return (
                        <div key={id} className="relative flex justify-center">
                          {/* Spring Morph Tooltip Balloon on Press/Hold or Hover */}
                          <div
                            className={cn(
                              'absolute -top-11 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider whitespace-nowrap z-50 pointer-events-none transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-md',
                              'bg-[#1A1A1A] text-[#F5F5F0] dark:bg-[#F5F5F0] dark:text-[#1A1A1A]',
                              showTooltip || 'group-hover/navitem:opacity-100 group-hover/navitem:scale-100 group-hover/navitem:translate-y-0 opacity-0 scale-75 translate-y-2',
                            )}
                            role="tooltip"
                          >
                            {label}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSelectTab(id)}
                            onMouseEnter={() => setShowTooltip(true)}
                            onMouseLeave={() => setShowTooltip(false)}
                            onTouchStart={handleTouchStart}
                            onTouchEnd={handleTouchEnd}
                            onTouchCancel={handleTouchEnd}
                            aria-current={isActive ? 'page' : undefined}
                            title={label}
                            aria-label={label}
                            className={cn(
                              'group/navitem min-w-[44px] min-h-[44px] sm:min-h-[48px] flex flex-col md:flex-row items-center justify-center md:gap-2 px-1 sm:px-2 lg:px-5 md:py-2.5 md:min-h-[40px] rounded-full text-[9px] md:text-[10px] uppercase font-bold tracking-tight sm:tracking-wider md:tracking-widest relative transition-[background-color,transform,color] duration-200 active:scale-95',
                              isActive
                                ? 'bg-[#1A1A1A] text-white dark:bg-[#F5F5F0] dark:text-[#1A1A1A] shadow-sm'
                                : 'text-[#1A1A1A]/80 dark:text-[#F5F5F0]/80 hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10',
                            )}
                          >
                            <Icon
                              className={cn(
                                'w-5 h-5 md:w-4 md:h-4 shrink-0 transition-transform duration-200 group-hover/navitem:scale-110',
                                fillWhenActive && isActive && 'fill-current',
                              )}
                              strokeWidth={isActive ? 2.25 : 1.75}
                            />
                            <span className="hidden md:inline whitespace-nowrap text-[10px]">
                              {label}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </nav>
                </div>

                {canWrite && (
                  <div
                    className={cn(
                      'md:hidden pointer-events-auto absolute right-0 transition-[transform,opacity] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
                      isNavCompact
                        ? 'bottom-1/2 translate-y-1/2 opacity-90 hover:opacity-100'
                        : 'bottom-[calc(100%+0.75rem)] translate-y-0 opacity-95 hover:opacity-100',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => navigate('/admin')}
                      className={cn(
                        'w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full shadow-lg transition-transform duration-200 active:scale-95',
                        // Liquid Glass button matching the pill
                        'bg-white/80 dark:bg-[#1C1C1E]/85 backdrop-blur-xl border border-white/50 dark:border-white/20 text-[#1A1A1A] dark:text-[#F5F5F0]',
                      )}
                      title={t('admin')}
                      aria-label={`Escrever (${t('admin')})`}
                    >
                      <Feather
                        className="w-[18px] h-[18px] shrink-0"
                        strokeWidth={1.85}
                      />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {activeTab === 'library' && (
        <>
          {/* Sort chips + horizontal scrollable filter chips (search moved into persistent top block) */}
          <div className="mb-4 sm:mb-5 space-y-2">
            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
              <div
                className="flex items-center gap-2 shrink-0"
                role="group"
                aria-label="Ordenar histórias"
              >
                <button
                  type="button"
                  onClick={() => setSortBy('popular')}
                  aria-pressed={sortBy === 'popular'}
                  className={cn(
                    'min-h-[44px] px-3.5 rounded-full text-[10px] font-bold uppercase tracking-widest whitespace-nowrap shrink-0 transition-colors duration-200',
                    sortBy === 'popular'
                      ? 'paper-btn-dark opacity-100'
                      : 'paper-btn-light opacity-70 hover:opacity-100',
                  )}
                >
                  {t('mostPopular')}
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('recent')}
                  aria-pressed={sortBy === 'recent'}
                  className={cn(
                    'min-h-[44px] px-3.5 rounded-full text-[10px] font-bold uppercase tracking-widest whitespace-nowrap shrink-0 transition-colors duration-200',
                    sortBy === 'recent'
                      ? 'paper-btn-dark opacity-100'
                      : 'paper-btn-light opacity-70 hover:opacity-100',
                  )}
                >
                  {t('mostRecent')}
                </button>
              </div>
            </div>

            <div
              role="group"
              aria-label="Filtrar por gênero"
              className="flex items-center gap-1.5 overflow-x-auto py-0.5 -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {allGenres.map((g) => {
                const isSelected = selectedGenre === g;
                const label =
                  g === 'All' ? t('any') : getLocalizedTag(g, language);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setSelectedGenre(g)}
                    aria-pressed={isSelected}
                    className={cn(
                      'min-h-[44px] px-3.5 rounded-full text-[10px] font-bold uppercase tracking-widest whitespace-nowrap shrink-0 transition-colors duration-200',
                      isSelected
                        ? 'paper-btn-dark opacity-100'
                        : 'paper-btn-light opacity-70 hover:opacity-100',
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Library bookshelf grid: denser mobile columns with fixed aspect-[2/3] covers */}
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 sm:gap-5">
            {loading && stories.length === 0 ? (
              [0, 1, 2, 3, 4, 5, 6, 7, 8].map(renderShelfSkeletonCard)
            ) : (
              <>
                {filteredStories.map((story, idx) => renderStoryCard(story, idx))}
                {filteredStories.length === 0 && (
                  <div className="col-span-full min-h-[220px] flex flex-col items-center justify-center text-center py-14 px-4 opacity-50 font-serif border border-dashed border-[#1A1A1A]/20 dark:border-white/20 rounded-2xl">
                    <Library className="w-6 h-6 opacity-60 mb-2 shrink-0" strokeWidth={1.75} />
                    <span>{t('noStoriesFound')}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {activeTab === 'favorites' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-6">
          {stories.filter((s) => favorites.includes(s.id)).map((story) => renderStoryCard(story))}
          {favorites.length === 0 && (
            <div className="col-span-full min-h-[240px] flex flex-col items-center justify-center text-center py-16 px-4 opacity-50 font-serif border border-dashed border-[#1A1A1A]/20 dark:border-white/20 rounded-2xl">
              <Heart className="w-6 h-6 opacity-60 mb-2 shrink-0" strokeWidth={1.75} />
              <span>{t('noFavoritesFound')}</span>
            </div>
          )}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="flex justify-between items-center pb-2 border-b border-black/5 dark:border-white/5">
            <div>
              <h2 className="font-serif font-bold text-2xl">{t('history')}</h2>
              <p className="text-xs opacity-60 mt-0.5">{t('exploreArchive')}</p>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllHistory}
                className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors duration-200 paper-btn-red"
                title={t('clearHistory')}
                aria-label={t('clearHistory')}
              >
                <Trash2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{t('clearHistory')}</span>
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="min-h-[240px] flex flex-col items-center justify-center text-center py-16 px-4 opacity-50 font-serif border border-dashed border-[#1A1A1A]/20 dark:border-white/20 rounded-2xl">
              <Clock className="w-6 h-6 opacity-60 mb-2 shrink-0" strokeWidth={1.75} />
              <span>{t('noHistoryFound')}</span>
            </div>
          ) : (
            <div className="space-y-4">
              {history.map((item, idx) => {
                const matchedStory = stories.find((s) => s.id === item.id);
                const cover = item.coverImage || matchedStory?.coverImage;

                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className="flex items-center justify-between gap-3 sm:gap-6 p-4 rounded-2xl hover:-translate-y-0.5 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group paper-card"
                  >
                    <Link
                      to={`${getStoryLink(item.id, item.title)}`}
                      className="flex items-center gap-3 sm:gap-5 flex-1 min-w-0"
                    >
                      <div className="w-14 sm:w-16 aspect-[2/3] h-auto bg-[#EAE8E2] dark:bg-[#2A2A2A] rounded-lg overflow-hidden shrink-0 feed-cover-frame">
                        <BookCoverImage
                          src={cover}
                          alt={item.title}
                          title={item.title}
                          className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-200"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-serif font-bold text-base sm:text-lg truncate group-hover:opacity-80 transition-opacity duration-200">
                          <TranslatedText text={item.title} />
                        </h3>
                        <div className="flex items-center gap-2 sm:gap-3 mt-1.5 flex-wrap">
                          <span className="text-[10px] uppercase font-bold tracking-widest opacity-60">
                            {t('pageOf', {
                              page: item.page + 1,
                              total: item.totalPages,
                            })}
                          </span>
                          <span className="text-[10px] uppercase font-bold tracking-widest opacity-40">
                            {new Date(item.timestamp).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </Link>

                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        to={`${getStoryLink(item.id, item.title)}`}
                        className="min-h-[40px] inline-flex items-center px-3 sm:px-4 py-2 rounded-full font-bold text-[9px] sm:text-[10px] uppercase tracking-widest paper-btn-dark shrink-0"
                      >
                        {t('continueReading')}
                      </Link>
                      <button
                        type="button"
                        onClick={(e) => handleRemoveFromHistory(item.id, e)}
                        className="min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-full transition-colors duration-200 paper-btn-red shrink-0"
                        title={t('removeFromHistory')}
                        aria-label={t('removeFromHistory')}
                      >
                        <Trash2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PLAYLISTS TAB */}
      {activeTab === 'playlists' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <h2 className="font-serif font-bold text-2xl">
                {t('playlists')}
              </h2>
              <div className="flex items-center gap-2 mt-2 bg-[#F5F5F0] dark:bg-[#2A2A2A] p-1 rounded-full w-fit">
                <button
                  type="button"
                  onClick={() => setPlaylistFilter('mine')}
                  className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-bold transition-colors duration-200 ${
                    playlistFilter === 'mine'
                      ? 'bg-white dark:bg-[#1A1A1A] shadow-sm opacity-100'
                      : 'opacity-60 hover:opacity-100'
                  }`}
                >
                  {t('myPlaylists') || 'Minhas Playlists'}
                </button>
                <button
                  type="button"
                  onClick={() => setPlaylistFilter('public')}
                  className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-bold transition-colors duration-200 ${
                    playlistFilter === 'public'
                      ? 'bg-white dark:bg-[#1A1A1A] shadow-sm opacity-100'
                      : 'opacity-60 hover:opacity-100'
                  }`}
                >
                  {t('publicPlaylists') || 'Playlists Públicas'}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  window.dispatchEvent(
                    new CustomEvent('open-auth-modal', {
                      detail: { mode: 'login' },
                    }),
                  );
                  return;
                }
                setShowCreatePlaylistModal(true);
              }}
              className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest paper-btn-dark"
            >
              <Plus className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>{t('createPlaylist')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {playlists.length === 0 ? (
              <div className="col-span-full min-h-[240px] flex flex-col items-center justify-center text-center py-16 px-4 opacity-50 font-serif border border-dashed border-[#1A1A1A]/20 dark:border-white/20 rounded-2xl">
                <ListPlus className="w-6 h-6 opacity-60 mb-2 shrink-0" strokeWidth={1.75} />
                <span>{t('emptyPlaylist')}</span>
              </div>
            ) : (
              playlists.map((pl) => {
                const plStories = stories.filter((s) =>
                  pl.storyIds.includes(s.id),
                );
                return (
                  <div
                    key={pl.id}
                    className="p-5 rounded-2xl space-y-4 flex flex-col justify-between hover:-translate-y-0.5 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] paper-card"
                  >
                    <div className="space-y-3">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                          <h3 className="font-serif font-bold text-lg leading-tight truncate">
                            {pl.title}
                          </h3>
                          <p className="text-xs opacity-60 line-clamp-2 mt-1">
                            {pl.description || t('defaultPlaylistDescription')}
                          </p>
                        </div>
                        <span className="text-[9px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider shrink-0 paper-btn-light">
                          {t('storiesCount').replace(
                            '{count}',
                            String(pl.storyIds.length),
                          )}
                        </span>
                      </div>

                      {/* Stacked Covers Preview */}
                      {plStories.length > 0 ? (
                        <div className="flex items-center gap-2 pt-1 overflow-x-auto py-1">
                          {plStories.slice(0, 4).map((s) => (
                            <div
                              key={s.id}
                              className="w-12 aspect-[2/3] rounded-lg overflow-hidden shrink-0 shadow-sm paper-card feed-cover-frame"
                            >
                              <BookCoverImage
                                src={s.coverImage}
                                alt={s.title}
                                title={s.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ))}
                          {plStories.length > 4 && (
                            <div className="w-12 aspect-[2/3] rounded-lg flex items-center justify-center text-[10px] font-bold opacity-60 shrink-0 paper-card feed-cover-frame">
                              +{plStories.length - 4}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="py-3 px-4 rounded-xl text-[11px] opacity-50 italic paper-card">
                          {t('emptyPlaylist')}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-black/5 dark:border-white/5 space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider opacity-60">
                        <span className="truncate">
                          {t('by')} {pl.userName || t('defaultReaderName')}
                        </span>
                        <span className="shrink-0">
                          {new Date(pl.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedPlaylistForDetail(pl)}
                          className="min-h-[40px] flex-1 py-2 px-3 rounded-xl text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 paper-btn-dark"
                        >
                          <FolderPlus className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                          <span>
                            {user?.uid === pl.userId
                              ? t('managePlaylist')
                              : t('viewPlaylist')}
                          </span>
                        </button>
                        {user?.uid === pl.userId && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmModalConfig({
                                isOpen: true,
                                title:
                                  t('deletePlaylist') || 'Excluir Playlist',
                                message: `Deseja excluir a playlist "${pl.title}"?`,
                                onConfirm: async () => {
                                  await deletePlaylist(pl.id);
                                  await loadPlaylistsData();
                                },
                              });
                            }}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 rounded-xl transition-colors duration-200 paper-btn-red shrink-0"
                            title={t('deletePlaylist') || 'Excluir Playlist'}
                            aria-label={t('deletePlaylist') || 'Excluir Playlist'}
                          >
                            <Trash2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* OFFLINE MODE TAB */}
      {activeTab === 'offline' && (
        <div className="space-y-6">
          <div>
            <h2 className="font-serif font-bold text-2xl">
              {t('savedOfflineStories')}
            </h2>
            <p className="text-xs opacity-60 mt-0.5">{t('offlineAvailable')}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {offlineStories.length === 0 ? (
              <div className="col-span-full min-h-[240px] flex flex-col items-center justify-center text-center py-16 opacity-50 font-serif border border-dashed border-[#1A1A1A]/20 dark:border-white/20 rounded-2xl px-4">
                <Download className="w-6 h-6 opacity-60 mb-2 shrink-0" strokeWidth={1.75} />
                <span>{t('noOfflineStories')}</span>
              </div>
            ) : (
              offlineStories.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl flex items-center gap-4 paper-card"
                >
                  <div className="w-16 aspect-[2/3] bg-[#EAE8E2] dark:bg-[#2A2A2A] rounded-xl overflow-hidden shrink-0 feed-cover-frame">
                    <BookCoverImage
                      src={item.coverImage}
                      alt={item.title}
                      title={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-serif font-bold text-base truncate">
                      <TranslatedText text={item.title} />
                    </h3>
                    <p className="text-[10px] opacity-60 uppercase font-bold tracking-widest mt-1">
                      {item.totalPages} {t('pagesSaved')}
                    </p>
                    <div className="flex items-center gap-2 mt-3">
                      <Link
                        to={`${getStoryLink(item.id, item.title)}`}
                        className="min-h-[36px] inline-flex items-center px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest paper-btn-dark"
                      >
                        {t('readOffline')}
                      </Link>
                      <button
                        type="button"
                        onClick={async () => {
                          await removeOfflineStory(item.id);
                          await loadOfflineData();
                        }}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center p-1.5 rounded-full transition-colors duration-200 paper-btn-red shrink-0"
                        title={t('removeOffline')}
                        aria-label={t('removeOffline')}
                      >
                        <Trash2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* CREATE PLAYLIST MODAL */}
      {showCreatePlaylistModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('createPlaylist')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreatePlaylistModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
        >
          <div className="w-full max-w-md rounded-2xl p-6 space-y-4 paper-card">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif font-bold text-xl">
                {t('createPlaylist')}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreatePlaylistModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors duration-200"
                aria-label={t('cancel')}
                title={t('cancel')}
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            <div>
              <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60 mb-1">
                {t('playlistTitle')}
              </label>
              <input
                type="text"
                value={newPlaylistTitle || ''}
                onChange={(e) => setNewPlaylistTitle(e.target.value)}
                className="w-full p-3 text-xs rounded-xl focus:outline-none paper-card"
                placeholder="Ex: Melhores Romances de Fantasia"
              />
            </div>

            <div>
              <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60 mb-1">
                {t('playlistDescription')}
              </label>
              <textarea
                value={newPlaylistDesc || ''}
                onChange={(e) => setNewPlaylistDesc(e.target.value)}
                className="w-full p-3 text-xs rounded-xl focus:outline-none h-20 paper-card"
                placeholder="Descrição opcional..."
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="publicCheck"
                checked={newPlaylistPublic}
                onChange={(e) => setNewPlaylistPublic(e.target.checked)}
                className="rounded border-black/20"
              />
              <label
                htmlFor="publicCheck"
                className="text-xs font-bold uppercase tracking-wider opacity-80 cursor-pointer"
              >
                {t('isPublicList')}
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCreatePlaylistModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest paper-btn-light"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!newPlaylistTitle.trim()) return;
                  const newPl: ReadingList = {
                    id: `pl_${Date.now()}`,
                    title: newPlaylistTitle,
                    description: newPlaylistDesc,
                    userId: user?.uid || 'guest',
                    userName: profile?.username
                      ? `@${profile.username}`
                      : profile?.displayName || t('defaultReaderName'),
                    isPublic: newPlaylistPublic,
                    storyIds: [],
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  };
                  await createOrUpdatePlaylist(newPl);
                  if (user) {
                    unlockAchievement('playlist_curator', user.uid);
                  }
                  if (newPl.isPublic && user && profile) {
                    await logUserActivity({
                      uid: user.uid,
                      userName:
                        profile.displayName || profile.email.split('@')[0],
                      userUsername: profile.username || '',
                      userPhoto: profile.photoURL || '',
                      type: 'published',
                      title: `Criou a playlist pública "${newPl.title}"`,
                      targetId: newPl.id,
                      targetTitle: newPl.title,
                      createdAt: new Date().toISOString(),
                    });
                  }
                  setNewPlaylistTitle('');
                  setNewPlaylistDesc('');
                  setShowCreatePlaylistModal(false);
                  await loadPlaylistsData();
                }}
                className="min-h-[40px] px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest paper-btn-dark"
              >
                {t('saveChanges')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PLAYLIST DETAIL / MANAGE MODAL */}
      {selectedPlaylistForDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedPlaylistForDetail.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPlaylistForDetail(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
        >
          <div className="bg-white dark:bg-[#1A1A1A] w-full max-w-2xl rounded-2xl p-6 shadow-2xl border border-black/10 dark:border-white/10 space-y-6 max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex justify-between items-start pb-4 border-b border-black/10 dark:border-white/10">
              <div className="min-w-0 pr-2">
                <span className="text-[9px] bg-blue-500/10 text-blue-600 dark:text-blue-300 px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider">
                  Playlist
                </span>
                <h2 className="font-serif font-bold text-2xl mt-1">
                  {selectedPlaylistForDetail.title}
                </h2>
                <p className="text-xs opacity-60 mt-0.5">
                  {selectedPlaylistForDetail.description || t('noDescription')}
                </p>
                <p className="text-[10px] font-mono opacity-50 mt-1 uppercase">
                  {t('by')} {selectedPlaylistForDetail.userName} •{' '}
                  {t('storiesCount').replace(
                    '{count}',
                    String(selectedPlaylistForDetail.storyIds.length),
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlaylistForDetail(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors duration-200 shrink-0"
                aria-label="Fechar"
                title="Fechar"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            {/* Action Bar */}
            <div className="flex justify-between items-center gap-3">
              <h3 className="font-serif font-bold text-sm uppercase tracking-wider opacity-80">
                Histórias {t('included')}s (
                {selectedPlaylistForDetail.storyIds.length})
              </h3>
              {user?.uid === selectedPlaylistForDetail.userId && (
                <button
                  type="button"
                  onClick={() => {
                    setPlaylistPickerSearch('');
                    setShowAddStoriesToPlaylistModal(true);
                  }}
                  className="min-h-[40px] bg-[#1A1A1A] dark:bg-[#F5F5F0] text-white dark:text-[#1A1A1A] px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>{t('addStories')}</span>
                </button>
              )}
            </div>

            {/* Stories List inside Playlist */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1 custom-scrollbar min-h-[200px]">
              {selectedPlaylistForDetail.storyIds.length === 0 ? (
                <div className="min-h-[200px] flex flex-col items-center justify-center text-center py-12 border border-dashed border-black/10 dark:border-white/10 rounded-xl space-y-3">
                  <p className="text-sm opacity-60 font-serif">
                    {t('emptyPlaylist')}
                  </p>
                  {user?.uid === selectedPlaylistForDetail.userId && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlaylistPickerSearch('');
                        setShowAddStoriesToPlaylistModal(true);
                      }}
                      className="min-h-[40px] bg-blue-600 text-white px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      <span>{t('addStoriesNow')}</span>
                    </button>
                  )}
                </div>
              ) : (
                stories
                  .filter((s) =>
                    selectedPlaylistForDetail.storyIds.includes(s.id),
                  )
                  .map((s) => (
                    <div
                      key={s.id}
                      className="p-3 bg-[#F5F5F0] dark:bg-[#0A0A0A] rounded-xl border border-black/5 dark:border-white/5 flex items-center gap-3"
                    >
                      <div className="w-12 aspect-[2/3] bg-black/10 rounded-md overflow-hidden shrink-0">
                        <BookCoverImage
                          src={s.coverImage}
                          alt={s.title}
                          title={s.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-serif font-bold text-sm truncate">
                          {s.title}
                        </h4>
                        <p className="text-[10px] opacity-60 uppercase font-bold tracking-wider mt-0.5 truncate">
                          {s.author ? `Por ${s.author}` : ''}{' '}
                          {s.totalPages ? `• ${s.totalPages} págs` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          to={`${getStoryLink(s.id, s.title)}`}
                          className="min-w-[40px] min-h-[40px] p-2 bg-black/10 dark:bg-white/10 hover:bg-black/20 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors duration-200"
                          title="Ler História"
                          aria-label={`Ler ${s.title}`}
                        >
                          <BookOpen className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                        </Link>
                        {user?.uid === selectedPlaylistForDetail.userId && (
                          <button
                            type="button"
                            onClick={async () => {
                              const updated = await toggleStoryInPlaylist(
                                selectedPlaylistForDetail,
                                s.id,
                              );
                              setSelectedPlaylistForDetail(updated);
                              await loadPlaylistsData();
                            }}
                            className="min-w-[40px] min-h-[40px] p-2 text-red-500 hover:bg-red-500/10 rounded-lg text-xs font-bold flex items-center justify-center transition-colors duration-200"
                            title="Remover desta playlist"
                            aria-label={`Remover ${s.title} desta playlist`}
                          >
                            <Trash2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
              )}
            </div>

            {/* Footer */}
            <div className="pt-3 border-t border-black/10 dark:border-white/10 flex justify-between items-center">
              <div>
                {user?.uid === selectedPlaylistForDetail.userId && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmModalConfig({
                        isOpen: true,
                        title: t('deletePlaylist') || 'Excluir Playlist',
                        message: `Excluir a playlist "${selectedPlaylistForDetail.title}"?`,
                        onConfirm: async () => {
                          await deletePlaylist(selectedPlaylistForDetail.id);
                          setSelectedPlaylistForDetail(null);
                          await loadPlaylistsData();
                        },
                      });
                    }}
                    className="min-h-[40px] text-xs text-red-500 font-bold uppercase tracking-wider flex items-center gap-1.5 hover:underline"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>{t('deletePlaylist')}</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlaylistForDetail(null)}
                className="min-h-[40px] bg-[#1A1A1A] dark:bg-[#F5F5F0] text-white dark:text-[#1A1A1A] px-6 py-2.5 rounded-full text-xs font-bold uppercase tracking-widest"
              >
                Concluído
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STORY PICKER MODAL (Inside Playlist Detail) */}
      {showAddStoriesToPlaylistModal && selectedPlaylistForDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('selectStoriesToAdd')}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowAddStoriesToPlaylistModal(false);
            }
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in"
        >
          <div className="bg-white dark:bg-[#1A1A1A] w-full max-w-lg rounded-2xl p-6 shadow-2xl border border-black/10 dark:border-white/10 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center pb-2 border-b border-black/10 dark:border-white/10">
              <div className="min-w-0 pr-2">
                <h3 className="font-serif font-bold text-lg">
                  {t('selectStoriesToAdd')}
                </h3>
                <p className="text-[11px] opacity-60 truncate">
                  {selectedPlaylistForDetail.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddStoriesToPlaylistModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center p-1.5 rounded-full opacity-60 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-200 shrink-0"
                aria-label="Fechar"
                title="Fechar"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-40 shrink-0"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={playlistPickerSearch || ''}
                onChange={(e) => setPlaylistPickerSearch(e.target.value)}
                placeholder="Buscar histórias por título ou autor..."
                className="w-full pl-9 pr-3 py-2.5 text-xs bg-[#F5F5F0] dark:bg-[#0A0A0A] border border-black/10 dark:border-white/10 rounded-xl focus:outline-none"
              />
            </div>

            {/* List of Library Stories */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar min-h-[220px]">
              {stories
                .filter((s) => {
                  if (!playlistPickerSearch.trim()) return true;
                  const q = playlistPickerSearch.toLowerCase();
                  return (
                    s.title.toLowerCase().includes(q) ||
                    (s.author && s.author.toLowerCase().includes(q))
                  );
                })
                .map((s) => {
                  const isIncluded =
                    selectedPlaylistForDetail.storyIds.includes(s.id);
                  return (
                    <div
                      key={s.id}
                      className="p-2.5 bg-[#F5F5F0] dark:bg-[#0A0A0A] rounded-xl border border-black/5 dark:border-white/5 flex items-center gap-3"
                    >
                      <div className="w-10 aspect-[2/3] bg-black/10 rounded-md overflow-hidden shrink-0">
                        <BookCoverImage
                          src={s.coverImage}
                          alt={s.title}
                          title={s.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-serif font-bold text-xs truncate">
                          {s.title}
                        </h4>
                        <p className="text-[10px] opacity-50 truncate">
                          {s.author || t('unknownAuthor')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const updated = await toggleStoryInPlaylist(
                            selectedPlaylistForDetail,
                            s.id,
                          );
                          setSelectedPlaylistForDetail(updated);
                          await loadPlaylistsData();
                        }}
                        className={cn(
                          'min-h-[36px] px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors duration-200 flex items-center gap-1 shrink-0',
                          isIncluded
                            ? 'bg-emerald-500 text-white shadow-sm'
                            : 'bg-black/10 dark:bg-white/10 hover:bg-black/20 text-black dark:text-white',
                        )}
                      >
                        {isIncluded ? (
                          <>
                            <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>{t('included')}</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>{t('include')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>

            <div className="pt-2 border-t border-black/10 dark:border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => setShowAddStoriesToPlaylistModal(false)}
                className="min-h-[40px] bg-[#1A1A1A] dark:bg-[#F5F5F0] text-white dark:text-[#1A1A1A] px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest"
              >
                Concluído
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STORY CARD -> PLAYLIST SELECTOR MODAL */}
      {storyForPlaylistModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('addToPlaylist')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setStoryForPlaylistModal(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
        >
          <div className="bg-white dark:bg-[#1A1A1A] w-full max-w-md rounded-2xl p-6 shadow-2xl border border-black/10 dark:border-white/10 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-black/5 dark:border-white/5">
              <div className="min-w-0 pr-2">
                <h3 className="font-serif font-bold text-lg flex items-center gap-2">
                  <ListPlus className="w-5 h-5 text-blue-500 shrink-0" strokeWidth={1.75} />
                  <span>{t('addToPlaylist')}</span>
                </h3>
                <p className="text-[11px] opacity-60 truncate max-w-[280px]">
                  {storyForPlaylistModal.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStoryForPlaylistModal(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center p-1.5 rounded-full opacity-60 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-200 shrink-0"
                aria-label="Fechar"
                title="Fechar"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            {/* List of Playlists */}
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
              {playlists.length === 0 ? (
                <p className="text-xs opacity-60 italic text-center py-4">
                  {t('emptyPlaylist')}
                </p>
              ) : (
                playlists.map((pl) => {
                  const inPlaylist = pl.storyIds.includes(
                    storyForPlaylistModal.id,
                  );
                  return (
                    <div
                      key={pl.id}
                      className="p-3 bg-[#F5F5F0] dark:bg-[#0A0A0A] rounded-xl flex items-center justify-between border border-black/5 dark:border-white/5"
                    >
                      <div className="min-w-0 flex-1 pr-2">
                        <h4 className="font-serif font-bold text-xs truncate">
                          {pl.title}
                        </h4>
                        <p className="text-[10px] opacity-50 font-mono">
                          {t('storiesCount').replace(
                            '{count}',
                            String(pl.storyIds.length),
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const updated = await toggleStoryInPlaylist(
                            pl,
                            storyForPlaylistModal.id,
                          );
                          setPlaylists((prev) =>
                            prev.map((p) =>
                              p.id === updated.id ? updated : p,
                            ),
                          );
                        }}
                        className={cn(
                          'min-h-[36px] px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors duration-200 flex items-center gap-1 shrink-0',
                          inPlaylist
                            ? 'bg-emerald-500 text-white shadow-sm'
                            : 'bg-black/10 dark:bg-white/10 hover:bg-black/20 text-black dark:text-white',
                        )}
                      >
                        {inPlaylist ? (
                          <>
                            <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>{t('remove')}</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>{t('add')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Quick Inline New Playlist */}
            <div className="pt-2 border-t border-black/5 dark:border-white/5 space-y-2">
              <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                {t('createPlaylist')}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newPlaylistTitle || ''}
                  onChange={(e) => setNewPlaylistTitle(e.target.value)}
                  placeholder="Nome da nova playlist..."
                  className="flex-1 p-2.5 text-xs bg-[#F5F5F0] dark:bg-[#0A0A0A] border border-black/10 dark:border-white/10 rounded-xl focus:outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newPlaylistTitle.trim()) return;
                    const newPl: ReadingList = {
                      id: `pl_${Date.now()}`,
                      title: newPlaylistTitle,
                      description: 'Coleção de leituras',
                      userId: user?.uid || 'guest',
                      userName: profile?.username
                        ? `@${profile.username}`
                        : profile?.displayName || t('defaultReaderName'),
                      isPublic: true,
                      storyIds: [storyForPlaylistModal.id],
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                    };
                    await createOrUpdatePlaylist(newPl);
                    if (user) {
                      unlockAchievement('playlist_curator', user.uid);
                    }
                    if (user && profile) {
                      await logUserActivity({
                        uid: user.uid,
                        userName:
                          profile.displayName || profile.email.split('@')[0],
                        userUsername: profile.username || '',
                        userPhoto: profile.photoURL || '',
                        type: 'published',
                        title: `Criou a playlist pública "${newPl.title}"`,
                        targetId: newPl.id,
                        targetTitle: newPl.title,
                        createdAt: new Date().toISOString(),
                      });
                    }
                    setNewPlaylistTitle('');
                    await loadPlaylistsData();
                  }}
                  className="min-h-[40px] bg-[#1A1A1A] dark:bg-[#F5F5F0] text-white dark:text-[#1A1A1A] px-3 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider shrink-0"
                >
                  Criar & {t('include')}
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setStoryForPlaylistModal(null)}
                className="min-h-[40px] bg-[#1A1A1A] dark:bg-[#F5F5F0] text-white dark:text-[#1A1A1A] px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest"
              >
                Concluído
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmModalConfig.isOpen}
        title={confirmModalConfig.title}
        message={confirmModalConfig.message}
        onConfirm={confirmModalConfig.onConfirm}
        onCancel={() =>
          setConfirmModalConfig({ ...confirmModalConfig, isOpen: false })
        }
      />
    </div>
  );
}

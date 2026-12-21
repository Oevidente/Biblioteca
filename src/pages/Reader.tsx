import { useEffect, useState, useRef, useMemo, type FormEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  db,
  doc,
  getDoc,
  collection,
  addDoc,
  query,
  orderBy,
  getDocs,
  Timestamp,
  updateDoc,
  increment,
  setDoc,
  isFirestoreQuotaExceeded,
  markFirestoreQuotaExceeded,
  isFirestoreDailyWriteQuotaError,
} from '../lib/firebase';
import { updateMetaTags } from '../utils/metaUtils';
import {
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  Star,
  MessageSquare,
  CheckCircle,
  User as UserIcon,
  ArrowUp,
  Clock,
  Eye,
  Sun,
  Moon,
  Type,
  Download,
  Bookmark,
  FileText,
  Check,
  ListPlus,
  Plus,
  X,
  Languages,
  Heart,
  List,
  MoreHorizontal,
  Loader2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth, ADMIN_EMAIL } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import {
  saveStoryOffline,
  isStoryDownloaded,
  removeOfflineStory,
  getOfflineStory,
} from '../lib/offlineStorage';
import {
  getBookmarksAndNotes,
  saveBookmarkNote,
  deleteBookmarkNote,
  BookmarkNote,
} from '../lib/bookmarks';
import {
  fetchUserPlaylists,
  ReadingList,
  toggleStoryInPlaylist,
  createOrUpdatePlaylist,
} from '../lib/playlists';
import { unlockAchievement } from '../lib/achievements';
import { logUserActivity } from '../lib/social';
import { translateStoryPageHtmlDetailed } from '../lib/storyTranslator';
import { cleanStoryHtml } from '../lib/cleanStoryHtml';
import { TranslatedText } from '../components/TranslatedText';
import { StoryContent } from '../components/StoryContent';
import { BookCoverImage } from '../components/BookCoverImage';
import { extractStoryId } from '../utils/urlUtils';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function getOrCreateGuestId(): string {
  let guestId = localStorage.getItem('inkora_guest_id');
  if (!guestId) {
    guestId =
      'guest_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    try {
      localStorage.setItem('inkora_guest_id', guestId);
    } catch (e) {
      console.error('Failed to store guest_id in localStorage', e);
    }
  }
  return guestId;
}

function normalizeReaderPages(pages: { [pageIdx: number]: string }): string[] {
  const sortedKeys = Object.keys(pages)
    .map(Number)
    .sort((a, b) => a - b);

  const normalizedPages = sortedKeys.map((pageIndex) =>
    cleanStoryHtml(pages[pageIndex] || ''),
  );

  return normalizedPages.length > 0 ? normalizedPages : ['<p></p>'];
}

export interface StoryData {
  title: string;
  author?: string;
  totalPages: number;
  wordCount?: number;
  coverImage?: string;
  scheduledReleaseAt?: string;
  authorUid?: string;
  supporters?: string[] | string;
}

export interface ReaderPreviewData {
  id: string;
  story: StoryData;
  pages: string[];
}

interface CommentData {
  id: string;
  text: string;
  rating: number;
  userName?: string;
  status?: 'pending' | 'approved' | 'rejected' | 'hidden';
  createdAt: any;
}

export function Reader({
  previewData,
}: {
  previewData?: ReaderPreviewData;
} = {}) {
  const { id: urlId } = useParams<{ id: string }>();
  const id = previewData?.id || extractStoryId(urlId);

  const { user, profile } = useAuth();
  const { language, t } = useLanguage();

  const [story, setStory] = useState<StoryData | null>(() => {
    if (previewData?.story) return previewData.story;
    if (!id) return null;
    try {
      const cachedStories = localStorage.getItem('inkora_cached_stories');
      if (cachedStories) {
        const list = JSON.parse(cachedStories);
        const found = list.find((s: any) => s.id === id);
        if (found) return found as StoryData;
      }
    } catch {
      // ignore local cache read failure
    }
    return null;
  });
  const [loading, setLoading] = useState(() => !previewData && !story);
  const [currentPage, setCurrentPage] = useState(0);
  const [maxPage, setMaxPage] = useState(0);
  const maxPageRef = useRef<number>(0);
  const [pageContent, setPageContent] = useState<string>(
    previewData?.pages[0] || '',
  );
  const [loadingPage, setLoadingPage] = useState(false);
  const [showFormattingPanel, setShowFormattingPanel] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Story Translation State
  const [isTranslationEnabled, setIsTranslationEnabled] = useState<boolean>(
    () => {
      return localStorage.getItem('inkora_translate_story') === 'true';
    },
  );
  const [displayContent, setDisplayContent] = useState<string>('');
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [translationIncomplete, setTranslationIncomplete] = useState(false);
  const [translationRetryKey, setTranslationRetryKey] = useState(0);

  useEffect(() => {
    if (previewData) return;
    localStorage.setItem(
      'inkora_translate_story',
      isTranslationEnabled ? 'true' : 'false',
    );
  }, [isTranslationEnabled, previewData]);

  useEffect(() => {
    let isCancelled = false;

    async function processPageTranslation() {
      if (language !== 'pt' && isTranslationEnabled && pageContent) {
        // Limpa o texto da página anterior enquanto a nova é traduzida
        setDisplayContent('');
        setTranslationIncomplete(false);
        setIsTranslating(true);
        try {
          const { html, complete } = await translateStoryPageHtmlDetailed(
            pageContent,
            language as 'es' | 'en' | 'id' | 'zh',
            id || 'story',
            currentPage,
          );
          if (!isCancelled) {
            setDisplayContent(cleanStoryHtml(html));
            setTranslationIncomplete(!complete);
          }
        } catch (e) {
          console.error('Translation processing error:', e);
          if (!isCancelled) {
            setDisplayContent(cleanStoryHtml(pageContent));
            setTranslationIncomplete(true);
          }
        } finally {
          if (!isCancelled) {
            setIsTranslating(false);
          }
        }
      } else {
        setDisplayContent(cleanStoryHtml(pageContent));
        setTranslationIncomplete(false);
        setIsTranslating(false);
      }
    }

    processPageTranslation();

    return () => {
      isCancelled = true;
    };
  }, [
    pageContent,
    isTranslationEnabled,
    language,
    id,
    currentPage,
    translationRetryKey,
  ]);

  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [promptProgress, setPromptProgress] = useState<{ page: number } | null>(
    null,
  );
  const isInitialProgressLoaded = useRef(false);

  const [approvedComments, setApprovedComments] = useState<CommentData[]>([]);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [hasPassedHeader, setHasPassedHeader] = useState(false);
  const [isChromeVisible, setIsChromeVisible] = useState(true);
  const lastReaderScrollYRef = useRef(0);
  const tapCooldownRef = useRef(0);

  // Advanced Typography & Themes
  const [fontFamily, setFontFamily] = useState<
    'serif' | 'sans' | 'opendyslexic'
  >(() => {
    return (localStorage.getItem('inkora_font_family') as any) || 'serif';
  });
  const [marginSize, setMarginSize] = useState<'narrow' | 'normal' | 'wide'>(
    () => {
      return (localStorage.getItem('inkora_margin_size') as any) || 'normal';
    },
  );
  const [lineSpacing, setLineSpacing] = useState<
    'compact' | 'relaxed' | 'loose'
  >(() => {
    return (localStorage.getItem('inkora_line_spacing') as any) || 'relaxed';
  });

  // Offline and Bookmarks
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [notesList, setNotesList] = useState<BookmarkNote[]>([]);
  const [newNoteInput, setNewNoteInput] = useState('');
  const [showNotesDrawer, setShowNotesDrawer] = useState(false);

  // Playlists State
  const [showPlaylistModal, setShowPlaylistModal] = useState(false);
  const [playlists, setPlaylists] = useState<ReadingList[]>([]);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');

  // Table of Contents (Index) State across all pages
  interface TocHeadingItem {
    id: string;
    text: string;
    level: 1 | 2;
    pageIndex: number;
  }
  const [allPagesContent, setAllPagesContent] = useState<{
    [pageIdx: number]: string;
  }>({});
  const [readerPages, setReaderPages] = useState<{
    storyId: string;
    pages: string[];
  } | null>(null);
  const [tocHeadings, setTocHeadings] = useState<TocHeadingItem[]>([]);
  const [showTocSidebar, setShowTocSidebar] = useState<boolean>(
    () => !previewData && window.innerWidth >= 1280,
  );
  const [expandedTocSection, setExpandedTocSection] = useState<number | null>(
    null,
  );
  const pendingTocScrollRef = useRef<string | null>(null);

  useEffect(() => {
    const isModalOpen =
      showNotesDrawer ||
      showPlaylistModal ||
      (showTocSidebar && window.innerWidth < 768);
    if (!isModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [showNotesDrawer, showPlaylistModal, showTocSidebar]);

  useEffect(() => {
    if (!showMoreMenu && !showNotesDrawer && !showPlaylistModal && !showTocSidebar) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showPlaylistModal) {
        setShowPlaylistModal(false);
      } else if (showNotesDrawer) {
        setShowNotesDrawer(false);
      } else if (showMoreMenu) {
        setShowMoreMenu(false);
      } else if (showTocSidebar && window.innerWidth < 768) {
        setShowTocSidebar(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showMoreMenu, showNotesDrawer, showPlaylistModal, showTocSidebar]);

  const extractTocHeadingsFromPages = (
    pages: { [pageIdx: number]: string },
    totalPages?: number,
  ): TocHeadingItem[] => {
    const list: TocHeadingItem[] = [];
    const tempDiv = document.createElement('div');
    const totalP = totalPages || Object.keys(pages).length || 1;
    const seenTexts = new Set<string>();

    for (let p = 0; p < totalP; p++) {
      const html = pages[p];
      if (!html) continue;

      tempDiv.innerHTML = html;
      const els = tempDiv.querySelectorAll('h1, h2');

      els.forEach((el, hIdx) => {
        const htmlEl = el as HTMLElement;
        const text = htmlEl.innerText || htmlEl.textContent || '';
        const cleanedText = text.replace(/\s+/g, ' ').trim();
        const normalizedText = cleanedText.toLowerCase();

        if (!cleanedText || cleanedText.length < 3) return;
        if (story?.title) {
          const storyTitle = story.title
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
          if (normalizedText === storyTitle) return;
        }
        if (seenTexts.has(normalizedText)) return;

        seenTexts.add(normalizedText);
        list.push({
          id: `toc-p${p}-h${hIdx}`,
          text: cleanedText,
          level: htmlEl.tagName === 'H1' ? 1 : 2,
          pageIndex: p,
        });
      });
    }

    return list;
  };

  useEffect(() => {
    if (currentPage !== undefined && pageContent) {
      setAllPagesContent((prev) => ({ ...prev, [currentPage]: pageContent }));
    }
  }, [pageContent, currentPage]);

  useEffect(() => {
    async function loadAllStoryPages() {
      if (!id || !story) return;

      const applyReaderPages = (pagesMap: { [pageIdx: number]: string }) => {
        const normalizedPages = normalizeReaderPages(pagesMap);
        const normalizedMap = Object.fromEntries(
          normalizedPages.map((content, pageIndex) => [pageIndex, content]),
        );
        normalizedPages.forEach((content, pageIndex) => {
          try {
            sessionStorage.setItem(`page_cache_${id}_${pageIndex}`, content);
          } catch (e) {}
        });
        setReaderPages({ storyId: id, pages: normalizedPages });
        setAllPagesContent(normalizedMap);
        setTocHeadings(
          extractTocHeadingsFromPages(normalizedMap, normalizedPages.length),
        );
        setStory((previous) =>
          previous && previous.totalPages !== normalizedPages.length
            ? { ...previous, totalPages: normalizedPages.length }
            : previous,
        );
      };

      if (previewData) {
        const pagesMap = Object.fromEntries(
          previewData.pages.map((content, pageIndex) => [
            pageIndex,
            cleanStoryHtml(content),
          ]),
        );
        applyReaderPages(pagesMap);
        return;
      }
      const pagesMap: { [pageIdx: number]: string } = {};
      try {
        const offline = await getOfflineStory(id);
        if (offline && offline.pages && !navigator.onLine) {
          applyReaderPages(offline.pages);
          return;
        }
      } catch (e) {
        // ignore
      }

      try {
        const pSnap = await getDocs(
          query(collection(db, `stories/${id}/pages`), orderBy('index', 'asc')),
        );
        pSnap.forEach((d) => {
          const data = d.data();
          const idx =
            typeof data.index === 'number'
              ? data.index
              : parseInt(d.id, 10) || 0;
          pagesMap[idx] = cleanStoryHtml(data.content || '');
        });
        if (Object.keys(pagesMap).length === 0 && pageContent) {
          pagesMap[0] = cleanStoryHtml(pageContent);
        }
        applyReaderPages(pagesMap);
      } catch (e) {
        console.error('Error loading all pages for TOC:', e);
        if (pageContent) {
          const fallbackPages = { [currentPage]: cleanStoryHtml(pageContent) };
          setAllPagesContent(fallbackPages);
          setTocHeadings(
            extractTocHeadingsFromPages(
              fallbackPages,
              story?.totalPages || Object.keys(fallbackPages).length || 1,
            ),
          );
        }
      }
    }

    loadAllStoryPages();
  }, [id, story?.totalPages, previewData]);

  useEffect(() => {
    setTocHeadings(
      extractTocHeadingsFromPages(
        allPagesContent,
        story?.totalPages || Object.keys(allPagesContent).length || 1,
      ),
    );
  }, [allPagesContent, story?.totalPages]);

  const structuredToc = useMemo(() => {
    const result: { h1: TocHeadingItem; h2s: TocHeadingItem[] }[] = [];
    let currentH1: TocHeadingItem | null = null;
    let currentH2s: TocHeadingItem[] = [];

    tocHeadings.forEach((h) => {
      if (h.level === 1) {
        if (currentH1) {
          result.push({ h1: currentH1, h2s: currentH2s });
        }
        currentH1 = h;
        currentH2s = [];
      } else {
        if (currentH1) {
          currentH2s.push(h);
        } else {
          currentH1 = {
            id: `dummy-h1-${h.id}`,
            text: 'Início',
            level: 1,
            pageIndex: h.pageIndex,
          };
          currentH2s.push(h);
        }
      }
    });
    if (currentH1) {
      result.push({ h1: currentH1, h2s: currentH2s });
    }
    return result;
  }, [tocHeadings]);

  const handleTocClick = (h: TocHeadingItem) => {
    setShowTocSidebar(false);
    if (h.pageIndex !== currentPage) {
      pendingTocScrollRef.current = h.text;
      setCurrentPage(h.pageIndex);
    } else {
      setTimeout(() => {
        if (!containerRef.current) return;
        const els = containerRef.current.querySelectorAll('h1, h2');
        for (const el of Array.from(els)) {
          const htmlEl = el as HTMLElement;
          if ((htmlEl.textContent || '').trim() === h.text) {
            htmlEl.scrollIntoView({ behavior: getScrollBehavior(), block: 'start' });
            break;
          }
        }
      }, 50);
    }
  };

  useEffect(() => {
    if (pendingTocScrollRef.current && !loadingPage && displayContent) {
      const targetText = pendingTocScrollRef.current;
      pendingTocScrollRef.current = null;
      setTimeout(() => {
        if (!containerRef.current) return;
        const els = containerRef.current.querySelectorAll('h1, h2');
        for (const el of Array.from(els)) {
          const htmlEl = el as HTMLElement;
          if ((htmlEl.textContent || '').trim() === targetText) {
            htmlEl.scrollIntoView({ behavior: getScrollBehavior(), block: 'start' });
            break;
          }
        }
      }, 150);
    }
  }, [displayContent, loadingPage, currentPage]);

  const loadPlaylists = async () => {
    const list = await fetchUserPlaylists(user?.uid || 'guest');
    setPlaylists(list);
  };

  // Multi-criteria Ratings
  const [plotRating, setPlotRating] = useState(0);
  const [characterRating, setCharacterRating] = useState(0);
  const [writingRating, setWritingRating] = useState(0);

  // Reader-specific reading theme mode (light or dark)
  const [readerMode, setReaderMode] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('inkora_reader_mode');
      return saved === 'light' ? 'light' : 'dark';
    } catch (e) {
      return 'dark';
    }
  });

  useEffect(() => {
    if (previewData) return;
    try {
      localStorage.setItem('inkora_reader_mode', readerMode);
    } catch (e) {
      console.error('Error saving reader mode:', e);
    }
  }, [readerMode, previewData]);

  // Eye comfort blue filter intensity state (0 to 100)
  const [eyeComfortIntensity, setEyeComfortIntensity] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('inkora_eye_comfort_intensity');
      return saved !== null ? Math.min(100, Math.max(0, Number(saved))) : 0;
    } catch (e) {
      return 0;
    }
  });

  useEffect(() => {
    if (previewData) return;
    localStorage.setItem('inkora_font_family', fontFamily);
  }, [fontFamily, user, previewData]);

  useEffect(() => {
    if (previewData) return;
    localStorage.setItem('inkora_margin_size', marginSize);
  }, [marginSize, previewData]);

  useEffect(() => {
    if (previewData) return;
    localStorage.setItem('inkora_line_spacing', lineSpacing);
  }, [lineSpacing, previewData]);

  useEffect(() => {
    if (id && !previewData) {
      isStoryDownloaded(id).then(setIsDownloaded);
      setNotesList(getBookmarksAndNotes(id));
      unlockAchievement('first_page', user?.uid);

      // Check night owl achievement
      const currentHour = new Date().getHours();
      if (currentHour >= 0 && currentHour < 5) {
        unlockAchievement('night_owl', user?.uid);
      }
    }
  }, [id, user, previewData]);

  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (previewData) return;
    try {
      localStorage.setItem(
        'inkora_eye_comfort_intensity',
        eyeComfortIntensity.toString(),
      );
    } catch (e) {
      console.error('Error saving eye comfort intensity:', e);
    }
  }, [eyeComfortIntensity, previewData]);

  const getScrollBehavior = (): ScrollBehavior =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';

  // Monitor scroll height to show/hide reader chrome, "return to top" button and update progress
  useEffect(() => {
    let rafId = 0;
    lastReaderScrollYRef.current = window.scrollY;

    const updateScrollState = () => {
      rafId = 0;
      const currentY = window.scrollY;
      const docHeight =
        document.documentElement.scrollHeight -
        document.documentElement.clientHeight;

      setShowScrollTop((prev) => {
        const next = currentY > 400;
        return prev === next ? prev : next;
      });

      const passed = !previewData && currentY > 260;
      setHasPassedHeader((prev) => (prev === passed ? prev : passed));

      const isAtChapterEnd = docHeight > 120 && currentY >= docHeight - 100;
      const delta = currentY - lastReaderScrollYRef.current;

      if (!passed || isAtChapterEnd) {
        setIsChromeVisible((prev) => (prev ? prev : true));
      } else if (delta > 8 && Date.now() > tapCooldownRef.current) {
        setIsChromeVisible((prev) => (prev ? false : prev));
      } else if (delta < -8) {
        setIsChromeVisible((prev) => (prev ? prev : true));
      }
      lastReaderScrollYRef.current = currentY;

      if (story && story.totalPages > 0) {
        const currentScrollPercent =
          docHeight > 0 ? currentY / docHeight : 1;
        const overallProgress =
          ((currentPage + currentScrollPercent) / story.totalPages) * 100;
        setScrollProgress(Math.min(Math.max(overallProgress, 0), 100));
      }
    };
    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateScrollState);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    updateScrollState(); // Initial check
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [currentPage, story, previewData]);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: getScrollBehavior() });
  };

  const handleReadingSurfaceClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (previewData || !hasPassedHeader) return;
    const selection = window.getSelection()?.toString().trim();
    if (selection) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'a, button, input, select, textarea, img, [role="button"], [role="dialog"]',
      )
    ) {
      return;
    }
    if (showMoreMenu) {
      setShowMoreMenu(false);
      return;
    }
    if (showFormattingPanel) {
      setShowFormattingPanel(false);
      return;
    }
    tapCooldownRef.current = Date.now() + 260;
    setIsChromeVisible((prev) => !prev);
  };

  // Load Story metadata & saved progress
  useEffect(() => {
    if (previewData) return;
    async function loadStory() {
      if (!id) return;
      isInitialProgressLoaded.current = false;

      // Check local inkora_cached_stories first for immediate render
      let cachedTotalPages = 1;
      try {
        const cachedStories = localStorage.getItem('inkora_cached_stories');
        if (cachedStories) {
          const list = JSON.parse(cachedStories);
          const found = list.find((s: any) => s.id === id);
          if (found) {
            setStory(found);
            cachedTotalPages = found.totalPages || 1;
            setLoading(false);
          }
        }
      } catch (e) {
        console.error(e);
      }

      try {
        const docRef = doc(db, 'stories', id);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data() as StoryData;
          setStory(data);

          // Check progress in Firestore if user is logged in or is a visitor
          let savedPage = 0;
          let savedMaxPage = 0;
          const targetUid = user ? user.uid : getOrCreateGuestId();
          if (targetUid) {
            try {
              const progRef = doc(db, `users/${targetUid}/progress`, id);
              const progSnap = await getDoc(progRef);
              if (progSnap.exists()) {
                const pData = progSnap.data();
                if (typeof pData.page === 'number') {
                  savedPage = pData.page;
                }
                if (typeof pData.maxPage === 'number') {
                  savedMaxPage = pData.maxPage;
                } else {
                  savedMaxPage = savedPage;
                }
              }
            } catch (e) {
              console.error('Error loading progress from Firestore:', e);
            }
          }

          // Fallback to localStorage for guests if Firestore load yielded nothing
          if (!user && savedPage === 0) {
            try {
              const localMaxStr = localStorage.getItem(`max_page_${id}`);
              if (localMaxStr) {
                savedMaxPage = parseInt(localMaxStr, 10) || 0;
              }
            } catch (e) {
              console.error(e);
            }
          }

          if (savedPage > savedMaxPage) {
            savedMaxPage = savedPage;
          }

          if (savedMaxPage > 0) {
            setMaxPage(savedMaxPage);
            maxPageRef.current = savedMaxPage;
          }

          if (savedPage === 0) {
            const savedStr = localStorage.getItem(`progress_${id}`);
            if (savedStr) {
              savedPage = parseInt(savedStr, 10) || 0;
              if (savedPage > maxPageRef.current) {
                maxPageRef.current = savedPage;
                setMaxPage(savedPage);
              }
            }
          }

          const totalP = data.totalPages || cachedTotalPages || 1;
          if (savedPage > 0 && savedPage < totalP) {
            setCurrentPage(savedPage);
            setPromptProgress({ page: savedPage });
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        isInitialProgressLoaded.current = true;
        setLoading(false);
      }
    }

    loadStory();
  }, [id, user, previewData]);

  // Update Document & Social Meta Tags when Story loads
  useEffect(() => {
    if (previewData) return;
    if (story) {
      updateMetaTags({
        title: story.title,
        description: `Leia "${story.title}" ${story.author ? `por ${story.author}` : ''} no INKORA.`,
        image:
          story.coverImage ||
          'https://oevidente.github.io/Biblioteca/icons/og-image-v2.png',
        url: window.location.href,
      });
    } else {
      updateMetaTags({});
    }
    return () => {
      updateMetaTags({});
    };
  }, [story, previewData]);

  // Load Page Content
  useEffect(() => {
    async function loadPage() {
      if (!id || !story) return;
      if (readerPages?.storyId === id) {
        setPageContent(
          cleanStoryHtml(readerPages.pages[currentPage] || '<p></p>'),
        );
        setLoadingPage(false);
        return;
      }
      if (previewData) {
        setPageContent(
          cleanStoryHtml(previewData.pages[currentPage] || '<p></p>'),
        );
        setLoadingPage(false);
        return;
      }

      const cacheKey = `page_cache_${id}_${currentPage}`;
      const cachedPage = sessionStorage.getItem(cacheKey);
      if (cachedPage) {
        const cleanCached = cleanStoryHtml(cachedPage);
        setPageContent(cleanCached);
        setLoadingPage(false);
      } else {
        setPageContent('');
        setDisplayContent('');
        setLoadingPage(true);
      }

      try {
        const pageRef = doc(db, `stories/${id}/pages`, currentPage.toString());
        const pageSnap = await getDoc(pageRef);
        if (pageSnap.exists()) {
          const content = cleanStoryHtml(pageSnap.data().content || '');
          setPageContent(content);
          try {
            sessionStorage.setItem(cacheKey, content);
          } catch (e) {
            console.error(e);
          }
        } else {
          setPageContent('<p>' + t('pageNotFound') + '</p>');
        }
      } catch (err) {
        console.error(err);
        if (!cachedPage) {
          setPageContent('<p>' + t('errorLoadingPage') + '</p>');
        }
      } finally {
        setLoadingPage(false);
      }
    }

    loadPage();
  }, [id, currentPage, story, previewData, readerPages]);

  // Load Approved Comments ONLY
  useEffect(() => {
    async function loadApprovedComments() {
      if (!id || previewData) return;
      try {
        const commentsRef = collection(db, `stories/${id}/comments`);
        const q = query(commentsRef, orderBy('createdAt', 'desc'));
        const snap = await getDocs(q);
        const list: CommentData[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          // Filter ONLY approved comments for public view
          if (data.status === 'approved') {
            list.push({
              id: docSnap.id,
              text: data.text,
              rating: data.rating,
              userName: data.userName || t('reader'),
              status: data.status,
              createdAt: data.createdAt,
            });
          }
        });
        setApprovedComments(list);
      } catch (err) {
        console.error('Error loading comments:', err);
      }
    }

    loadApprovedComments();
  }, [id, submitted, previewData]);

  // Save Progress as user turns pages
  useEffect(() => {
    if (previewData) return;
    const currentMax = Math.max(maxPageRef.current, currentPage);
    maxPageRef.current = currentMax;
    setMaxPage(currentMax);

    if (!story || !id || !isInitialProgressLoaded.current) return;
    window.scrollTo({ top: 0, behavior: getScrollBehavior() });
    setHasPassedHeader(false);
    setIsChromeVisible(true);

    // 1. Save local progress
    localStorage.setItem(`progress_${id}`, currentPage.toString());
    localStorage.setItem(`max_page_${id}`, currentMax.toString());

    // 2. Save reading history
    try {
      const historyStr = localStorage.getItem('reading_history');
      let history: any[] = historyStr ? JSON.parse(historyStr) : [];
      history = history.filter((h) => h.id !== id);
      history.unshift({
        id,
        title: story.title || 'Sem título',
        coverImage: story.coverImage || '',
        page: currentPage || 0,
        totalPages: story.totalPages || 0,
        timestamp: new Date().toISOString(),
      });
      localStorage.setItem(
        'reading_history',
        JSON.stringify(history.slice(0, 50)),
      );
    } catch (e) {
      console.error(e);
    }

    // 3. Save progress to Firestore ONLY for logged in users (guests use 100% localStorage to preserve Firestore quota)
    if (!user || isFirestoreQuotaExceeded()) return;

    const timer = setTimeout(() => {
      if (!user || !story || isFirestoreQuotaExceeded()) return;
      const progRef = doc(db, `users/${user.uid}/progress`, id);
      setDoc(
        progRef,
        {
          storyId: id,
          storyTitle: story.title || 'Sem título',
          coverImage: story.coverImage || '',
          page: currentPage || 0,
          maxPage: currentMax,
          totalPages: story.totalPages ?? 0,
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      )
        .then(() => {
          // Log start of reading activity once per story session for logged in user
          if (user) {
            const localReadLogKey = `has_logged_read_${user.uid}_${id}`;
            if (
              !localStorage.getItem(localReadLogKey) &&
              profile &&
              !isFirestoreQuotaExceeded()
            ) {
              logUserActivity({
                uid: user.uid,
                userName: profile.displayName || profile.email.split('@')[0],
                userUsername: profile.username || '',
                userPhoto: profile.photoURL || '',
                type: 'read',
                title: `Começou a ler a história "${story.title}"`,
                targetId: id,
                targetTitle: story.title,
                createdAt: new Date().toISOString(),
              }).catch((actErr) => {
                if (isFirestoreDailyWriteQuotaError(actErr))
                  markFirestoreQuotaExceeded();
              });
              localStorage.setItem(localReadLogKey, 'true');
            }
          }
        })
        .catch((err) => {
          if (isFirestoreDailyWriteQuotaError(err)) {
            markFirestoreQuotaExceeded();
            console.warn(
              'Firestore write quota exceeded; reading progress saved in localStorage.',
            );
          } else {
            console.error('Error saving progress to Firestore:', err);
          }
        });
    }, 12000);

    return () => clearTimeout(timer);
  }, [currentPage, story, id, user, profile, previewData]);

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      window.dispatchEvent(
        new CustomEvent('open-auth-modal', { detail: { mode: 'login' } }),
      );
      return;
    }
    if (!id || rating === 0) return;
    setIsSubmitting(true);
    try {
      const userName = profile?.username
        ? `@${profile.username}`
        : profile?.displayName || user?.email?.split('@')[0] || t('reader');

      // Save comment with pending approval status
      await addDoc(collection(db, `stories/${id}/comments`), {
        text: comment.trim(),
        rating,
        userId: user.uid,
        userName,
        userEmail: user?.email || '',
        status: 'pending', // MUST BE APPROVED BY ADMIN
        createdAt: Timestamp.now(),
      });

      // Update story rating totals
      const storyRef = doc(db, 'stories', id);
      await updateDoc(storyRef, {
        rating: increment(rating),
        ratingsCount: increment(1),
      });

      if (user && profile && story) {
        await logUserActivity({
          uid: user.uid,
          userName: profile.displayName || profile.email.split('@')[0],
          userUsername: profile.username || '',
          userPhoto: profile.photoURL || '',
          type: 'comment',
          title: `Avaliou a história "${story.title}" com ${rating} estrelas`,
          targetId: id,
          targetTitle: story.title,
          details: comment.trim() || undefined,
          createdAt: new Date().toISOString(),
        });
      }

      unlockAchievement('first_review', user?.uid);

      setSubmitted(true);
    } catch (err) {
      console.error(err);
      alert(t('errorSubmitReview'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4">
        <div className="w-10 h-10 border-4 border-[#1A1A1A] dark:border-[#F5F5F0] border-t-transparent rounded-full animate-spin"></div>
        <div className="font-serif text-sm opacity-60">{t('loadingStory')}</div>
      </div>
    );
  }

  if (!story) {
    return (
      <div className="text-center py-20 font-serif space-y-4">
        <p className="text-xl">{t('storyNotFound')}</p>
        <Link
          to="/"
          className="inline-block font-bold text-xs uppercase tracking-widest border-b border-current pb-1"
        >
          {t('backToLibrary')}
        </Link>
      </div>
    );
  }

  // Check scheduled release constraints
  const isScheduledFuture =
    story.scheduledReleaseAt &&
    new Date(story.scheduledReleaseAt).getTime() > Date.now();
  const isAdmin =
    profile?.role === 'admin' ||
    (user?.email || '').toLowerCase().trim() === ADMIN_EMAIL;
  const isAuthor = story.authorUid === user?.uid;

  if (isScheduledFuture && !isAdmin && !isAuthor) {
    const releaseDate = new Date(story.scheduledReleaseAt!);
    return (
      <div className="max-w-[600px] mx-auto py-20 px-6 text-center font-serif space-y-6 animate-in fade-in duration-200">
        <div className="w-16 h-16 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
          <Clock className="w-8 h-8" strokeWidth={1.75} />
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold text-[#1A1A1A] dark:text-[#F5F5F0]">
          <TranslatedText text={story.title} />
        </h2>
        {story.author && (
          <p className="text-xs uppercase font-bold tracking-widest opacity-60">
            {t('by')} {story.author}
          </p>
        )}
        <div className="h-[1px] w-12 bg-[#1A1A1A]/10 dark:bg-white/10 mx-auto my-4"></div>
        <p className="text-sm text-[#1A1A1A]/70 dark:text-[#F5F5F0]/70 leading-relaxed max-w-md mx-auto">
          Esta obra está agendada e será lançada em breve! Prepare-se para
          embarcar nesta leitura no dia:
        </p>
        <div className="inline-block px-4 py-2 bg-blue-500/10 text-blue-800 dark:text-blue-400 border border-blue-500/20 rounded-xl font-mono text-sm font-bold">
          {releaseDate.toLocaleString()}
        </div>
        <div className="pt-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs uppercase font-bold tracking-widest border-b border-current pb-1 hover:opacity-80 transition-opacity"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('backToLibrary')}
          </Link>
        </div>
      </div>
    );
  }

  const hasNext = currentPage < (story?.totalPages || 1) - 1;
  const hasPrev = currentPage > 0;
  const effectiveChromeVisible =
    isChromeVisible ||
    showFormattingPanel ||
    showMoreMenu ||
    showNotesDrawer ||
    showPlaylistModal;

  const moreMenuContent = !previewData && (
    <>
      {/* Offline Download Option */}
      <button
        type="button"
        onClick={async () => {
          setShowMoreMenu(false);
          if (!user) {
            window.dispatchEvent(
              new CustomEvent('open-auth-modal', {
                detail: { mode: 'login' },
              }),
            );
            return;
          }
          if (!id || !story) return;
          if (isDownloaded) {
            await removeOfflineStory(id);
            setIsDownloaded(false);
          } else {
            setIsDownloading(true);
            const pagesMap: { [pageIndex: number]: string } = {};
            try {
              const pSnap = await getDocs(
                query(
                  collection(db, `stories/${id}/pages`),
                  orderBy('index', 'asc'),
                ),
              );
              pSnap.docs.forEach((d) => {
                const data = d.data();
                pagesMap[data.index || 0] = cleanStoryHtml(data.content || '');
              });
              await saveStoryOffline({
                id,
                title: story.title,
                author: story.author,
                coverImage: story.coverImage,
                totalPages: story.totalPages,
                wordCount: story.wordCount,
                pages: pagesMap,
                downloadedAt: new Date().toISOString(),
              });
              setIsDownloaded(true);
            } catch (e) {
              console.error('Error saving offline:', e);
            } finally {
              setIsDownloading(false);
            }
          }
        }}
        disabled={isDownloading}
        className={cn(
          'w-full min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-bold transition-colors duration-200 flex items-center gap-3 text-left',
          isDownloaded
            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            : 'hover:bg-black/5 dark:hover:bg-white/5 opacity-85 hover:opacity-100 text-[#1A1A1A] dark:text-[#F5F5F0]',
        )}
      >
        <Download className="w-4 h-4 shrink-0 text-emerald-500" strokeWidth={1.75} />
        <span className="truncate">
          {isDownloading
            ? '...'
            : isDownloaded
              ? t('downloadedOffline')
              : t('downloadForOffline')}
        </span>
      </button>

      {/* Add to Playlist Option */}
      <button
        type="button"
        onClick={() => {
          setShowMoreMenu(false);
          if (!user) {
            window.dispatchEvent(
              new CustomEvent('open-auth-modal', {
                detail: { mode: 'login' },
              }),
            );
            return;
          }
          loadPlaylists();
          setShowPlaylistModal(true);
        }}
        className="w-full min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-bold hover:bg-black/5 dark:hover:bg-white/5 opacity-85 hover:opacity-100 transition-colors duration-200 flex items-center gap-3 text-left text-[#1A1A1A] dark:text-[#F5F5F0]"
      >
        <ListPlus className="w-4 h-4 text-blue-500 shrink-0" strokeWidth={1.75} />
        <span>{t('addToPlaylist')}</span>
      </button>

      {/* Translation Toggle Option */}
      {language !== 'pt' && (
        <button
          type="button"
          onClick={() => {
            setShowMoreMenu(false);
            setIsTranslationEnabled(!isTranslationEnabled);
          }}
          className={cn(
            'w-full min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-bold transition-colors duration-200 flex items-center gap-3 text-left',
            isTranslationEnabled
              ? 'bg-violet-500/10 text-violet-700 dark:text-violet-300 font-extrabold'
              : 'hover:bg-black/5 dark:hover:bg-white/5 opacity-85 hover:opacity-100 text-[#1A1A1A] dark:text-[#F5F5F0]',
          )}
        >
          <Languages className="w-4 h-4 shrink-0 text-violet-400" strokeWidth={1.75} />
          <span className="truncate">
            {isTranslationEnabled
              ? t('showOriginalText')
              : t('translateStory')}
          </span>
        </button>
      )}
    </>
  );

  const formattingPanelContent = (
    <>
      {/* 1. Font Family */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-black/5 dark:border-white/5">
        <div className="flex items-center gap-2 shrink-0">
          <Type className="w-4 h-4 opacity-80 text-blue-400" strokeWidth={1.75} />
          <span className="text-xs font-bold uppercase tracking-wider opacity-70">
            {t('fontFamily')}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl w-full sm:w-auto paper-card">
          <button
            type="button"
            onClick={() => setFontFamily('serif')}
            aria-pressed={fontFamily === 'serif'}
            className={cn(
              'flex-1 min-w-[80px] min-h-[44px] sm:flex-none px-3 py-1.5 rounded-lg text-xs font-serif font-bold transition-colors duration-200 text-center',
              fontFamily === 'serif'
                ? 'paper-btn-dark shadow-sm'
                : 'opacity-60 hover:opacity-100 text-[#1A1A1A] dark:text-[#F5F5F0]',
            )}
          >
            Serif
          </button>
          <button
            type="button"
            onClick={() => setFontFamily('sans')}
            aria-pressed={fontFamily === 'sans'}
            className={cn(
              'flex-1 min-w-[80px] min-h-[44px] sm:flex-none px-3 py-1.5 rounded-lg text-xs font-sans font-bold transition-colors duration-200 text-center',
              fontFamily === 'sans'
                ? 'paper-btn-dark shadow-sm'
                : 'opacity-60 hover:opacity-100 text-[#1A1A1A] dark:text-[#F5F5F0]',
            )}
          >
            Sans
          </button>
          <button
            type="button"
            onClick={() => setFontFamily('opendyslexic')}
            aria-pressed={fontFamily === 'opendyslexic'}
            className={cn(
              'flex-1 min-w-[100px] min-h-[44px] sm:flex-none px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors duration-200 font-opendyslexic text-center truncate',
              fontFamily === 'opendyslexic'
                ? 'paper-btn-accent font-extrabold shadow-sm'
                : 'opacity-70 hover:opacity-100 text-[#1A1A1A] dark:text-[#F5F5F0]',
            )}
            title={t('openDyslexic')}
          >
            Dyslexic
          </button>
        </div>
      </div>

      {/* 2. Reading Theme */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-black/5 dark:border-white/5">
        <div className="flex items-center gap-2 shrink-0">
          {readerMode === 'dark' ? (
            <Moon className="w-4 h-4 opacity-60 text-indigo-400" strokeWidth={1.75} />
          ) : (
            <Sun className="w-4 h-4 opacity-60 text-blue-500" strokeWidth={1.75} />
          )}
          <span className="text-xs font-bold uppercase tracking-wider opacity-70">
            {t('readingTheme')}
          </span>
        </div>
        <div className="flex items-center gap-1.5 p-1 rounded-xl w-full sm:w-auto paper-card">
          <button
            type="button"
            onClick={() => setReaderMode('light')}
            aria-pressed={readerMode === 'light'}
            className={cn(
              'flex-1 min-w-[100px] min-h-[44px] sm:flex-none px-3 py-1.5 rounded-lg text-xs font-bold transition-colors duration-200 text-center flex items-center justify-center gap-1.5',
              readerMode === 'light'
                ? 'bg-blue-100 text-blue-900 border border-blue-200 shadow-sm'
                : 'opacity-60 hover:opacity-100 text-[#1A1A1A] dark:text-[#F5F5F0]',
            )}
          >
            <Sun
              className={cn(
                'w-3.5 h-3.5 text-blue-500',
                readerMode === 'light' && 'fill-blue-500/20',
              )}
              strokeWidth={readerMode === 'light' ? 2.25 : 1.75}
            />
            <span>{t('lightTheme').split(' ')[0]}</span>
          </button>
          <button
            type="button"
            onClick={() => setReaderMode('dark')}
            aria-pressed={readerMode === 'dark'}
            className={cn(
              'flex-1 min-w-[100px] min-h-[44px] sm:flex-none px-3 py-1.5 rounded-lg text-xs font-bold transition-colors duration-200 text-center flex items-center justify-center gap-1.5',
              readerMode === 'dark'
                ? 'paper-btn-dark shadow-sm'
                : 'opacity-60 hover:opacity-100 text-[#1A1A1A] dark:text-[#F5F5F0]',
            )}
          >
            <Moon
              className={cn(
                'w-3.5 h-3.5 text-indigo-300',
                readerMode === 'dark' && 'fill-indigo-300/20',
              )}
              strokeWidth={readerMode === 'dark' ? 2.25 : 1.75}
            />
            <span>{t('darkTheme').split(' ')[0]}</span>
          </button>
        </div>
      </div>

      {/* 3. Margins & Line Spacing */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-black/5 dark:border-white/5 font-sans">
        {/* Margins */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 flex-1">
          <span className="text-xs font-bold uppercase tracking-wider opacity-70">
            {t('marginSize')}
          </span>
          <div className="flex items-center gap-1 p-1 rounded-xl paper-card w-full sm:w-auto">
            {[
              { label: t('narrowMargin'), val: 'narrow' },
              { label: t('normalMargin'), val: 'normal' },
              { label: t('wideMargin'), val: 'wide' },
            ].map((m) => (
              <button
                key={m.val}
                type="button"
                onClick={() => setMarginSize(m.val as any)}
                aria-pressed={marginSize === m.val}
                className={cn(
                  'flex-1 sm:flex-none min-h-[44px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors duration-200',
                  marginSize === m.val
                    ? 'paper-btn-dark shadow-sm'
                    : 'opacity-60 hover:opacity-100 text-[#1A1A1A] dark:text-[#F5F5F0]',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Line Spacing */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 flex-1 font-sans">
          <span className="text-xs font-bold uppercase tracking-wider opacity-70">
            {t('lineSpacing')}
          </span>
          <div className="flex items-center gap-1 p-1 rounded-xl paper-card w-full sm:w-auto">
            {[
              { label: '1.4', val: 'compact' },
              { label: '1.8', val: 'relaxed' },
              { label: '2.2', val: 'loose' },
            ].map((ls) => (
              <button
                key={ls.val}
                type="button"
                onClick={() => setLineSpacing(ls.val as any)}
                aria-pressed={lineSpacing === ls.val}
                className={cn(
                  'flex-1 sm:flex-none min-h-[44px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors duration-200',
                  lineSpacing === ls.val
                    ? 'paper-btn-dark shadow-sm'
                    : 'opacity-60 hover:opacity-100 text-[#1A1A1A] dark:text-[#F5F5F0]',
                )}
              >
                {ls.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4. Eye Comfort */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3 font-sans">
        <div className="flex items-center gap-2.5 w-full md:w-auto min-w-0">
          <div
            className={cn(
              'p-2 rounded-xl transition-colors shrink-0 flex items-center justify-center',
              eyeComfortIntensity > 0
                ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
                : 'bg-[#1A1A1A]/5 dark:bg-white/5 opacity-60',
            )}
          >
            <Eye className="w-4 h-4" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold font-serif uppercase tracking-wider">
                {t('eyeComfort')}
              </h3>
              {eyeComfortIntensity > 0 && (
                <span className="text-[9px] bg-amber-400/25 text-amber-900 dark:text-amber-200 font-mono font-bold px-2 py-0.5 rounded-full">
                  {eyeComfortIntensity}%
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto min-w-0">
          {/* Slider */}
          <div className="flex items-center gap-2.5 w-full sm:flex-1 sm:min-w-[180px] min-h-[44px] px-3 py-1.5 rounded-xl paper-card">
            <Sun className="w-3.5 h-3.5 opacity-60 shrink-0 text-amber-500" strokeWidth={1.75} />
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={eyeComfortIntensity}
              onChange={(e) => setEyeComfortIntensity(Number(e.target.value))}
              className="w-full h-1.5 bg-[#1A1A1A]/10 dark:bg-white/20 rounded-lg appearance-none cursor-pointer accent-amber-500"
              title={t('filterIntensity')}
              aria-label={t('filterIntensity')}
            />
            <span className="text-[10px] font-mono font-bold w-9 text-right shrink-0">
              {eyeComfortIntensity}%
            </span>
          </div>

          {/* Quick Presets */}
          <div className="flex items-center gap-1 w-full sm:w-auto justify-start sm:justify-end">
            {[
              { label: t('off'), val: 0 },
              { label: '25%', val: 25 },
              { label: '50%', val: 50 },
              { label: '75%', val: 75 },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => setEyeComfortIntensity(preset.val)}
                aria-pressed={eyeComfortIntensity === preset.val}
                className={cn(
                  'flex-1 sm:flex-none min-h-[44px] text-[9px] font-bold uppercase tracking-wider px-2.5 py-1.5 rounded-lg transition-colors duration-200',
                  eyeComfortIntensity === preset.val
                    ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/40 font-extrabold shadow-sm'
                    : 'opacity-70 hover:opacity-100 paper-btn-light text-[#1A1A1A] dark:text-[#F5F5F0]',
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="max-w-[1280px] mx-auto pb-safe-floating pt-4 relative">
      {/* Floating TOC Sidebar Trigger Button (when closed on desktop) */}
      {!previewData && !showTocSidebar && (
        <button
          type="button"
          onClick={() => setShowTocSidebar(true)}
          className="fixed left-4 top-32 z-40 hidden xl:flex items-center gap-2 min-h-[44px] px-3.5 py-2.5 rounded-2xl paper-card shadow-lg hover:scale-105 transition-transform duration-200 text-xs font-bold uppercase tracking-wider"
          title={t('tableOfContents')}
          aria-label={t('tableOfContents')}
        >
          <List className="w-4 h-4 text-blue-400" strokeWidth={1.75} />
          <span>{t('tableOfContents')}</span>
        </button>
      )}

      {/* Floating Side Index Menu (Table of Contents) */}
      <AnimatePresence>
        {showTocSidebar && (
          <motion.aside
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="fixed left-4 xl:left-8 top-28 w-72 max-h-[72vh] overflow-y-auto z-40 p-5 rounded-2xl paper-card shadow-2xl hidden md:block custom-scrollbar"
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-black/5 dark:border-white/5">
              <div className="flex items-center gap-2">
                <List className="w-4 h-4 text-blue-400 shrink-0" strokeWidth={1.75} />
                <h3 className="font-serif font-bold text-xs uppercase tracking-wider">
                  {t('tableOfContents')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTocSidebar(false)}
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl opacity-60 hover:opacity-100"
                title={t('close')}
                aria-label={t('close')}
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="space-y-3">
              {structuredToc.length === 0 ? (
                <p className="text-[11px] opacity-50 font-serif italic text-center py-6">
                  {t('noHeadings')}
                </p>
              ) : (
                structuredToc.map((section, sIdx) => (
                  <div
                    key={sIdx}
                    className="space-y-1.5"
                    onMouseEnter={() => setExpandedTocSection(sIdx)}
                    onMouseLeave={() => setExpandedTocSection(null)}
                  >
                    {/* H1 Title */}
                    <button
                      onClick={() => {
                        setExpandedTocSection(sIdx);
                        handleTocClick(section.h1);
                      }}
                      onFocus={() => setExpandedTocSection(sIdx)}
                      onBlur={() => setExpandedTocSection(null)}
                      className="w-full text-left font-serif font-bold text-xs hover:text-blue-500 dark:hover:text-blue-300 transition-colors flex items-start gap-1.5 py-1 px-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5"
                    >
                      <span className="flex-1 leading-snug">
                        {section.h1.text}
                      </span>
                      <span className="text-[9px] font-mono opacity-50 px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 shrink-0">
                        Pág. {section.h1.pageIndex + 1}
                      </span>
                    </button>

                    {/* H2 Subtitles indented underneath */}
                    {section.h2s.length > 0 && expandedTocSection === sIdx && (
                      <div className="mt-1 ml-3 flex flex-col gap-1 border-l border-blue-500/50 pl-3 animate-in fade-in duration-200">
                        {section.h2s.map((h2, h2Idx) => (
                          <button
                            key={h2Idx}
                            onClick={() => handleTocClick(h2)}
                            className="block w-full text-left font-serif text-[11px] opacity-80 hover:opacity-100 hover:text-blue-500 dark:hover:text-blue-300 transition-colors flex items-start gap-1.5 py-0.5 pr-2 rounded-md hover:bg-black/5 dark:hover:bg-white/5 break-words"
                          >
                            <span className="flex-1 leading-snug">
                              {h2.text}
                            </span>
                            <span className="text-[8px] font-mono opacity-40 px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 shrink-0">
                              Pág. {h2.pageIndex + 1}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Mobile / Tablet Floating Index Drawer / Modal */}
      <AnimatePresence>
        {showTocSidebar && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm md:hidden animate-in fade-in duration-200"
            onClick={() => setShowTocSidebar(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={t('tableOfContents')}
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 50 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 50 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white dark:bg-[#1A1A1A] w-full max-w-lg rounded-t-3xl sm:rounded-2xl p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl border border-black/10 dark:border-white/10 space-y-4 max-h-[80vh] flex flex-col"
            >
              <div className="flex justify-between items-center pb-3 border-b border-black/5 dark:border-white/5 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <List className="w-5 h-5 text-blue-400 shrink-0" strokeWidth={1.75} />
                  <h3 className="font-serif font-bold text-base truncate">
                    {t('tableOfContents')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTocSidebar(false)}
                  aria-label={t('close')}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-200 shrink-0"
                >
                  <X className="w-5 h-5" strokeWidth={1.75} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain space-y-3 pr-1 custom-scrollbar">
                {structuredToc.length === 0 ? (
                  <p className="text-xs opacity-50 font-serif italic text-center py-10">
                    {t('noHeadings')}
                  </p>
                ) : (
                  structuredToc.map((section, sIdx) => (
                    <div key={sIdx} className="space-y-2">
                      <button
                        type="button"
                        onClick={() => handleTocClick(section.h1)}
                        className="w-full min-h-[44px] text-left font-serif font-bold text-sm hover:text-blue-400 transition-colors flex items-center gap-2 py-2 px-3 rounded-xl bg-black/5 dark:bg-white/5"
                      >
                        <span className="flex-1">{section.h1.text}</span>
                        <span className="text-[10px] font-mono opacity-50 px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 shrink-0">
                          Pág. {section.h1.pageIndex + 1}
                        </span>
                      </button>

                      {section.h2s.length > 0 && (
                        <div className="mt-1 ml-3 flex flex-col gap-1.5 border-l border-blue-500/50 pl-3">
                          {section.h2s.map((h2, h2Idx) => (
                            <button
                              key={h2Idx}
                              type="button"
                              onClick={() => handleTocClick(h2)}
                              className="w-full min-h-[44px] text-left font-serif text-xs opacity-80 hover:opacity-100 hover:text-blue-400 transition-colors flex items-center gap-2 py-1.5 pr-2 rounded-lg break-words"
                            >
                              <span className="flex-1">{h2.text}</span>
                              <span className="text-[9px] font-mono opacity-40 px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 shrink-0">
                                Pág. {h2.pageIndex + 1}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Sticky Progress Bar (GPU-composited scaleX for zero layout shift) */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-1.5 bg-[#1A1A1A]/10 dark:bg-white/10 z-50 pointer-events-none"
      >
        <div
          className="h-full w-full origin-left bg-[#1A1A1A] dark:bg-[#F5F5F0] transition-transform duration-200 ease-out will-change-transform"
          style={{ transform: `scaleX(${scrollProgress / 100})` }}
        />
      </div>

      {/* Resume Progress Prompt */}
      {promptProgress && (
        <div className="rounded-2xl p-4 sm:p-6 mb-8 flex flex-col sm:flex-row items-center justify-between gap-4 animate-in fade-in duration-300 paper-card">
          <div className="space-y-1 text-center sm:text-left">
            <p className="text-sm font-bold font-serif">
              {t('readingResumed')}
            </p>
            <p className="text-xs opacity-60">
              {t('readingRestored', { page: promptProgress.page + 1 })}
            </p>
          </div>
          <div className="flex gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={() => {
                setCurrentPage(0);
                setPromptProgress(null);
              }}
              className="min-h-[44px] text-xs uppercase tracking-wider px-4 py-2 opacity-60 hover:opacity-100 font-bold rounded-full paper-btn-light"
            >
              {t('restartPage1')}
            </button>
            <button
              type="button"
              onClick={() => setPromptProgress(null)}
              className="min-h-[44px] px-5 py-2.5 rounded-full font-bold text-[10px] uppercase tracking-widest paper-btn-dark"
            >
              {t('continueReading')}
            </button>
          </div>
        </div>
      )}

      <motion.div
        initial={previewData ? false : { opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="reader-layout grid grid-cols-1 gap-5 rounded-xl border border-white/10 bg-[#090a0d] p-3 sm:p-5 lg:grid-cols-[minmax(260px,0.78fr)_minmax(0,1.22fr)] lg:gap-8 lg:p-7"
      >
        <aside className="self-start lg:sticky lg:top-8">
          <div className="overflow-hidden rounded-lg border border-white/10 bg-[#101115]">
            <BookCoverImage
              src={story.coverImage}
              alt={story.title}
              title={story.title}
              priority
              className="aspect-[2/3] max-h-[72vh] w-full object-cover"
            />
          </div>
        </aside>

        <div className="min-w-0">
          {!previewData && (
            <Link
              to="/"
              className="mb-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-1 text-[10px] font-bold uppercase tracking-widest opacity-60 transition-opacity hover:opacity-100 -ml-1"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.75} /> {t('backToLibrary')}
            </Link>
          )}
          <header className="mb-10 text-center lg:text-left">
            <h1 className="text-2xl sm:text-4xl md:text-5xl font-serif font-bold mb-3 tracking-tight leading-tight">
              <TranslatedText text={story.title} />
            </h1>
            {story.author && (
              <div className="flex flex-col items-center gap-2 mb-6 opacity-60 lg:items-start">
                <Link
                  to={
                    story.authorUid
                      ? `/profile/${story.authorUid}`
                      : `/user/${story.author}`
                  }
                  className="inline-flex min-h-[44px] items-center text-xs sm:text-sm font-bold uppercase tracking-widest hover:underline hover:opacity-100 transition-opacity"
                >
                  {t('by')} {story.author}
                </Link>
                <p className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  {Math.ceil(
                    (story.wordCount || story.totalPages * 250) / 250,
                  )}{' '}
                  {t('readTime')}
                </p>
              </div>
            )}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-6 lg:justify-start">
              <div className="flex items-center justify-center gap-4 text-[10px] font-bold uppercase tracking-widest opacity-40">
                <span className="w-12 h-[1px] bg-current"></span>
                <span>
                  {t('pageOf', {
                    page: currentPage + 1,
                    total: story.totalPages,
                  })}
                </span>
                <span className="w-12 h-[1px] bg-current"></span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-widest opacity-60">
                  {t('goTo')}
                </span>
                <select
                  value={currentPage}
                  onChange={(e) => setCurrentPage(parseInt(e.target.value, 10))}
                  aria-label={t('goTo')}
                  className="min-h-[44px] rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none cursor-pointer paper-card"
                >
                  {Array.from({ length: story.totalPages }, (_, i) => (
                    <option key={i} value={i}>
                      {
                        t('pageOf', { page: i + 1, total: story.totalPages })
                          .split(' de ')[0]
                          .split(' of ')[0]
                          .split(' dari ')[0]
                      }
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </header>

          {/* Compact Apple-style Customization Toolbar */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between p-2 rounded-2xl paper-card shadow-sm select-none gap-2 relative z-30">
            {/* Left: Reading stats / progress status badge */}
            <div className="flex items-center gap-2 px-3 py-1.5 opacity-80">
              <FileText className="w-4 h-4 text-blue-400 shrink-0" strokeWidth={1.75} />
              <span className="text-[10px] font-bold uppercase tracking-wider font-mono">
                {t('pageOf', {
                  page: currentPage + 1,
                  total: story.totalPages,
                })}
              </span>
            </div>

            {/* Right: Compact control buttons */}
            <div className="flex items-center gap-1.5 justify-end w-full sm:w-auto">
              {/* Table of Contents Button */}
              <button
                type="button"
                onClick={() => {
                  setShowTocSidebar(!showTocSidebar);
                  setShowFormattingPanel(false);
                  setShowMoreMenu(false);
                }}
                className={cn(
                  'w-11 h-11 flex items-center justify-center rounded-xl transition-colors duration-200 relative group shadow-sm border border-black/5 dark:border-white/5',
                  showTocSidebar
                    ? 'paper-btn-dark font-extrabold'
                    : 'paper-btn-light opacity-80 hover:opacity-100',
                )}
                title={t('tableOfContents')}
                aria-label={t('tableOfContents')}
                aria-pressed={showTocSidebar}
              >
                <List className="w-5 h-5" strokeWidth={showTocSidebar ? 2.25 : 1.75} />
                <span className="hidden sm:block absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-[#1a1a1a] dark:bg-[#f5f5f0] text-white dark:text-[#1a1a1a] rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-200 shadow-md whitespace-nowrap z-50 font-sans">
                  {t('tableOfContents')}
                </span>
              </button>

              {/* Typography & Design Formatting Panel Button (AA) */}
              <button
                type="button"
                onClick={() => {
                  setShowFormattingPanel(!showFormattingPanel);
                  setShowMoreMenu(false);
                }}
                className={cn(
                  'w-11 h-11 flex items-center justify-center rounded-xl transition-colors duration-200 relative group shadow-sm border border-black/5 dark:border-white/5',
                  showFormattingPanel
                    ? 'paper-btn-dark font-extrabold'
                    : 'paper-btn-light opacity-80 hover:opacity-100',
                )}
                title={t('fontFamily')}
                aria-label={t('fontFamily')}
                aria-pressed={showFormattingPanel}
              >
                <Type className="w-5 h-5" strokeWidth={showFormattingPanel ? 2.25 : 1.75} />
                <span className="hidden sm:block absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-[#1a1a1a] dark:bg-[#f5f5f0] text-white dark:text-[#1a1a1a] rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-200 shadow-md whitespace-nowrap z-50 font-sans">
                  {t('fontFamily')}
                </span>
              </button>

              {/* Bookmarks & Private Notes Button */}
              {!previewData && (
                <button
                  type="button"
                  onClick={() => {
                    setShowNotesDrawer(true);
                    setShowFormattingPanel(false);
                    setShowMoreMenu(false);
                  }}
                  className="w-11 h-11 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-200 relative group shadow-sm border border-black/5 dark:border-white/5 paper-btn-light opacity-80 hover:opacity-100"
                  title={t('bookmarks')}
                  aria-label={t('bookmarks')}
                  aria-pressed={showNotesDrawer}
                >
                  <div className="relative">
                    <Bookmark
                      className={cn('w-5 h-5 text-blue-400', notesList.length > 0 && 'fill-current')}
                      strokeWidth={notesList.length > 0 ? 2.25 : 1.75}
                    />
                    {notesList.length > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 bg-blue-500 text-white font-mono text-[8px] font-bold w-4 h-4 rounded-full flex items-center justify-center border border-white dark:border-[#1A1A1A]">
                        {notesList.length}
                      </span>
                    )}
                  </div>
                  <span className="hidden sm:block absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-[#1a1a1a] dark:bg-[#f5f5f0] text-white dark:text-[#1a1a1a] rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-200 shadow-md whitespace-nowrap z-50 font-sans">
                    {t('bookmarks')} ({notesList.length})
                  </span>
                </button>
              )}

              {/* More Actions Context Menu (Three Dots) */}
              {!previewData && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(!showMoreMenu);
                      setShowFormattingPanel(false);
                    }}
                    className={cn(
                      'w-11 h-11 flex items-center justify-center rounded-xl transition-colors duration-200 relative group shadow-sm border border-black/5 dark:border-white/5',
                      showMoreMenu
                        ? 'paper-btn-dark font-extrabold'
                        : 'paper-btn-light opacity-80 hover:opacity-100',
                    )}
                    title="Mais Opções"
                    aria-label="Mais opções"
                    aria-expanded={showMoreMenu}
                  >
                    <MoreHorizontal className="w-5 h-5" strokeWidth={showMoreMenu ? 2.25 : 1.75} />
                    <span className="hidden sm:block absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-[#1a1a1a] dark:bg-[#f5f5f0] text-white dark:text-[#1a1a1a] rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-200 shadow-md whitespace-nowrap z-50 font-sans">
                      Mais Opções
                    </span>
                  </button>

                  {/* Dropdown Menu (inline when near top or preview mode) */}
                  <AnimatePresence>
                    {showMoreMenu && (Boolean(previewData) || !hasPassedHeader) && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setShowMoreMenu(false)}
                        />
                        <motion.div
                          initial={{ opacity: 0, y: 10, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 10, scale: 0.95 }}
                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                          className="absolute right-0 mt-2 w-56 p-1.5 rounded-2xl paper-card shadow-2xl border border-black/10 dark:border-white/10 z-50 flex flex-col gap-1"
                        >
                          {moreMenuContent}
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </div>

          {/* Collapsible Apple-style Formatting Panel (AA) when near top or preview mode */}
          <AnimatePresence>
            {showFormattingPanel && (Boolean(previewData) || !hasPassedHeader) && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="mb-6 rounded-2xl p-4 sm:p-5 space-y-4 paper-card shadow-md"
              >
                {formattingPanelContent}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Reader Page Frame */}
          <div
            onClick={handleReadingSurfaceClick}
            className={cn(
              'relative min-h-[50vh] px-5 py-6 sm:p-10 rounded-2xl transition-colors overflow-hidden w-full break-words shadow-lg border border-black/5',
              readerMode === 'dark'
                ? 'bg-transparent text-[#F5F5F0]'
                : 'rounded-2xl bg-[#FDFCF9] text-[#1A1A1A] shadow-lg border border-black/5',
            )}
          >
            {/* Active Translation Indicator */}
            {language !== 'pt' && isTranslationEnabled && (
              <div
                className={cn(
                  'mb-6 px-3.5 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider',
                  readerMode === 'dark'
                    ? 'bg-violet-500/10 text-violet-300 border-violet-500/20'
                    : 'bg-violet-500/5 text-violet-800 border-violet-500/15',
                )}
              >
                <div className="flex items-center gap-2">
                  <Languages className="w-4 h-4 text-violet-400 shrink-0" strokeWidth={1.75} />
                  <span>
                    {t('storyTranslationActive', {
                      lang: language.toUpperCase(),
                    })}
                  </span>
                </div>
                {isTranslating ? (
                  <span className="opacity-85 flex items-center gap-1.5 font-mono text-violet-600 dark:text-violet-300">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" strokeWidth={1.75} />
                    {t('translatingStoryPage')}
                  </span>
                ) : translationIncomplete ? (
                  <button
                    type="button"
                    onClick={() => setTranslationRetryKey((k) => k + 1)}
                    className="min-h-[36px] rounded-lg border border-current px-2.5 py-1 text-[10px] font-bold normal-case tracking-normal hover:bg-violet-500/10 transition-colors"
                  >
                    {t('translationPartialRetry')}
                  </button>
                ) : (
                  <span className="opacity-70 font-mono text-[9px]">
                    {t('naturalTranslationNotice')}
                  </span>
                )}
              </div>
            )}

            {/* Eye Comfort Warm Amber/Yellow Filter Overlay (Anti-Luz Azul) */}
            {eyeComfortIntensity > 0 && (
              <div
                className="absolute inset-0 rounded-2xl pointer-events-none z-20 transition-colors duration-200"
                style={{
                  backgroundColor: `rgba(245, 158, 11, ${(eyeComfortIntensity / 100) * (readerMode === 'dark' ? 0.18 : 0.28)})`,
                  mixBlendMode: readerMode === 'dark' ? 'screen' : 'multiply',
                }}
              />
            )}
            {loadingPage ? (
              <div className="flex justify-center py-20">
                <div className="text-sm font-serif opacity-60">
                  {t('loadingPage')}
                </div>
              </div>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={currentPage}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  ref={containerRef}
                  className="w-full"
                >
                  <StoryContent
                    html={displayContent}
                    readerMode={readerMode}
                    fontFamily={fontFamily}
                    lineSpacing={lineSpacing}
                    marginSize={marginSize}
                  />
                </motion.div>
              </AnimatePresence>
            )}
          </div>

          {/* Reader Controls */}
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-between border-t border-[#1A1A1A]/10 dark:border-white/10 pt-6 gap-4">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
              disabled={!hasPrev}
              className="w-full sm:w-auto min-h-[44px] flex items-center justify-center gap-2 px-5 sm:px-6 py-3 rounded-full font-bold text-[10px] uppercase tracking-widest disabled:opacity-30 disabled:cursor-not-allowed paper-btn-light"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} /> {t('previous')}
            </button>

            {(() => {
              const parts = t('pageOf', { total: story.totalPages }).split(
                '{page}',
              );
              const prefix = parts[0]?.trim() || '';
              const suffix = parts[1]?.trim() || '';
              return (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest opacity-60">
                    {prefix}
                  </span>
                  <select
                    value={currentPage}
                    onChange={(e) =>
                      setCurrentPage(parseInt(e.target.value, 10))
                    }
                    aria-label={t('goTo')}
                    className="min-h-[44px] rounded-xl px-3 py-1.5 text-xs font-bold font-mono focus:outline-none paper-card cursor-pointer"
                  >
                    {Array.from({ length: story.totalPages }, (_, i) => (
                      <option key={i} value={i}>
                        {i + 1}
                      </option>
                    ))}
                  </select>
                  <span className="text-[10px] font-bold uppercase tracking-widest opacity-60">
                    {suffix}
                  </span>
                </div>
              );
            })()}

            <button
              type="button"
              onClick={() =>
                setCurrentPage((p) => Math.min(story.totalPages - 1, p + 1))
              }
              disabled={!hasNext}
              className="w-full sm:w-auto min-h-[44px] flex items-center justify-center gap-2 px-5 sm:px-6 py-3 rounded-full font-bold text-[10px] uppercase tracking-widest disabled:opacity-30 disabled:cursor-not-allowed paper-btn-dark"
            >
              {t('next')} <ChevronRight className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </motion.div>

      {/* APPROVED COMMENTS SECTION */}
      {!previewData && approvedComments.length > 0 && (
        <div className="mt-16 pt-12 border-t border-[#1A1A1A]/10 dark:border-white/10 space-y-6">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 opacity-60" strokeWidth={1.75} />
            <h3 className="font-serif font-bold text-xl">
              {t('approvedComments')}
            </h3>
          </div>

          <div className="space-y-4">
            {approvedComments.map((c) => (
              <div key={c.id} className="p-5 rounded-2xl space-y-2 paper-card">
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 bg-[#1A1A1A]/10 dark:bg-white/10 rounded-full flex items-center justify-center font-bold text-xs">
                      <UserIcon className="w-3.5 h-3.5 opacity-60" strokeWidth={1.75} />
                    </div>
                    <span className="font-bold text-xs">{c.userName}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {[...Array(5)].map((_, i) => (
                      <Star
                        key={i}
                        className={cn(
                          'w-3.5 h-3.5',
                          i < c.rating
                            ? 'fill-blue-400 text-blue-400'
                            : 'opacity-20',
                        )}
                        strokeWidth={i < c.rating ? 2.25 : 1.75}
                      />
                    ))}
                  </div>
                </div>
                {c.text && (
                  <p className="text-xs font-serif leading-relaxed opacity-90 pt-1">
                    {c.text}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RATING & COMMENT FORM AT THE END */}
      {!previewData && !hasNext && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="mt-16 border-t border-[#1A1A1A]/10 dark:border-white/10 pt-12"
        >
          {/* Supporters and Contributors Area */}
          {(() => {
            if (!story.supporters) return null;
            const supportersList = (
              Array.isArray(story.supporters)
                ? story.supporters
                : (story.supporters as string).split(',').map((s) => s.trim())
            ).filter(Boolean);

            if (supportersList.length === 0) return null;

            return (
              <div className="mb-12 max-w-lg mx-auto text-center p-6 sm:p-8 rounded-2xl bg-violet-500/5 border border-violet-500/10 space-y-4">
                <div className="flex items-center justify-center gap-2">
                  <Heart className="w-5 h-5 text-violet-400" strokeWidth={1.75} />
                  <h3 className="font-serif font-bold text-lg sm:text-xl text-[#1A1A1A] dark:text-white">
                    {t('storySupporters')}
                  </h3>
                </div>
                <p className="text-xs opacity-70 font-serif italic max-w-md mx-auto">
                  {t('specialThanks')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {supportersList.map((supporter, idx) => (
                    <span
                      key={idx}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#1A1A1A]/5 dark:bg-white/5 border border-black/5 dark:border-white/5 tracking-wide text-[#1A1A1A] dark:text-white/90"
                    >
                      {supporter}
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}

          <div className="text-center mb-8">
            <h2 className="text-2xl font-serif font-bold mb-2">
              {t('endOfStory')}
            </h2>
            <p className="opacity-60 text-xs sm:text-sm font-serif">
              {t('enjoyedReading')}
            </p>
          </div>

          {submitted ? (
            <div className="rounded-2xl p-8 text-center space-y-3 paper-card">
              <CheckCircle className="w-10 h-10 mx-auto text-emerald-500 mb-2" strokeWidth={1.75} />
              <p className="font-bold uppercase tracking-widest text-xs">
                {t('reviewSent')}
              </p>
              <p className="opacity-60 text-xs max-w-sm mx-auto">
                {t('reviewSavedPending')}
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleReviewSubmit}
              className="rounded-2xl p-6 sm:p-8 max-w-lg mx-auto space-y-6 paper-card"
            >
              <div className="text-center">
                <label className="block text-[10px] font-bold uppercase tracking-widest opacity-60 mb-4">
                  {t('yourRating')}
                </label>
                <div className="flex justify-center gap-1 sm:gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-transform hover:scale-110"
                      title={`${star} / 5`}
                      aria-label={`${star} / 5`}
                      aria-pressed={rating >= star}
                    >
                      <Star
                        className={cn(
                          'w-7 h-7 sm:w-8 sm:h-8',
                          rating >= star
                            ? 'fill-blue-400 text-blue-400'
                            : 'text-black/20 dark:text-white/20',
                        )}
                        strokeWidth={rating >= star ? 2.25 : 1.75}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest opacity-60 mb-2 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('commentLabel')}
                </label>
                <textarea
                  value={comment || ''}
                  onChange={(e) => setComment(e.target.value)}
                  className="w-full rounded-xl p-4 focus:outline-none resize-none text-xs sm:text-sm paper-card"
                  rows={4}
                  placeholder={t('commentPlaceholder')}
                />
                <p className="text-[10px] opacity-50 mt-1">
                  {t('moderationNotice')}
                </p>
              </div>

              <button
                type="submit"
                disabled={rating === 0 || isSubmitting}
                className="w-full min-h-[44px] py-4 rounded-full font-bold text-[10px] uppercase tracking-widest disabled:opacity-50 paper-btn-dark"
              >
                {isSubmitting ? t('sending') : t('submitReview')}
              </button>
            </form>
          )}
        </motion.div>
      )}

      {/* Floating Immersive Reader Chrome (disappears on scroll down, returns on scroll up, tap or chapter end) */}
      {!previewData && hasPassedHeader && (
        <div className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 right-3 z-40 flex flex-col items-center pointer-events-none">
          <AnimatePresence>
            {showFormattingPanel && (
              <>
                <div
                  className="fixed inset-0 z-30 pointer-events-auto"
                  onClick={() => setShowFormattingPanel(false)}
                />
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.97 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="relative z-40 mb-2.5 w-full max-w-xl max-h-[65dvh] overflow-y-auto overscroll-contain rounded-2xl p-4 sm:p-5 space-y-4 paper-card shadow-2xl border border-black/10 dark:border-white/10 pointer-events-auto custom-scrollbar"
                >
                  {formattingPanelContent}
                </motion.div>
              </>
            )}
          </AnimatePresence>

          <motion.nav
            aria-label={t('pageOf', {
              page: currentPage + 1,
              total: story.totalPages,
            })}
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={
              effectiveChromeVisible
                ? { opacity: 1, y: 0, scale: 1 }
                : { opacity: 0, y: 18, scale: 0.94 }
            }
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            style={{ pointerEvents: effectiveChromeVisible ? 'auto' : 'none' }}
            className="relative z-40 flex items-center justify-between gap-1 px-2 py-1.5 rounded-full paper-card shadow-2xl border border-black/10 dark:border-white/10 max-w-sm w-full select-none"
          >
            <Link
              to="/"
              aria-label={t('backToLibrary')}
              title={t('backToLibrary')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full paper-btn-light opacity-85 hover:opacity-100"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            </Link>

            <button
              type="button"
              onClick={() => {
                setShowTocSidebar(!showTocSidebar);
                setShowFormattingPanel(false);
                setShowMoreMenu(false);
              }}
              aria-label={t('tableOfContents')}
              title={t('tableOfContents')}
              aria-pressed={showTocSidebar}
              className={cn(
                'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors duration-200',
                showTocSidebar
                  ? 'paper-btn-dark'
                  : 'paper-btn-light opacity-85 hover:opacity-100',
              )}
            >
              <List
                className="w-4 h-4 shrink-0"
                strokeWidth={showTocSidebar ? 2.25 : 1.75}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowFormattingPanel(!showFormattingPanel);
                setShowMoreMenu(false);
              }}
              aria-label={t('fontFamily')}
              title={t('fontFamily')}
              aria-pressed={showFormattingPanel}
              className={cn(
                'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors duration-200',
                showFormattingPanel
                  ? 'paper-btn-dark'
                  : 'paper-btn-light opacity-85 hover:opacity-100',
              )}
            >
              <Type
                className="w-4 h-4 shrink-0"
                strokeWidth={showFormattingPanel ? 2.25 : 1.75}
              />
            </button>

            <span className="px-2 text-[10px] font-bold font-mono tabular-nums opacity-75 whitespace-nowrap">
              {currentPage + 1}/{story.totalPages}
            </span>

            <button
              type="button"
              onClick={() => {
                setShowNotesDrawer(true);
                setShowFormattingPanel(false);
                setShowMoreMenu(false);
              }}
              aria-label={t('bookmarks')}
              title={t('bookmarks')}
              aria-pressed={showNotesDrawer}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full paper-btn-light opacity-85 hover:opacity-100 relative"
            >
              <Bookmark
                className={cn(
                  'w-4 h-4 text-blue-400 shrink-0',
                  notesList.length > 0 && 'fill-current',
                )}
                strokeWidth={notesList.length > 0 ? 2.25 : 1.75}
              />
              {notesList.length > 0 && (
                <span className="absolute top-1.5 right-1.5 bg-blue-500 text-white font-mono text-[8px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center border border-white dark:border-[#1A1A1A]">
                  {notesList.length}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(!showMoreMenu);
                  setShowFormattingPanel(false);
                }}
                aria-label="Mais opções"
                title="Mais Opções"
                aria-expanded={showMoreMenu}
                className={cn(
                  'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors duration-200',
                  showMoreMenu
                    ? 'paper-btn-dark'
                    : 'paper-btn-light opacity-85 hover:opacity-100',
                )}
              >
                <MoreHorizontal
                  className="w-4 h-4 shrink-0"
                  strokeWidth={showMoreMenu ? 2.25 : 1.75}
                />
              </button>

              <AnimatePresence>
                {showMoreMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setShowMoreMenu(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute right-0 bottom-full mb-2.5 w-56 p-1.5 rounded-2xl paper-card shadow-2xl border border-black/10 dark:border-white/10 z-50 flex flex-col gap-1"
                    >
                      {moreMenuContent}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </motion.nav>
        </div>
      )}

      {/* Scroll to Top Floating Button */}
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: !previewData && hasPassedHeader && effectiveChromeVisible ? -64 : 0,
            }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={scrollToTop}
            className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-4 sm:right-6 min-w-[48px] min-h-[48px] p-3.5 rounded-full z-40 flex items-center justify-center paper-btn-dark shadow-2xl"
            title="Voltar ao topo"
            aria-label="Voltar ao topo"
          >
            <ArrowUp className="w-5 h-5" strokeWidth={1.75} />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Bookmarks & Private Notes Drawer Modal */}
      {!previewData && showNotesDrawer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setShowNotesDrawer(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('bookmarks')}
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#1A1A1A] w-full max-w-lg rounded-2xl p-5 sm:p-6 shadow-2xl border border-black/10 dark:border-white/10 space-y-4 max-h-[85dvh] flex flex-col"
          >
            <div className="flex justify-between items-center pb-3 border-b border-black/5 dark:border-white/5 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Bookmark className="w-5 h-5 text-blue-400 shrink-0" strokeWidth={1.75} />
                <h3 className="font-serif font-bold text-lg truncate">
                  {t('bookmarks')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNotesDrawer(false)}
                aria-label={t('close')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-200 shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            {/* Add new Note for current page */}
            <div className="space-y-2 shrink-0">
              <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                {t('addNoteForPage', { page: currentPage + 1 })}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newNoteInput || ''}
                  onChange={(e) => setNewNoteInput(e.target.value)}
                  placeholder="Anotação ou citação privada..."
                  className="flex-1 min-h-[44px] p-2.5 text-xs bg-[#F5F5F0] dark:bg-[#0A0A0A] border border-black/10 dark:border-white/10 rounded-xl focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!id) return;
                    saveBookmarkNote({
                      id: `note_${Date.now()}`,
                      storyId: id,
                      pageIndex: currentPage,
                      noteText: newNoteInput,
                      createdAt: new Date().toISOString(),
                    });
                    setNewNoteInput('');
                    setNotesList(getBookmarksAndNotes(id));
                  }}
                  className="min-h-[44px] bg-[#1A1A1A] dark:bg-[#F5F5F0] text-white dark:text-[#1A1A1A] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest shrink-0"
                >
                  {t('save')}
                </button>
              </div>
            </div>

            {/* Notes List */}
            <div className="flex-1 overflow-y-auto overscroll-contain space-y-3 pt-2 pr-1 custom-scrollbar">
              {notesList.length === 0 ? (
                <div className="text-center py-10 opacity-50 font-serif text-xs">
                  {t('noNotesFound')}
                </div>
              ) : (
                notesList.map((n) => (
                  <div
                    key={n.id}
                    className="p-3.5 bg-[#F5F5F0] dark:bg-[#0A0A0A] rounded-xl border border-black/5 dark:border-white/5 space-y-2"
                  >
                    <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-wider opacity-60">
                      <span>
                        {t('pageSingular').charAt(0).toUpperCase() +
                          t('pageSingular').slice(1)}{' '}
                        {n.pageIndex + 1}
                      </span>
                      <span>{new Date(n.createdAt).toLocaleDateString()}</span>
                    </div>
                    {n.noteText && (
                      <p className="text-xs font-serif leading-relaxed opacity-90">
                        {n.noteText}
                      </p>
                    )}
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setCurrentPage(n.pageIndex)}
                        className="min-h-[40px] text-[9px] bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold uppercase tracking-wider px-3 py-1.5 rounded-lg"
                      >
                        {t('goToPage')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!id) return;
                          deleteBookmarkNote(id, n.id);
                          setNotesList(getBookmarksAndNotes(id));
                        }}
                        className="min-h-[40px] text-[9px] text-red-500 font-bold uppercase tracking-wider px-3 py-1.5 rounded-lg hover:bg-red-500/10"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* Playlist Selector Modal */}
      {!previewData && showPlaylistModal && id && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setShowPlaylistModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('addToPlaylist')}
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#1A1A1A] w-full max-w-md rounded-2xl p-5 sm:p-6 shadow-2xl border border-black/10 dark:border-white/10 space-y-4 max-h-[85dvh] flex flex-col"
          >
            <div className="flex justify-between items-center gap-3 pb-2 border-b border-black/5 dark:border-white/5 shrink-0">
              <div className="min-w-0">
                <h3 className="font-serif font-bold text-lg flex items-center gap-2">
                  <ListPlus className="w-5 h-5 text-blue-500 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{t('addToPlaylist')}</span>
                </h3>
                <p className="text-[11px] opacity-60 truncate max-w-[280px]">
                  {story?.title || t('storyTableHead')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPlaylistModal(false)}
                aria-label={t('close')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-200 shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            {/* List of Playlists */}
            <div className="max-h-60 overflow-y-auto overscroll-contain space-y-2 pr-1 custom-scrollbar">
              {playlists.length === 0 ? (
                <p className="text-xs opacity-60 italic text-center py-4">
                  {t('emptyPlaylist')}
                </p>
              ) : (
                playlists.map((pl) => {
                  const inPlaylist = pl.storyIds.includes(id);
                  return (
                    <div
                      key={pl.id}
                      className="p-3 bg-[#F5F5F0] dark:bg-[#0A0A0A] rounded-xl flex items-center justify-between border border-black/5 dark:border-white/5 gap-2"
                    >
                      <div className="min-w-0 flex-1 pr-2">
                        <h4 className="font-serif font-bold text-xs truncate">
                          {pl.title}
                        </h4>
                        <p className="text-[10px] opacity-50 uppercase font-mono">
                          {t('storiesCount', { count: pl.storyIds.length })}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const updated = await toggleStoryInPlaylist(pl, id);
                          setPlaylists((prev) =>
                            prev.map((p) =>
                              p.id === updated.id ? updated : p,
                            ),
                          );
                        }}
                        className={cn(
                          'min-h-[40px] px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors duration-200 flex items-center gap-1 shrink-0',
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

            {/* Inline Quick Create Playlist */}
            <div className="pt-2 border-t border-black/5 dark:border-white/5 space-y-2 shrink-0">
              <label className="block text-[10px] uppercase font-bold tracking-widest opacity-60">
                {t('createPlaylist')}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newPlaylistTitle || ''}
                  onChange={(e) => setNewPlaylistTitle(e.target.value)}
                  placeholder="Nome da nova playlist..."
                  className="flex-1 min-h-[44px] p-2.5 text-xs bg-[#F5F5F0] dark:bg-[#0A0A0A] border border-black/10 dark:border-white/10 rounded-xl focus:outline-none"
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
                        : profile?.displayName || 'Leitor',
                      isPublic: true,
                      storyIds: [id],
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                    };
                    await createOrUpdatePlaylist(newPl);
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
                    await loadPlaylists();
                  }}
                  className="min-h-[44px] bg-[#1A1A1A] dark:bg-[#F5F5F0] text-white dark:text-[#1A1A1A] px-3.5 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider shrink-0"
                >
                  Criar & Incluir
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowPlaylistModal(false)}
                className="min-h-[44px] bg-[#1A1A1A] dark:bg-[#F5F5F0] text-white dark:text-[#1A1A1A] px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest"
              >
                Concluído
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

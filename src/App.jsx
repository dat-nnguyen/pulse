import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { audioEngine } from './services/audioEngine';
import {
  getAllTracks,
  saveTrack,
  updateTrackDuration,
  cachePreparedPlaybackTrack,
  deleteTrack as removeTrackFromDB,
  getLikedIds,
  toggleLike as toggleLikeInDB,
  getAllPlaylists,
  savePlaylist,
  deletePlaylist as removePlaylistFromDB,
  syncLibraryWithCloud,
  restoreLibraryBackup,
  isTrackInPlaylist,
  detectPlaylistDuplicates,
  deduplicatePlaylist,
  filterNewTracksForPlaylist,
} from './services/storageService';
import { subscribeToCloudChanges } from './services/supabaseService';
import { shuffleArray, computeToggledQueue } from './services/shuffleService';

// Components
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import PlayerBar from './components/PlayerBar';
import MobileBottomNav from './components/MobileBottomNav';
import MobileMiniPlayer from './components/MobileMiniPlayer';
import MobileFullPlayer from './components/MobileFullPlayer';
import HomeView from './components/HomeView';
import LibraryView from './components/LibraryView';
const DownloaderView = lazy(() => import('./components/DownloaderView'));

import EqualizerModal from './components/EqualizerModal';
import QueueModal from './components/QueueModal';
import ShareModal from './components/ShareModal';
import SupabaseModal from './components/SupabaseModal';
import AuthModal from './components/AuthModal';
import CreatePlaylistModal from './components/CreatePlaylistModal';
import EditPlaylistModal from './components/EditPlaylistModal';
import PlaylistContextMenu from './components/PlaylistContextMenu';
import { ConfirmDialog, useConfirm } from './components/ConfirmDialog';
import { ToastContainer, useToast } from './components/ToastNotification';
import { getCurrentUser, subscribeAuthChange } from './services/authService';
import { playbackSync } from './services/playbackSyncService';
import { syncLibraryWithCompanion } from './services/librarySyncService';

export default function App() {
  // User Authentication State
  const [user, setUser] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [cloudIssue, setCloudIssue] = useState(null);
  const [localSyncStatus, setLocalSyncStatus] = useState(null);
  const refreshCompanionRef = useRef(null);

  // Toast notification system
  const { toasts, toast, removeToast } = useToast();

  // Confirmation dialog hook
  const { confirm, dialogProps } = useConfirm();
  const [playlistContextMenu, setPlaylistContextMenu] = useState(null); // { x, y, playlist }

  // Navigation & View State
  const [hasOpenedDownloader, setHasOpenedDownloader] = useState(false);
  const [currentView, setCurrentView] = useState('home'); // 'home' | 'playlist' | 'downloader'
  const [selectedPlaylistId, setSelectedPlaylistId] = useState(null);
  const [navHistory, setNavHistory] = useState([
    { view: 'home', playlistId: null },
  ]);
  const [navIndex, setNavIndex] = useState(0);
  const [sidebarFilter, setSidebarFilter] = useState('all');
  const [prefilledDownloaderQuery, setPrefilledDownloaderQuery] = useState('');

  // Two-way Navigation History Stack
  const navigateTo = useCallback((view, playlistId = null) => {
    if (view === 'downloader') setHasOpenedDownloader(true);
    const current = navHistory[navIndex];
    if (current && current.view === view && current.playlistId === playlistId) {
      return;
    }
    const nextEntry = { view, playlistId };
    const newHistory = navHistory.slice(0, navIndex + 1).concat(nextEntry);
    setNavHistory(newHistory);
    setNavIndex(newHistory.length - 1);
    setCurrentView(view);
    setSelectedPlaylistId(playlistId);
  }, [navIndex, navHistory]);

  const canGoBack = navIndex > 0;
  const canGoForward = navIndex < navHistory.length - 1;

  const handleGoBack = useCallback(() => {
    if (navIndex > 0) {
      const prevIndex = navIndex - 1;
      const target = navHistory[prevIndex];
      setNavIndex(prevIndex);
      setCurrentView(target.view);
      setSelectedPlaylistId(target.playlistId);
    }
  }, [navIndex, navHistory]);

  const handleGoForward = useCallback(() => {
    if (navIndex < navHistory.length - 1) {
      const nextIndex = navIndex + 1;
      const target = navHistory[nextIndex];
      setNavIndex(nextIndex);
      setCurrentView(target.view);
      setSelectedPlaylistId(target.playlistId);
    }
  }, [navIndex, navHistory]);

  const handleGoHome = useCallback(() => {
    navigateTo('home', null);
  }, [navigateTo]);

  // Modals & Overlays
  const [showQueue, setShowQueue] = useState(false);
  const [showEqualizer, setShowEqualizer] = useState(false);
  const [showShare, setShowShare] = useState(false);

  const handleOpenEqualizer = useCallback(() => {
    audioEngine.initWebAudio(true);
    setShowEqualizer(true);
  }, []);
  const [showSupabaseModal, setShowSupabaseModal] = useState(false);
  const [showFullMobilePlayer, setShowFullMobilePlayer] = useState(false);
  const [showCreatePlaylistModal, setShowCreatePlaylistModal] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState(null);
  const [pendingAddTrackId, setPendingAddTrackId] = useState(null);

  // Library & Audio Data
  const [tracks, setTracks] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [likedIds, setLikedIds] = useState(new Set());
  const [currentTrack, setCurrentTrack] = useState(null);
  const [queue, setQueueState] = useState([]);

  // Audio Playback State
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState('all'); // 'off' | 'all' | 'one'

  // Background active downloads tracking
  const [activeDownloads, setActiveDownloads] = useState({ isDownloading: false, count: 0 });
  const handleDownloadStatusChange = useCallback((status) => {
    setActiveDownloads(status || { isDownloading: false, count: 0 });
  }, []);

  // Adjustable Sidebar Width with localStorage persistence
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const saved = localStorage.getItem('pulse_sidebar_width');
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed)) {
          return Math.max(260, Math.min(600, parsed));
        }
      }
    } catch (e) {}
    return 275;
  });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const sidebarDragStartRef = useRef({ startX: 0, startWidth: 275 });

  const handleSidebarResizeStart = useCallback((e) => {
    e.preventDefault();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    sidebarDragStartRef.current = { startX: clientX, startWidth: sidebarWidth };
    setIsResizingSidebar(true);

    const onMove = (moveEvent) => {
      const currentX = moveEvent.touches ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const deltaX = currentX - sidebarDragStartRef.current.startX;
      const maxWidth = Math.min(560, Math.floor(window.innerWidth * 0.45));
      let nextWidth = Math.max(260, Math.min(maxWidth, sidebarDragStartRef.current.startWidth + deltaX));
      // Snap to default if within 6px
      if (Math.abs(nextWidth - 275) < 6) {
        nextWidth = 275;
      }
      setSidebarWidth(nextWidth);
      try {
        localStorage.setItem('pulse_sidebar_width', String(nextWidth));
      } catch (err) {}
    };

    const onEnd = () => {
      setIsResizingSidebar(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
  }, [sidebarWidth]);

  const handleResetSidebarWidth = useCallback(() => {
    setSidebarWidth(275);
    try {
      localStorage.setItem('pulse_sidebar_width', '275');
    } catch (e) {}
  }, []);

  // Refs for current values inside event callbacks
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const setQueue = useCallback((update) => {
    const next = typeof update === 'function' ? update(queueRef.current) : update;
    queueRef.current = next;
    setQueueState(next);
  }, []);
  const queueIndexRef = useRef(new Map());
  queueIndexRef.current = new Map(queue.map((track, index) => [track.id, index]));
  const isShuffleRef = useRef(isShuffle);
  isShuffleRef.current = isShuffle;
  const repeatModeRef = useRef(repeatMode);
  repeatModeRef.current = repeatMode;

  // Active playback context and shuffle memory
  const activeContextTracksRef = useRef([]);
  const unshuffledQueueRef = useRef([]);
  const playbackHistoryRef = useRef([]);

  // Initialize Library & Clean up any legacy mock tracks
  useEffect(() => {
    let disposed = false;
    let pendingSync = null;
    let lastSync = 0;
    function refreshCloud(force = false) {
      if (disposed) return;
      if (pendingSync) return pendingSync;
      lastSync = Date.now();
      pendingSync = syncLibraryWithCloud(force).then((result) => {
        if (disposed) return;
        setCloudIssue(result.reason === 'cloud-unavailable' ? { status: result.status } : null);
        if (result.synced) {
          setTracks(result.tracks);
          setPlaylists(result.playlists);
          setLikedIds(result.likedIds);
          if (!currentTrackRef.current && result.tracks.length) {
            setCurrentTrack(result.tracks[0]);
            audioEngine.loadTrack(result.tracks[0]);
          }
        }
      }).catch((error) => console.warn('Library refresh failed:', error.message))
        .finally(() => { pendingSync = null; });
      return pendingSync;
    }

    async function initDB() {
      try {
        try {
          let backup;
          if (import.meta.env.VITE_PULSE_BUNDLED_RESTORE === '1' && window.location.protocol === 'capacitor:') {
            const response = await fetch('/library-restore.json');
            if (response.ok) backup = await response.json();
          } else if (window.pulseLibraryRestore) {
            backup = await window.pulseLibraryRestore.load();
          }
          if (backup) await restoreLibraryBackup(backup);
        } catch (error) {
          console.warn('Pulse library restore failed:', error.name);
        }
        const [localTracks, localPlaylists, localLikes] = await Promise.all([
          getAllTracks({ syncCloud: false }), getAllPlaylists({ syncCloud: false }), getLikedIds({ syncCloud: false }),
        ]);
        let dbTracks = localTracks;

        // Purge any previously seeded mock/sample tracks
        const mockTrackIds = new Set(['sample_1', 'sample_2', 'sample_3', 'sample_4']);
        const cleanedTracks = [];
        let hasDeletedMock = false;

        for (const t of (dbTracks || [])) {
          if (mockTrackIds.has(t.id) || (typeof t.id === 'string' && t.id.startsWith('sample_'))) {
            await removeTrackFromDB(t.id);
            hasDeletedMock = true;
          } else {
            cleanedTracks.push(t);
          }
        }

        dbTracks = cleanedTracks.map((t) => ({
          ...t,
          isDownloaded: Boolean(t.audioBlob instanceof Blob && t.audioBlob.size > 0),
        }));
        setTracks(dbTracks);

        let dbPlaylists = localPlaylists;
        // Also clean up any mock track IDs that were placed in playlists
        if (hasDeletedMock && dbPlaylists && dbPlaylists.length > 0) {
          const updatedPlaylists = [];
          for (const pl of dbPlaylists) {
            const hasMock = pl.trackIds?.some(
              (id) => mockTrackIds.has(id) || (typeof id === 'string' && id.startsWith('sample_'))
            );
            if (hasMock) {
              const cleanedPl = {
                ...pl,
                trackIds: (pl.trackIds || []).filter(
                  (id) => !mockTrackIds.has(id) && !(typeof id === 'string' && id.startsWith('sample_'))
                ),
              };
              await savePlaylist(cleanedPl);
              updatedPlaylists.push(cleanedPl);
            } else {
              updatedPlaylists.push(pl);
            }
          }
          dbPlaylists = updatedPlaylists;
        }
        setPlaylists(dbPlaylists);
        if (import.meta.env.VITE_AUDIO_DIAGNOSTICS === '1') {
          import('./services/playbackDiagnostics.js').then(({ auditPlaylistSources }) => auditPlaylistSources(dbTracks, dbPlaylists))
            .catch((error) => console.warn('Pulse source audit failed:', error.name, error.message));
        }

        const dbLiked = localLikes;
        mockTrackIds.forEach((id) => dbLiked.delete(id));
        setLikedIds(dbLiked);

        // Preload first track if available, or clear if previous current track was mock
        if (dbTracks.length > 0 && !currentTrackRef.current) {
          setCurrentTrack(dbTracks[0]);
          audioEngine.loadTrack(dbTracks[0]);
        } else if (
          currentTrackRef.current &&
          (mockTrackIds.has(currentTrackRef.current.id) ||
            (typeof currentTrackRef.current.id === 'string' && currentTrackRef.current.id.startsWith('sample_')))
        ) {
          audioEngine.pause();
          setCurrentTrack(null);
        }
      } catch (err) {
        console.error('Database initialization error:', err);
      }
    }
    const localReady = initDB();
    void localReady.then(() => refreshCloud());
    const refreshCompanion = async () => {
      await localReady;
      if (disposed) return;
      try {
        const result = await syncLibraryWithCompanion();
        if (!result || disposed) return;
        if (result.changed) {
          const [tracks, playlists] = await Promise.all([
            getAllTracks({ syncCloud: false }), getAllPlaylists({ syncCloud: false }),
          ]);
          if (disposed) return;
          setTracks(tracks);
          setPlaylists(playlists);
        }
        setLocalSyncStatus(result.pending ? 'retrying' : 'connected');
      } catch {
        if (!disposed) setLocalSyncStatus('unavailable');
      }
    };
    refreshCompanionRef.current = refreshCompanion;
    void refreshCompanion();
    const companionTimer = setInterval(refreshCompanion, 20_000);

    // Check user authentication & listen for recovery / auth changes
    getCurrentUser().then((u) => {
      if (disposed) return;
      setUser(u);
      playbackSync.connect(u?.id);
    });
    const unsubscribeAuth = subscribeAuthChange(
      (u) => {
        setUser(u);
        playbackSync.connect(u?.id);
        if (u) void localReady.then(() => refreshCloud(true));
      },
      () => {
        // PASSWORD_RECOVERY event
        setAuthModalMode('recovery');
        setShowAuthModal(true);
      }
    );

    // Setup real-time cloud sync listener across devices
    let syncTimeout = null;
    const unsubscribeCloud = subscribeToCloudChanges(() => {
      if (syncTimeout) clearTimeout(syncTimeout);
      syncTimeout = setTimeout(() => void localReady.then(() => refreshCloud()), 600);
    });
    const onReconnect = () => {
      void localReady.then(() => refreshCloud());
      void refreshCompanion();
    };
    const onForeground = () => {
      if (document.hidden) return;
      if (Date.now() - lastSync > 60_000) void localReady.then(() => refreshCloud());
      void refreshCompanion();
    };
    window.addEventListener('online', onReconnect);
    document.addEventListener('visibilitychange', onForeground);

    if (window.location.hash.includes('type=recovery')) {
      setAuthModalMode('recovery');
      setShowAuthModal(true);
    }

    return () => {
      disposed = true;
      clearInterval(companionTimer);
      window.removeEventListener('online', onReconnect);
      document.removeEventListener('visibilitychange', onForeground);
      unsubscribeAuth();
      unsubscribeCloud();
      playbackSync.disconnect();
      if (syncTimeout) clearTimeout(syncTimeout);
    };
  }, []);

  // Play a specific track
  const handlePlayTrack = useCallback(async (track, contextOrQueue = null, options = {}) => {
    if (!track) return;
    const { isQueueAdvance = false, forceShuffle = false, isHistoryBack = false } = options;

    // If the user clicks the currently loaded track (not a queue/history action), toggle play/pause
    if (!isQueueAdvance && !isHistoryBack && currentTrackRef.current && currentTrackRef.current.id === track.id) {
      audioEngine.togglePlay();
      return;
    }

    if (playbackSync.request('playTrack', { trackId: track.id })) return;
    if (user && playbackSync.channel && !playbackSync.isLeader) playbackSync.becomeLeader();

    if (!isHistoryBack && currentTrackRef.current && currentTrackRef.current.id !== track.id) {
      playbackHistoryRef.current.push(currentTrackRef.current);
      if (playbackHistoryRef.current.length > 50) {
        playbackHistoryRef.current.shift();
      }
    }

    setCurrentTrack(track);
    currentTrackRef.current = track;
    playbackSync.publish({ trackId: track.id, isPlaying: true, currentTime: 0, queueIds: queueRef.current.map((item) => item.id) });

    const shouldShuffle = forceShuffle || isShuffleRef.current;
    if (forceShuffle) {
      setIsShuffle(true);
      isShuffleRef.current = true;
    }

    if (isQueueAdvance) {
      // Advancing through existing queue: contextOrQueue is the remaining queue
      if (Array.isArray(contextOrQueue)) {
        setQueue(contextOrQueue.filter((t) => t.id !== track.id));
      }
    } else if (contextOrQueue && Array.isArray(contextOrQueue)) {
      // Initiating playback from a specific playlist / tracks list
      activeContextTracksRef.current = contextOrQueue;
      const otherTracks = contextOrQueue.filter((t) => t.id !== track.id);

      if (shouldShuffle) {
        const shuffled = shuffleArray(otherTracks);
        setQueue(shuffled);
        const trackIdx = contextOrQueue.findIndex((t) => t.id === track.id);
        unshuffledQueueRef.current = trackIdx !== -1 ? contextOrQueue.slice(trackIdx + 1) : otherTracks;
      } else {
        const trackIdx = contextOrQueue.findIndex((t) => t.id === track.id);
        const seq = trackIdx !== -1 ? contextOrQueue.slice(trackIdx + 1) : otherTracks;
        setQueue(seq);
        unshuffledQueueRef.current = seq;
      }
    } else {
      // Standalone play: fallback to full library
      const all = tracksRef.current;
      activeContextTracksRef.current = all;
      const otherTracks = all.filter((t) => t.id !== track.id);

      if (shouldShuffle) {
        const shuffled = shuffleArray(otherTracks);
        setQueue(shuffled);
        unshuffledQueueRef.current = otherTracks;
      } else {
        const trackIdx = all.findIndex((t) => t.id === track.id);
        const seq = trackIdx !== -1 ? all.slice(trackIdx + 1) : otherTracks;
        setQueue(seq);
        unshuffledQueueRef.current = seq;
      }
    }

    try {
      audioEngine.loadTrack(track);
      await audioEngine.play();
    } catch (e) {
      console.warn('Playback gesture required:', e);
    }
  }, [setQueue, user]);

  // Next Track Logic
  const handleNextTrack = useCallback(() => {
    if (playbackSync.request('next')) return;
    if (playbackSync.hasRemoteLeader) {
      playbackSync.channel?.postMessage({ type: 'command', command: 'next', payload: {}, userId: user?.id, deviceId: playbackSync.deviceId });
      return;
    }
    if (user && playbackSync.channel && !playbackSync.isLeader) playbackSync.becomeLeader();
    if (repeatModeRef.current === 'one' && currentTrackRef.current) {
      audioEngine.seek(0);
      audioEngine.play().catch((error) => console.warn('Replay failed:', error));
      return;
    }

    // 1. Advance from queue if items exist
    if (queueRef.current.length > 0) {
      const nextSong = queueRef.current[0];
      const remainingQueue = queueRef.current.slice(1);
      setQueue(remainingQueue);
      handlePlayTrack(nextSong, remainingQueue, { isQueueAdvance: true });
      return;
    }

    // 2. Queue is exhausted: check repeat / loop
    const all = activeContextTracksRef.current?.length > 0
      ? activeContextTracksRef.current
      : tracksRef.current;

    if (!all || all.length === 0) return;

    if (repeatModeRef.current === 'all') {
      if (isShuffleRef.current) {
        const shuffled = shuffleArray(all);
        const first = shuffled[0];
        const rest = shuffled.slice(1);
        setQueue(rest);
        handlePlayTrack(first, rest, { isQueueAdvance: true });
      } else {
        const first = all[0];
        const rest = all.slice(1);
        setQueue(rest);
        handlePlayTrack(first, rest, { isQueueAdvance: true });
      }
    }
  }, [handlePlayTrack, setQueue, user]);

  // Previous Track Logic
  const handlePrevTrack = useCallback(() => {
    if (playbackSync.request('previous')) return;
    if (playbackSync.hasRemoteLeader) {
      playbackSync.channel?.postMessage({ type: 'command', command: 'previous', payload: {}, userId: user?.id, deviceId: playbackSync.deviceId });
      return;
    }
    if (user && playbackSync.channel && !playbackSync.isLeader) playbackSync.becomeLeader();
    if (audioEngine.audio.currentTime > 3) {
      audioEngine.seek(0);
      return;
    }

    // 1. Go back through playback history
    if (playbackHistoryRef.current.length > 0) {
      const prevTrack = playbackHistoryRef.current.pop();
      if (currentTrackRef.current) {
        setQueue((prev) => [currentTrackRef.current, ...prev]);
      }
      handlePlayTrack(prevTrack, null, { isHistoryBack: true, isQueueAdvance: true });
      return;
    }

    // 2. Fallback to previous in context
    const all = activeContextTracksRef.current?.length > 0
      ? activeContextTracksRef.current
      : tracksRef.current;

    if (!all || all.length === 0) return;

    const currentIndex = all.findIndex((t) => t.id === currentTrackRef.current?.id);
    if (currentIndex > 0) {
      handlePlayTrack(all[currentIndex - 1], all.slice(currentIndex));
    } else {
      handlePlayTrack(all[all.length - 1], []);
    }
  }, [handlePlayTrack, setQueue, user]);

  const handleTogglePlay = useCallback(() => {
    if (!currentTrackRef.current) return;
    if (playbackSync.request('togglePlay')) return;
    if (playbackSync.hasRemoteLeader) {
      playbackSync.channel?.postMessage({ type: 'command', command: 'togglePlay', payload: {}, userId: user?.id, deviceId: playbackSync.deviceId });
      return;
    }
    if (user && playbackSync.channel && !playbackSync.isLeader) playbackSync.becomeLeader();
    audioEngine.togglePlay();
  }, [user]);

  // React state now contains the actual next item, including shuffle/reorder changes.
  useEffect(() => {
    audioEngine.preloadTrack(queue[0] || null);
  }, [queue, currentTrack?.id]);

  // Audio engine events and playback sync subscriptions
  useEffect(() => {
    const unsubTime = audioEngine.on('timeUpdate', ({ currentTime, duration }) => {
      setCurrentTime(currentTime);
      if (duration && Number.isFinite(duration)) setDuration(duration);
    });
    const unsubDuration = audioEngine.on('durationChange', (value) => {
      if (Number.isFinite(value)) setDuration(value);
    });
    const unsubPrepared = audioEngine.on('trackPrepared', (prepared) => {
      setTracks((items) => items.map((item) => item.id === prepared.id ? { ...item, ...prepared } : item));
      cachePreparedPlaybackTrack(prepared).catch((error) => console.warn('Playback cache repair failed:', error.name, error.message));
    });
    const unsubResolved = audioEngine.on('durationResolved', ({ trackId, duration: measured }) => {
      setTracks((items) => items.map((item) => item.id === trackId
        ? { ...item, duration: measured, durationVerified: true } : item));
      if (currentTrackRef.current?.id === trackId) {
        setCurrentTrack((item) => item?.id === trackId ? { ...item, duration: measured, durationVerified: true } : item);
      }
      updateTrackDuration(trackId, measured).catch((error) => console.warn('Duration cache update failed:', error.name, error.message));
    });
    const unsubPlayState = audioEngine.on('playState', (playing) => {
      setIsPlaying(playing);
      playbackSync.publish({ trackId: currentTrackRef.current?.id, isPlaying: playing, currentTime: audioEngine.audio.currentTime || 0, queueIds: queueRef.current.map((track) => track.id) });
    });
    const unsubTrackChange = audioEngine.on('trackChange', (track) => {
      setCurrentTime(0);
      setDuration(0);
      playbackSync.publish({ trackId: track?.id, isPlaying: audioEngine.isPlaying, currentTime: audioEngine.audio.currentTime || 0, queueIds: queueRef.current.map((item) => item.id) });
    });
    const unsubEnded = audioEngine.on('ended', handleNextTrack);
    const unsubNextReq = audioEngine.on('nextTrackRequest', handleNextTrack);
    const unsubPrevReq = audioEngine.on('prevTrackRequest', handlePrevTrack);
    const unsubError = audioEngine.on('error', (error) => {
      console.warn('Audio playback error handled in App:', error.name, error.message);
      toast?.error?.('Playback error. Please check audio file or network connection.');
    });
    const unsubscribePlaybackSync = playbackSync.onMessage((message) => {
      if (message.type === 'command' && playbackSync.isLeader) {
        if (message.command === 'togglePlay') audioEngine.togglePlay();
        if (message.command === 'next') handleNextTrack();
        if (message.command === 'previous') handlePrevTrack();
        if (message.command === 'playTrack') {
          const target = tracksRef.current.find((item) => item.id === message.payload.trackId);
          if (target) handlePlayTrack(target);
        }
        return;
      }
      if (message.type === 'state' && !playbackSync.isLeader) {
        const state = message.state;
        const track = tracksRef.current.find((item) => item.id === state.trackId);
        if (track && currentTrackRef.current?.id !== track.id) {
          currentTrackRef.current = track;
          setCurrentTrack(track);
        }
        setIsPlaying(Boolean(state.isPlaying));
        if (Number.isFinite(state.currentTime)) setCurrentTime(state.currentTime);
        if (Array.isArray(state.queueIds)) {
          const byId = new Map(tracksRef.current.map((item) => [item.id, item]));
          setQueue(state.queueIds.map((id) => byId.get(id)).filter(Boolean));
        }
      }
    });

    return () => {
      unsubTime();
      unsubDuration();
      unsubResolved();
      unsubPrepared();
      unsubPlayState();
      unsubTrackChange();
      unsubEnded();
      unsubNextReq();
      unsubPrevReq();
      unsubError();
      unsubscribePlaybackSync();
    };
  }, [handleNextTrack, handlePrevTrack, handlePlayTrack, handleTogglePlay, setQueue, toast]);

  // Seek
  const handleSeek = (seconds) => {
    audioEngine.seek(seconds);
    setCurrentTime(seconds);
  };

  // Volume
  const handleVolumeChange = (newVol) => {
    setVolume(newVol);
    audioEngine.setVolume(newVol);
  };

  // Shuffle toggle (shuffles current queue when enabled; restores sequence when disabled)
  const handleToggleShuffle = useCallback(() => {
    setIsShuffle((prev) => {
      const next = !prev;
      isShuffleRef.current = next;

      const contextTracks = activeContextTracksRef.current?.length > 0
        ? activeContextTracksRef.current
        : tracksRef.current;

      const { nextQueue, nextUnshuffledQueue } = computeToggledQueue({
        isEnabling: next,
        currentTrack: currentTrackRef.current,
        currentQueue: queueRef.current,
        activeContextTracks: contextTracks,
        unshuffledQueue: unshuffledQueueRef.current,
      });

      unshuffledQueueRef.current = nextUnshuffledQueue;
      setQueue(nextQueue);

      if (next) {
        toast.info('Shuffle enabled • Queue randomized', { title: 'Shuffle' });
      } else {
        toast.info('Shuffle disabled • Sequential playback restored', { title: 'Shuffle' });
      }

      return next;
    });
  }, [setQueue, toast]);

  // Explicit queue shuffle button
  const handleShuffleQueue = useCallback(() => {
    if (queueRef.current.length > 1) {
      const shuffled = shuffleArray(queueRef.current);
      setQueue(shuffled);
      toast.info('Queue shuffled', { title: 'Queue' });
    }
  }, [setQueue, toast]);

  // Playlist shuffle action (from Library / Playlist view or context menu)
  const handleShufflePlaylist = useCallback((playlistTracks) => {
    if (!playlistTracks || playlistTracks.length === 0) return;
    const randomIndex = Math.floor(Math.random() * playlistTracks.length);
    const startTrack = playlistTracks[randomIndex];
    handlePlayTrack(startTrack, playlistTracks, { forceShuffle: true });
    toast.info(`Shuffling ${playlistTracks.length} tracks`, { title: 'Shuffle' });
  }, [handlePlayTrack, setQueue, toast]);

  // Add a track to the end of the current queue
  const handleAddToQueue = useCallback((track) => {
    if (!track) return;
    setQueue((prev) => [...prev, track]);
    toast.info(`Added "${track.title}" to queue`, { title: 'Queue' });
  }, [setQueue, toast]);

  // Repeat toggle ('off' -> 'all' -> 'one' -> 'off')
  const handleToggleRepeat = () => {
    setRepeatMode((prev) => {
      if (prev === 'off') return 'all';
      if (prev === 'all') return 'one';
      return 'off';
    });
  };

  // Toggle Like
  const handleToggleLike = async (trackId = null) => {
    const id = trackId || currentTrack?.id;
    if (!id) return;
    const isNowLiked = await toggleLikeInDB(id);
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (isNowLiked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  // Delete Track from Library
  const handleDeleteTrack = async (id) => {
    await removeTrackFromDB(id);
    setTracks((prev) => prev.filter((t) => t.id !== id));
    setLikedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (currentTrack?.id === id) {
      audioEngine.pause();
      const remaining = tracks.filter((t) => t.id !== id);
      if (remaining.length > 0) {
        handlePlayTrack(remaining[0]);
      } else {
        setCurrentTrack(null);
      }
    }
  };

  // Create New Playlist via Floating Modal
  const handleCreatePlaylist = () => {
    setShowCreatePlaylistModal(true);
  };

  const handlePlaylistCreated = (newPlaylist) => {
    // If a track was pending to be added (via context menu "New playlist…"), add it now
    if (pendingAddTrackId) {
      const updated = { ...newPlaylist, trackIds: [pendingAddTrackId] };
      savePlaylist(updated).catch(console.error);
      setPlaylists((prev) => [...prev, updated]);
      setPendingAddTrackId(null);
    } else {
      setPlaylists((prev) => [...prev, newPlaylist]);
    }
    navigateTo('playlist', newPlaylist.id);
  };

  // Add track to a playlist (without navigating away), with duplicate detection
  const handleAddTrackToPlaylist = useCallback(async (trackId, targetPlaylistId) => {
    if (targetPlaylistId === '__new__') {
      setPendingAddTrackId(trackId);
      setShowCreatePlaylistModal(true);
      return;
    }

    const targetPlaylist = playlists.find((p) => p.id === targetPlaylistId);
    const targetTrack = tracksRef.current.find((t) => t.id === trackId);

    // Duplicate detection in playlist
    if (targetPlaylist && isTrackInPlaylist(targetTrack || trackId, targetPlaylist, tracksRef.current)) {
      toast.info(`"${targetTrack?.title || 'Track'}" is already in "${targetPlaylist.name}"`, {
        title: 'Already in Playlist',
      });
      return;
    }

    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== targetPlaylistId) return pl;
        if (pl.trackIds?.includes(trackId)) return pl;
        const updated = { ...pl, trackIds: [...(pl.trackIds || []), trackId] };
        savePlaylist(updated).catch(console.error);
        return updated;
      })
    );
    toast.success(`Added to "${targetPlaylist?.name || 'playlist'}"`, { title: 'Done' });
  }, [playlists, toast]);

  // Add multiple tracks to a playlist at once with duplicate detection (e.g. batch download or multi-file upload)
  const handleAddMultipleTracksToPlaylist = useCallback(async (trackIds, targetPlaylistId) => {
    if (!targetPlaylistId || !Array.isArray(trackIds) || trackIds.length === 0) return;
    const targetPlaylist = playlists.find((p) => p.id === targetPlaylistId);

    const { newTrackIds, skippedDuplicates } = filterNewTracksForPlaylist(
      trackIds,
      targetPlaylist,
      tracksRef.current
    );

    if (newTrackIds.length === 0) {
      if (skippedDuplicates.length > 0) {
        toast.info(
          `All ${skippedDuplicates.length} track(s) are already in "${targetPlaylist?.name || 'playlist'}"`,
          { title: 'Duplicate tracks skipped' }
        );
      }
      return;
    }

    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== targetPlaylistId) return pl;
        const updated = { ...pl, trackIds: [...(pl.trackIds || []), ...newTrackIds] };
        savePlaylist(updated).catch(console.error);
        return updated;
      })
    );

    if (skippedDuplicates.length > 0) {
      toast.success(
        `Added ${newTrackIds.length} track(s) to "${targetPlaylist?.name || 'playlist'}" (${skippedDuplicates.length} duplicate(s) skipped)`,
        { title: 'Added with Duplicate Detection' }
      );
    } else {
      toast.success(`Added ${newTrackIds.length} track(s) to "${targetPlaylist?.name || 'playlist'}"`, {
        title: 'Done',
      });
    }
  }, [playlists, toast]);

  // Deduplicate tracks in a playlist
  const handleDeduplicatePlaylist = useCallback(async (playlistId) => {
    const target = playlists.find((p) => p.id === playlistId);
    if (!target) return;

    const dupReport = detectPlaylistDuplicates(target, tracksRef.current);
    if (!dupReport.hasDuplicates) {
      toast.info('No duplicate tracks found in this playlist', { title: 'Playlist is Clean' });
      return;
    }

    const deduplicated = deduplicatePlaylist(target, tracksRef.current);
    setPlaylists((prev) =>
      prev.map((pl) => (pl.id === playlistId ? deduplicated : pl))
    );
    await savePlaylist(deduplicated).catch(console.error);
    toast.success(`Removed ${dupReport.duplicateCount} duplicate track(s) from "${target.name}"`, {
      title: 'Playlist Deduplicated',
    });
  }, [playlists, toast]);

  // Remove track from a specific playlist only (does NOT delete from library)
  const handleRemoveTrackFromPlaylist = useCallback(async (trackId, targetPlaylistId) => {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== targetPlaylistId) return pl;
        const updated = { ...pl, trackIds: (pl.trackIds || []).filter((id) => id !== trackId) };
        savePlaylist(updated).catch(console.error);
        return updated;
      })
    );
    toast.info('Removed from playlist', { title: 'Done' });
  }, [toast]);

  // Delete Playlist Completely
  const handleDeletePlaylist = useCallback(async (playlistId) => {
    try {
      await removePlaylistFromDB(playlistId);
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (selectedPlaylistId === playlistId) {
        navigateTo('home', null);
      }
      toast.success('Playlist deleted', { title: 'Deleted' });
    } catch (err) {
      console.error('Failed to delete playlist:', err);
      toast.error('Failed to delete playlist');
    }
  }, [selectedPlaylistId, toast, navigateTo]);

  // Update Playlist Details & Avatar Cover
  const handleUpdatePlaylist = useCallback(async (updatedPlaylist) => {
    try {
      await savePlaylist(updatedPlaylist);
      setPlaylists((prev) =>
        prev.map((p) => (p.id === updatedPlaylist.id ? updatedPlaylist : p))
      );
      toast.success(`Updated "${updatedPlaylist.name}" cover & details!`, {
        title: 'Playlist updated',
      });
      setEditingPlaylist(null);
    } catch (err) {
      console.error('Failed to update playlist details:', err);
      toast.error('Failed to save playlist changes');
    }
  }, [toast]);

  // Open right-click context menu for playlists
  const handlePlaylistContextMenu = useCallback((e, playlist) => {
    e.preventDefault();
    e.stopPropagation();
    setPlaylistContextMenu({
      x: e.clientX,
      y: e.clientY,
      playlist,
    });
  }, []);

  // Request deletion with confirmation dialog
  const handleRequestDeletePlaylist = useCallback(async (playlist) => {
    setPlaylistContextMenu(null);
    const confirmed = await confirm({
      title: `Delete "${playlist.name}"?`,
      message: 'Are you sure you want to delete this playlist? The audio tracks will remain in your library.',
      confirmLabel: 'Delete Playlist',
      cancelLabel: 'Keep Playlist',
      variant: 'danger',
    });
    if (confirmed) {
      await handleDeletePlaylist(playlist.id);
    }
  }, [confirm, handleDeletePlaylist]);

  // Open Downloader with optional query
  const handleOpenDownloader = (query = '') => {
    setPrefilledDownloaderQuery(query);
    navigateTo('downloader', null);
  };



  // Keyboard navigation shortcuts (⌘[ / ⌘] or Alt+Left / Alt+Right)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      if ((e.metaKey || e.altKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        handleGoBack();
      } else if ((e.metaKey || e.altKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        handleGoForward();
      } else if (e.metaKey && e.key === '[') {
        e.preventDefault();
        handleGoBack();
      } else if (e.metaKey && e.key === ']') {
        e.preventDefault();
        handleGoForward();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleGoBack, handleGoForward]);

  return (
    <div className="aura-app-layout">
      {/* Main Body (Sidebar + Central Content View) */}
      <div className="aura-main-wrapper">
        {/* Desktop Sidebar */}
        <Sidebar
          sidebarWidth={sidebarWidth}
          isResizingSidebar={isResizingSidebar}
          currentView={currentView}
          setCurrentView={(v) => navigateTo(v, null)}
          onNavigate={navigateTo}
          playlists={playlists}
          likedCount={likedIds.size}
          user={user}
          onOpenAuth={() => setShowAuthModal(true)}
          onCreatePlaylist={handleCreatePlaylist}
          onOpenEqualizer={handleOpenEqualizer}
          onOpenShare={() => setShowShare(true)}
          onOpenSupabase={() => setShowSupabaseModal(true)}
          activeFilter={sidebarFilter}
          setActiveFilter={setSidebarFilter}
          selectedPlaylistId={selectedPlaylistId}
          setSelectedPlaylistId={setSelectedPlaylistId}
          onPlaylistContextMenu={handlePlaylistContextMenu}
          activeDownloads={activeDownloads}
        />

        {/* Horizontal Resizer between Sidebar and Main Content */}
        <div
          className={`aura-resizer-col ${isResizingSidebar ? 'is-resizing' : ''}`}
          onMouseDown={handleSidebarResizeStart}
          onTouchStart={handleSidebarResizeStart}
          onDoubleClick={handleResetSidebarWidth}
          title="Drag to resize sidebar width • Double-click to reset"
          role="separator"
          aria-orientation="vertical"
        >
          <div className="aura-resizer-line" />
        </div>

        {/* Central Viewport */}
        <main className={`aura-main-content ${isResizingSidebar ? 'is-resizing' : ''}`}>
          <TopBar
            currentView={currentView}
            selectedPlaylistId={selectedPlaylistId}
            user={user}
            onOpenAuth={() => setShowAuthModal(true)}
            onOpenShare={() => setShowShare(true)}
            onOpenEqualizer={handleOpenEqualizer}
            onOpenSupabase={() => setShowSupabaseModal(true)}
            currentTrack={currentTrack}
            onOpenDownloader={() => navigateTo('downloader', null)}
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            onGoBack={handleGoBack}
            onGoForward={handleGoForward}
            onGoHome={handleGoHome}
            activeDownloads={activeDownloads}
            cloudIssue={cloudIssue}
          />

          {/* Pure Playlists & Collection Main View */}
          {currentView === 'home' && (
            <HomeView
              playlists={playlists}
              tracks={tracks}
              likedCount={likedIds.size}
              onPlayTrack={handlePlayTrack}
              onOpenPlaylist={(type) => {
                navigateTo('playlist', type);
              }}
              onCreatePlaylist={handleCreatePlaylist}
              onOpenDownloader={() => navigateTo('downloader', null)}
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              onTogglePlay={handleTogglePlay}
              onPlaylistContextMenu={handlePlaylistContextMenu}
              onEditPlaylist={(pl) => setEditingPlaylist(pl)}
            />
          )}

          {(currentView === 'library' || currentView === 'playlist') && (
            <LibraryView
              playlistId={selectedPlaylistId}
              playlists={playlists}
              tracks={tracks}
              likedIds={likedIds}
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              isShuffle={isShuffle}
              onToggleShuffle={handleToggleShuffle}
              onShufflePlaylist={handleShufflePlaylist}
              onAddToQueue={handleAddToQueue}
              onPlayTrack={handlePlayTrack}
              onTogglePlay={handleTogglePlay}
              onToggleLike={handleToggleLike}
              onDeleteTrack={handleDeleteTrack}
              onAddTrackToPlaylist={handleAddTrackToPlaylist}
              onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
              onDeduplicatePlaylist={handleDeduplicatePlaylist}
              onBack={() => {
                handleGoBack();
              }}
              onOpenDownloader={() => navigateTo('downloader', null)}
              onOpenCreatePlaylist={() => setShowCreatePlaylistModal(true)}
              onDeletePlaylist={handleDeletePlaylist}
              onPlaylistContextMenu={handlePlaylistContextMenu}
              onEditPlaylist={(pl) => setEditingPlaylist(pl)}
              toast={toast}
              onOfflineDownloadComplete={async () => setTracks(await getAllTracks())}
            />
          )}

          {/* Persistently Mounted Downloader View: Retains Search State and Background Downloads */}
          <div
            className="pulse-downloader-mount-wrapper"
            style={{
              display: currentView === 'downloader' ? 'contents' : 'none',
            }}
          >
            {hasOpenedDownloader && <Suspense fallback={<div role="status" style={{ padding: 24 }}>Loading downloads…</div>}>
            <DownloaderView
              prefilledQuery={prefilledDownloaderQuery}
              playlists={playlists}
              tracks={tracks}
              onOpenCreatePlaylist={() => setShowCreatePlaylistModal(true)}
              onAddTrackToPlaylist={handleAddTrackToPlaylist}
              onAddMultipleTracksToPlaylist={handleAddMultipleTracksToPlaylist}
              onTrackAdded={(newTrack, targetPlaylistId) => {
                setTracks((prev) => {
                  const filtered = prev.filter((t) => t.id !== newTrack.id);
                  return [newTrack, ...filtered];
                });
                if (!currentTrackRef.current) {
                  handlePlayTrack(newTrack);
                }
              }}
              onPlayTrack={handlePlayTrack}
              toast={toast}
              onDownloadStatusChange={handleDownloadStatusChange}
            />
            </Suspense>}
          </div>
        </main>
      </div>

      {/* Desktop Player Bar */}
      <PlayerBar
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        isShuffle={isShuffle}
        repeatMode={repeatMode}
        isLiked={currentTrack ? likedIds.has(currentTrack.id) : false}
        showQueue={showQueue}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrevTrack}
        onNext={handleNextTrack}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleShuffle={handleToggleShuffle}
        onToggleRepeat={handleToggleRepeat}
        onToggleLike={() => handleToggleLike()}
        onToggleQueue={() => setShowQueue(!showQueue)}
        onOpenEqualizer={handleOpenEqualizer}
        onOpenFullscreen={() => setShowFullMobilePlayer(true)}
      />

      {/* Mobile Floating MiniPlayer (Above Navigation Bar) */}
      <MobileMiniPlayer
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        isLiked={currentTrack ? likedIds.has(currentTrack.id) : false}
        onTogglePlay={handleTogglePlay}
        onNext={handleNextTrack}
        onToggleLike={() => handleToggleLike()}
        onOpenFullscreen={() => setShowFullMobilePlayer(true)}
      />

      {/* Mobile Bottom Navigation Bar (iPhone & Android) */}
      <MobileBottomNav
        currentView={currentView}
        setCurrentView={navigateTo}
        user={user}
        onOpenAuth={() => setShowAuthModal(true)}
        onOpenShare={() => setShowShare(true)}
        activeDownloads={activeDownloads}
      />

      {/* Fullscreen Mobile Player Overlay */}
      <MobileFullPlayer
        isOpen={showFullMobilePlayer}
        onClose={() => setShowFullMobilePlayer(false)}
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        onVolumeChange={handleVolumeChange}
        isLiked={currentTrack ? likedIds.has(currentTrack.id) : false}
        isShuffle={isShuffle}
        repeatMode={repeatMode}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrevTrack}
        onNext={handleNextTrack}
        onSeek={handleSeek}
        onToggleShuffle={handleToggleShuffle}
        onToggleRepeat={handleToggleRepeat}
        onToggleLike={() => handleToggleLike()}
        onOpenEqualizer={handleOpenEqualizer}
        onOpenQueue={() => setShowQueue(true)}
        onOpenShare={() => setShowShare(true)}
        onOpenSupabase={() => setShowSupabaseModal(true)}
      />

      {/* Modals */}
      <EqualizerModal isOpen={showEqualizer} onClose={() => setShowEqualizer(false)} />

      {showQueue && (
        <QueueModal
          isOpen={showQueue}
          onClose={() => setShowQueue(false)}
          currentTrack={currentTrack}
          queue={queue}
          isShuffle={isShuffle}
          onToggleShuffle={handleToggleShuffle}
          onShuffleQueue={handleShuffleQueue}
          onPlayFromQueue={(track, idx) => {
            const queuePosition = queueIndexRef.current.get(track.id) ?? idx;
            handlePlayTrack(track, queue.slice(queuePosition + 1), { isQueueAdvance: true });
          }}
          onPlayTrack={handlePlayTrack}
          onRemoveFromQueue={(idx) => setQueue((prev) => prev.filter((_, i) => i !== idx))}
          onClearQueue={() => setQueue([])}
        />
      )}

      <ShareModal
        isOpen={showShare}
        onClose={() => setShowShare(false)}
        tracks={tracks}
        playlists={playlists}
        localSyncStatus={localSyncStatus}
        onLocalSync={() => {
          setLocalSyncStatus('syncing');
          void refreshCompanionRef.current?.();
        }}
        toast={toast}
      />

      <SupabaseModal
        isOpen={showSupabaseModal}
        cloudIssue={cloudIssue}
        onCloudIssue={setCloudIssue}
        onClose={() => setShowSupabaseModal(false)}
        onSyncSuccess={(res) => {
          if (res.tracks) setTracks(res.tracks);
          if (res.playlists) setPlaylists(res.playlists);
          if (res.likedIds) setLikedIds(res.likedIds);
        }}
      />

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => {
          setShowAuthModal(false);
          setAuthModalMode('login');
        }}
        user={user}
        onAuthSuccess={(u) => setUser(u)}
        initialMode={authModalMode}
      />

      <CreatePlaylistModal
        isOpen={showCreatePlaylistModal}
        onClose={() => setShowCreatePlaylistModal(false)}
        onPlaylistCreated={handlePlaylistCreated}
        currentTrackId={currentTrack?.id}
        toast={toast}
      />

      {/* Edit Playlist Details & Avatar Modal (like Spotify) */}
      {editingPlaylist && (
        <EditPlaylistModal
          isOpen={Boolean(editingPlaylist)}
          playlist={editingPlaylist}
          onClose={() => setEditingPlaylist(null)}
          onSave={handleUpdatePlaylist}
          toast={toast}
        />
      )}

      {/* Playlist Context Menu */}
      {playlistContextMenu && (
        <PlaylistContextMenu
          x={playlistContextMenu.x}
          y={playlistContextMenu.y}
          playlist={playlistContextMenu.playlist}
          onClose={() => setPlaylistContextMenu(null)}
          onOpen={() => {
            navigateTo('playlist', playlistContextMenu.playlist.id);
            setPlaylistContextMenu(null);
          }}
          onPlay={() => {
            const pl = playlistContextMenu.playlist;
            if (pl.trackIds && pl.trackIds.length > 0) {
              const plTracks = tracks.filter((t) => pl.trackIds.includes(t.id));
              if (plTracks.length > 0) {
                if (isShuffleRef.current) {
                  handleShufflePlaylist(plTracks);
                } else {
                  handlePlayTrack(plTracks[0], plTracks);
                }
              }
            }
            setPlaylistContextMenu(null);
          }}
          onShuffle={() => {
            const pl = playlistContextMenu.playlist;
            if (pl.trackIds && pl.trackIds.length > 0) {
              const plTracks = tracks.filter((t) => pl.trackIds.includes(t.id));
              if (plTracks.length > 0) {
                handleShufflePlaylist(plTracks);
              }
            }
            setPlaylistContextMenu(null);
          }}
          onEdit={() => {
            const pl = playlistContextMenu.playlist;
            setPlaylistContextMenu(null);
            setEditingPlaylist(pl);
          }}
          onDelete={() => handleRequestDeletePlaylist(playlistContextMenu.playlist)}
        />
      )}

      {/* Confirmation Dialog */}
      <ConfirmDialog {...dialogProps} />

      {/* In-App Toast Notifications */}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

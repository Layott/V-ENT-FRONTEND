'use client';

import { appLocale } from '@/lib/appLocale';
import { useAutoRefresh } from '@/lib/useLiveData';
import { apiMessage } from '@/lib/apiMessage';
import FounderBadge from '@/components/founder-badge/FounderBadge';
import UserPicker from '@/components/user-picker/UserPicker';
import { mediaUrl, hideBroken } from '@/lib/mediaUrl';
import SignInToEngage from '@/components/community/SignInToEngage';
import NeedsAccount from '@/components/needs-account/NeedsAccount';
import { useEffect, useMemo, useState, Suspense, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Image from '@/components/media-image/MediaImage';
import Avatar from '@/components/avatar/Avatar';
import Link from 'next/link';
import { FaHeart, FaRegHeart, FaRegComment, FaShare, FaBookmark, FaRegBookmark, FaComments, FaUsers, FaEnvelope, FaCrosshairs, FaImage, FaPaperPlane, FaPoll, FaThumbtack, FaLock, FaSearch, FaPlus, FaCheck } from 'react-icons/fa';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import styles from './community.module.css';
import useGames from '@/hooks/useGames';
import { COUNTRIES } from '@/constants/countries';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import UserChip from '@/components/user-chip/UserChip';
import ErrorState from '@/components/error-state/ErrorState';
import { fuzzyMatches } from '@/lib/fuzzy';
const TABS = [{
  id: 'feed',
  label: 'Feed',
  icon: <FaComments />
}, {
  id: 'forums',
  label: 'Forums',
  icon: <FaComments />
// Clubs is deliberately absent.
//
// CEO, 7 September 2026: "lets remove the clubs feature for now, i dont want
// to turn the website into a place of chatting."
//
// The tab, the routes and the sitemap entries are gone. The Django models,
// endpoints and data are untouched, because there were zero clubs, zero
// members and zero club posts on production, and "for now" should cost one
// revert rather than a destructive migration.
}, {
  id: 'dms',
  label: 'DMs',
  icon: <FaEnvelope />
}, {
  id: 'challenges',
  label: 'Challenges',
  icon: <FaCrosshairs />
}];

// A tab that has been renamed still has to answer to its old address. Anybody
// who bookmarked or shared ?tab=scrims should land on Challenges rather than
// being quietly dropped back on the feed.
const TAB_ALIASES = { scrims: 'challenges' };

// The status in a reader's words rather than the database's. It was printed
// straight off the API - `in_progress`, `cancelled` - so a French reader saw
// English column values under French headings.
const challengeStatusWord = (tt, status) => ({
  open: tt('ui.status.open.7c28', 'Open'),
  accepted: tt('ui.matched.1bf3', 'Matched'),
  in_progress: tt('ui.progress.f61e', 'In Progress'),
  played: tt('ui.played.6c19', 'Played'),
  completed: tt('ui.completed.1798', 'Completed'),
  cancelled: tt('ui.cancelled.2e77', 'Called off'),
}[status] || status);

const FORUM_CATEGORIES = ['All', 'General', 'Tournaments', 'Anime', 'Marketplace', 'Tech'];

const relativeTime = iso => {
  if (!iso) return '';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return `${diffSec}s`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d`;
  return new Date(iso).toLocaleDateString(appLocale(), {
    day: 'numeric',
    month: 'short'
  });
};
const formatDateTime = iso => {
  if (!iso) return '';
  return new Date(iso).toLocaleString(appLocale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
};
const CommunityInner = () => {
  const tx = useTx();
  const tt = useT();
  const {
    data: session,
    status: sessionStatus
  } = useSession();
  const {
    gameTitles
  } = useGames();
  const token = session?.user?.sessionToken || '';

  // Reading the community needs no account; writing to it does. Derived
  // from the token rather than from `status`, because a resolved session
  // with no token cannot write either and would fail the same way.
  const signedIn = Boolean(token);

  // Every read and write here needs the Bearer token. Without it writes answer
  // 401, and reads come back with every viewer flag (liked / joined / owner)
  // false - so nothing fetches until the session has resolved.
  const authHeaders = () => ({
    'Content-Type': 'application/json',
    ...(token ? {
      Authorization: `Bearer ${token}`
    } : {})
  });
  const sessionReady = sessionStatus !== 'loading';
  const router = useRouter();
  const searchParams = useSearchParams();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || '';
  const tabParam = searchParams.get('tab');
  const resolvedTab = TAB_ALIASES[tabParam] || tabParam;
  const initialTab = TABS.find(t => t.id === resolvedTab) ? resolvedTab : 'feed';
  const [activeTab, setActiveTab] = useState(initialTab);

  // Share was a button with a count beside it and no handler at all, on both
  // the feed and the post page. There is no share endpoint, so what it does is
  // hand over the address: the native sheet where a browser has one, the
  // clipboard where it does not.
  const [shareNote, setShareNote] = useState('');
  const sharePost = async (post) => {
    const url = `${window.location.origin}/community/post/${post.slug || post.id}`;
    const title = post.title || tt('community.aPost', 'A post on V-ENT');
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShareNote(tt('community.linkCopied', 'Link copied.'));
      setTimeout(() => setShareNote(''), 2000);
    } catch {
      // Cancelling the sheet lands here, and is not a failure.
    }
  };
  const [me, setMe] = useState({
    username: 'you',
    full_name: 'You',
    avatar: null
  });
  useEffect(() => {
    try {
      const stored = typeof window !== 'undefined' ? localStorage.getItem('userProfile') : null;
      if (stored) {
        const p = JSON.parse(stored);
        setMe({
          username: p.username || 'you',
          full_name: p.full_name || p.fullname || 'You',
          avatar: p.profile_picture
        });
      }
    } catch {
      /* ignore */
    }
  }, []);
  const handleTabChange = id => {
    setActiveTab(id);
    const params = new URLSearchParams(searchParams.toString());
    if (id === 'feed') params.delete('tab');else params.set('tab', id);
    router.replace(`/community${params.toString() ? `?${params}` : ''}`, {
      scroll: false
    });
  };

  // ─── FEED ───
  const [posts, setPosts] = useState([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [composeText, setComposeText] = useState('');
  const [composeImage, setComposeImage] = useState('');
  // The FILE itself. `composeImage` is only the preview: sending the data URL
  // is what made every attached picture vanish.
  const [composeFile, setComposeFile] = useState(null);
  const [composeError, setComposeError] = useState('');
  const [composing, setComposing] = useState(false);
  const [feedQuery, setFeedQuery] = useState('');
  const fileInputRef = useRef(null);
  // A feed that never refreshed. Somebody else's post arriving is the entire
  // reason this page exists, and it needed a reload.
  const [feedTick, setFeedTick] = useState(0);
  // One failure sentence per tab. Each tab falls through to its own empty
  // state when a list is empty, and a request that never came back used to
  // fall through to the same sentence: "No threads in this category." for a
  // network that was down. The sentence is now the server's own, translated,
  // and it stays until the retry succeeds.
  const [loadErrors, setLoadErrors] = useState({});
  const loadFailed = (which, err, key, english) => setLoadErrors(e => ({
    ...e, [which]: apiMessage(tt, err, key, english) }));
  const loadCleared = (which) => setLoadErrors(e => (e[which] ? { ...e, [which]: null } : e));
  const loadError = loadErrors[activeTab] || null;
  useAutoRefresh(() => setFeedTick(t => t + 1), [], { interval: 20000 });

  const loadPosts = async (quiet = false) => {
    if (!quiet) setFeedLoading(true);
    loadCleared('feed');
    try {
      const res = await fetch(`${apiUrl}/post/list/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') setPosts(data.data.posts || []);
      else loadFailed('feed', data, 'community.feedLoadFailed', 'The feed did not load.');
    } catch (err) {
      loadFailed('feed', err, 'community.feedLoadFailed', 'The feed did not load.');
    } finally {
      setFeedLoading(false);
    }
  };
  useEffect(() => {
    if (sessionReady && activeTab === 'feed') loadPosts(feedTick > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, token, sessionReady, feedTick]);
  const handleCreatePost = async () => {
    if (!composeText.trim() && !composeFile) return;
    setComposeError('');
    setComposing(true);
    try {
      // multipart, because the picture is a FILE. It used to be read into a
      // data URL and posted inside a JSON body, which arrives at Django as a
      // string and leaves request.FILES empty, so every attached image was
      // silently dropped. Same fault as the organisation logo on 4 September.
      const form = new FormData();
      form.append('body', composeText.trim());
      form.append('content', composeText.trim());
      if (composeFile) form.append('image', composeFile);

      // No Content-Type: the browser must set the multipart boundary itself,
      // and naming it by hand is what breaks the parse on the other side.
      const { 'Content-Type': _drop, ...headers } = authHeaders();
      const res = await fetch(`${apiUrl}/post/create/`, {
        method: 'POST', headers, body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (data.status === 'success' && data.data?.post) {
        setPosts(prev => [data.data.post, ...prev]);
        setComposeText('');
        setComposeImage('');
        setComposeFile(null);
        return;
      }
      // Said out loud. It used to fail in complete silence, so an image-only
      // post looked like a button that did nothing.
      setComposeError(apiMessage(tt, data, 'community.postFailed',
        'That did not post. Try again.'));
    } catch (err) {
      setComposeError(apiMessage(tt, err, 'community.postFailed',
        'That did not post. Try again.'));
    } finally {
      setComposing(false);
    }
  };
  const handleFileChange = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    // The FILE is what gets sent. The data URL is only ever the preview.
    setComposeFile(file);
    const reader = new FileReader();
    reader.onload = ev => setComposeImage(ev.target.result);
    reader.readAsDataURL(file);
  };
  const handleAttachImage = () => fileInputRef.current?.click();
  // The like, reading the names the API actually sends.
  //
  // CEO, 7 September: "the like button and the others are not really working."
  // The API was fine: /post/<id>/like/ answers 200 and toggles correctly. The
  // FEED was reading `is_liked`, which the payload does not contain. It sends
  // `liked_by_me` and `like_count`. So every like registered and the heart
  // never filled, which from the outside is a dead button.
  //
  // The answer is now applied rather than assumed, so a refused like puts the
  // heart back instead of leaving a lie on screen until the next refresh.
  const handleToggleLike = async postId => {
    const before = posts.find(p => p.id === postId);
    setPosts(prev => prev.map(p => p.id === postId ? {
      ...p,
      liked_by_me: !p.liked_by_me,
      liked: !p.liked_by_me,
      like_count: (p.like_count ?? p.likes_count ?? 0) + (p.liked_by_me ? -1 : 1),
      likes_count: (p.like_count ?? p.likes_count ?? 0) + (p.liked_by_me ? -1 : 1)
    } : p));
    try {
      const res = await fetch(`${apiUrl}/post/${postId}/like/`, {
        method: 'POST',
        headers: authHeaders()
      });
      const body = await res.json().catch(() => ({}));
      if (body?.status === 'success') {
        const d = body.data || {};
        setPosts(prev => prev.map(p => p.id === postId ? {
          ...p,
          liked_by_me: Boolean(d.liked_by_me),
          liked: Boolean(d.liked_by_me),
          like_count: d.like_count ?? p.like_count,
          likes_count: d.like_count ?? p.likes_count
        } : p));
        return;
      }
      if (before) setPosts(prev => prev.map(p => p.id === postId ? before : p));
    } catch (err) {
      if (before) setPosts(prev => prev.map(p => p.id === postId ? before : p));
    }
  };
  const filteredPosts = useMemo(() => {
    const q = feedQuery.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter(p => fuzzyMatches(q, p.content) || fuzzyMatches(q, p.author?.username));
  }, [posts, feedQuery]);

  // ─── FORUMS ───
  const [threads, setThreads] = useState([]);
  const [threadsLoading, setThreadsLoading] = useState(true);
  const [forumCategory, setForumCategory] = useState('All');
  const [showNewThread, setShowNewThread] = useState(false);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadBody, setNewThreadBody] = useState('');
  const [newThreadCategory, setNewThreadCategory] = useState('General');
  const loadThreads = async () => {
    setThreadsLoading(true);
    loadCleared('forums');
    try {
      const res = await fetch(`${apiUrl}/thread/list/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') setThreads(data.data.threads || []);
      else loadFailed('forums', data, 'community.threadsLoadFailed', 'The threads did not load.');
    } catch (err) {
      loadFailed('forums', err, 'community.threadsLoadFailed', 'The threads did not load.');
    } finally {
      setThreadsLoading(false);
    }
  };
  useEffect(() => {
    if (sessionReady && activeTab === 'forums') loadThreads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, token, sessionReady]);
  const filteredThreads = useMemo(() => {
    if (forumCategory === 'All') return threads;
    return threads.filter(t => t.category === forumCategory);
  }, [threads, forumCategory]);
  const handleCreateThread = async () => {
    if (!newThreadTitle.trim() || !newThreadBody.trim()) return;
    try {
      const res = await fetch(`${apiUrl}/thread/create/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          title: newThreadTitle.trim(),
          body: newThreadBody.trim(),
          category: newThreadCategory
        })
      });
      const data = await res.json();
      if (data.status === 'success' && data.data?.thread) {
        setThreads(prev => [data.data.thread, ...prev]);
        setNewThreadTitle('');
        setNewThreadBody('');
        setNewThreadCategory('General');
        setShowNewThread(false);
      }
    } catch (err) {
      console.error('Create thread error:', err);
    }
  };

  // ─── CLUBS ───
  const [clubs, setClubs] = useState([]);
  const [clubsLoading, setClubsLoading] = useState(true);
  const [clubQuery, setClubQuery] = useState('');
  const loadClubs = async () => {
    setClubsLoading(true);
    loadCleared('clubs');
    try {
      const res = await fetch(`${apiUrl}/club/list/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') setClubs(data.data.clubs || []);
      else loadFailed('clubs', data, 'community.clubsLoadFailed', 'The clubs did not load.');
    } catch (err) {
      loadFailed('clubs', err, 'community.clubsLoadFailed', 'The clubs did not load.');
    } finally {
      setClubsLoading(false);
    }
  };
  useEffect(() => {
    if (sessionReady && activeTab === 'clubs') loadClubs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, token, sessionReady]);
  // "Mine" is what makes an owned club findable rather than merely present.
  // Two presses from this page - the Clubs tab, then the card - only holds if
  // the card is on screen, and it is not once the list is long.
  const [clubScope, setClubScope] = useState('all');
  const filteredClubs = useMemo(() => {
    const q = clubQuery.trim().toLowerCase();
    let rows = clubs;
    if (clubScope === 'mine') rows = rows.filter(c => c.is_owner || c.is_joined);
    if (!q) return rows;
    return rows.filter(c => fuzzyMatches(q, c.name) || fuzzyMatches(q, c.game));
  }, [clubs, clubQuery, clubScope]);
  const myClubCount = useMemo(
    () => clubs.filter(c => c.is_owner || c.is_joined).length, [clubs]);

  // Creating one. The control is not rendered live to somebody signed out:
  // a form that answers 401 after they have filled it in tells them what they
  // needed only once the effort is spent.
  const [clubFormOpen, setClubFormOpen] = useState(false);
  const [clubDraft, setClubDraft] = useState({ name: '', description: '', game: '', is_private: false });
  const [clubSaving, setClubSaving] = useState(false);
  const [clubProblem, setClubProblem] = useState('');
  const handleCreateClub = async (e) => {
    e.preventDefault();
    if (clubSaving) return;
    const name = clubDraft.name.trim();
    if (!name) {
      setClubProblem(tt('community.clubNameNeeded', 'Give the club a name.'));
      return;
    }
    setClubSaving(true);
    setClubProblem('');
    try {
      const res = await fetch(`${apiUrl}/club/create/`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description: clubDraft.description.trim(),
          game: clubDraft.game || undefined,
          is_private: clubDraft.is_private,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        setClubProblem(apiMessage(tt, data, 'api.couldNotCreateClub', 'That club could not be created.'));
        return;
      }
      const made = data.data?.club;
      setClubFormOpen(false);
      setClubDraft({ name: '', description: '', game: '', is_private: false });
      // Straight into it. Making a club and being returned to a list to hunt
      // for it is the same as not being told whether it worked.
      if (made?.slug || made?.id) router.push(`/community/club/${made.slug || made.id}`);
      else loadClubs();
    } catch (err) {
      console.error('Create club error:', err);
      setClubProblem(tt('api.networkError', 'Could not reach the server.'));
    } finally {
      setClubSaving(false);
    }
  };
  const handleJoinClub = async id => {
    setClubs(prev => prev.map(c => c.id === id ? {
      ...c,
      is_joined: true,
      member_count: c.member_count + 1
    } : c));
    try {
      await fetch(`${apiUrl}/club/${id}/join/`, {
        method: 'POST',
        headers: authHeaders()
      });
    } catch (err) {
      console.error('Join club error:', err);
    }
  };

  // ─── DMs ───
  const [dmThreads, setDmThreads] = useState([]);
  const [dmsLoading, setDmsLoading] = useState(true);
  const [activeDm, setActiveDm] = useState(null);
  const [dmInput, setDmInput] = useState('');
  const [dmContactQuery, setDmContactQuery] = useState('');
  const [dmSending, setDmSending] = useState(false);
  const [dmError, setDmError] = useState('');
  const loadDms = async () => {
    setDmsLoading(true);
    loadCleared('dms');
    try {
      const res = await fetch(`${apiUrl}/dm/list/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') setDmThreads(data.data.conversations || []);
      else loadFailed('dms', data, 'community.dmsLoadFailed', 'Your conversations did not load.');
    } catch (err) {
      loadFailed('dms', err, 'community.dmsLoadFailed', 'Your conversations did not load.');
    } finally {
      setDmsLoading(false);
    }
  };
  useEffect(() => {
    // Messages are private: nothing is asked of the API until somebody is
    // signed in (Apple review S25; it answered 401 to every visitor).
    if (sessionReady && signedIn && activeTab === 'dms') loadDms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, token, sessionReady]);

  // The API keys each conversation by the person on the other end.
  const otherOf = convo => convo?.with || null;
  const filteredDmThreads = useMemo(() => {
    const q = dmContactQuery.trim().toLowerCase();
    if (!q) return dmThreads;
    return dmThreads.filter(t => {
      const other = otherOf(t);
      return fuzzyMatches(q, other?.full_name) || fuzzyMatches(q, other?.username);
    });
  }, [dmThreads, dmContactQuery]);
  const openDm = async convo => {
    // On a phone (and any screen where the two panes stack) the list comes
    // first and a conversation opens on its own screen (CEO, 12 November
    // 2026, inbox 594-22). Stacked, the empty "Pick a conversation" pane sat
    // under the list as a screen of grey before anything happened.
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      router.push(`/community/dm/${encodeURIComponent(convo.slug || convo.id)}`);
      return;
    }
    setDmError('');
    setActiveDm({
      ...convo,
      messages: []
    });
    try {
      const res = await fetch(`${apiUrl}/dm/${convo.id}/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') {
        setActiveDm({
          ...data.data.conversation,
          messages: data.data.messages || []
        });
        // Opening marks it read server-side; mirror that in the list.
        setDmThreads(prev => prev.map(t => t.id === convo.id ? {
          ...t,
          unread_count: 0
        } : t));
      } else {
        setDmError(apiMessage(tt, data, "api.couldNotOpenThatConversation", "Could not open that conversation."));
      }
    } catch (err) {
      console.error('Open DM error:', err);
      setDmError(tt('msg.noReach', 'Could not reach the server.'));
    }
  };
  const handleSendDm = async () => {
    if (!dmInput.trim() || !activeDm || dmSending) return;
    setDmSending(true);
    const localId = `dmsg_local_${Date.now()}`;
    const optimisticMsg = {
      id: localId,
      body: dmInput.trim(),
      mine: true,
      created_at: new Date().toISOString(),
      _local: true
    };
    setActiveDm(prev => ({
      ...prev,
      messages: [...(prev.messages || []), optimisticMsg]
    }));
    const text = dmInput.trim();
    setDmInput('');

    // Drop the optimistic row: either swap in the row the server stored, or
    // pull it back out so a failed send never looks delivered.
    const replaceLocal = (messages, serverMsg) => serverMsg ? (messages || []).map(m => m.id === localId ? serverMsg : m) : (messages || []).filter(m => m.id !== localId);
    try {
      const res = await fetch(`${apiUrl}/dm/${activeDm.id}/send/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          body: text
        })
      });
      const data = await res.json();
      const serverMsg = data.status === 'success' ? data.data?.message : null;
      if (!serverMsg) setDmError(apiMessage(tt, data, "api.messageNotSent", "Message not sent."));
      setActiveDm(prev => prev ? {
        ...prev,
        messages: replaceLocal(prev.messages, serverMsg)
      } : prev);
      if (serverMsg) {
        setDmThreads(prev => prev.map(t => t.id === activeDm.id ? {
          ...t,
          last_message: serverMsg.body,
          last_message_at: serverMsg.created_at
        } : t));
      }
    } catch (err) {
      console.error('Send DM error:', err);
      setDmError(tt('msg.noReachNotSent', 'Could not reach the server. Message not sent.'));
      setActiveDm(prev => prev ? {
        ...prev,
        messages: replaceLocal(prev.messages, null)
      } : prev);
    } finally {
      setDmSending(false);
    }
  };

  // Starting a conversation: the API creates it on the first message.
  // /community?tab=dms&to=<username> opens the composer prefilled, which is how
  // "Message" buttons elsewhere on the site hand off to DMs.
  const dmTarget = searchParams.get('to') || '';
  const [newDmOpen, setNewDmOpen] = useState(Boolean(dmTarget));
  const [newDmUsername, setNewDmUsername] = useState(dmTarget);
  const [newDmBody, setNewDmBody] = useState('');
  const [newDmSending, setNewDmSending] = useState(false);
  const [newDmError, setNewDmError] = useState('');
  const handleStartDm = async () => {
    if (!newDmUsername.trim() || !newDmBody.trim() || newDmSending) return;
    setNewDmSending(true);
    setNewDmError('');
    try {
      const res = await fetch(`${apiUrl}/dm/new/send/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          username: newDmUsername.trim().replace(/^@/, ''),
          body: newDmBody.trim()
        })
      });
      const data = await res.json();
      if (data.status === 'success') {
        setNewDmOpen(false);
        setNewDmUsername('');
        setNewDmBody('');
        await loadDms();
        await openDm({
          id: data.data.conversation_id
        });
      } else {
        setNewDmError(apiMessage(tt, data, "api.couldNotStartThatConversation", "Could not start that conversation."));
      }
    } catch (err) {
      console.error('Start DM error:', err);
      setNewDmError(tt('msg.noReach', 'Could not reach the server.'));
    } finally {
      setNewDmSending(false);
    }
  };

  // ─── SCRIMS ───
  const [scrims, setScrims] = useState([]);
  const [scrimsLoading, setScrimsLoading] = useState(true);
  const [scrimFilters, setScrimFilters] = useState({
    game: '',
    country: '',
    status: ''
  });
  // Whether a filter narrows the challenge list: with none set, an empty list
  // is not "no match for your filters" (inbox 629, check-empty-blame).
  const scrimFiltersSet = Boolean(scrimFilters.game || scrimFilters.country || scrimFilters.status);
  const [myTeams, setMyTeams] = useState([]);
  const [acceptFor, setAcceptFor] = useState(null); // scrim id awaiting a team choice
  const [scrimError, setScrimError] = useState('');
  const loadScrims = async () => {
    setScrimsLoading(true);
    loadCleared('scrims');
    try {
      const params = new URLSearchParams();
      if (scrimFilters.game) params.set('game', scrimFilters.game);
      if (scrimFilters.country) params.set('country', scrimFilters.country);
      if (scrimFilters.status) params.set('status', scrimFilters.status);
      const qs = params.toString();
      const res = await fetch(`${apiUrl}/scrim/list/${qs ? `?${qs}` : ''}`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') setScrims(data.data.scrims || []);
      else loadFailed('scrims', data, 'community.scrimsLoadFailed', 'The challenges did not load.');
    } catch (err) {
      loadFailed('scrims', err, 'community.scrimsLoadFailed', 'The challenges did not load.');
    } finally {
      setScrimsLoading(false);
    }
  };

  // Accepting a scrim means bringing one of your own teams, so the list is
  // needed before the Accept button can do anything.
  const loadMyTeams = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${apiUrl}/team/my-teams/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') setMyTeams(data.data.teams || []);
    } catch (err) {
      console.error('My teams fetch error:', err);
    }
  };
  useEffect(() => {
    if (sessionReady && activeTab === 'challenges') {
      loadScrims();
      loadMyTeams();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, scrimFilters, token, sessionReady]);
  const acceptScrimWithTeam = async (scrimId, teamId) => {
    setScrimError('');
    setAcceptFor(null);
    try {
      const res = await fetch(`${apiUrl}/scrim/${scrimId}/accept/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          team_id: teamId
        })
      });
      const data = await res.json();
      if (data.status === 'success' && data.data?.scrim) {
        setScrims(prev => prev.map(s => s.id === scrimId ? data.data.scrim : s));
      } else {
        setScrimError(apiMessage(tt, data, "api.couldNotAcceptThatScrim", "Could not accept that scrim."));
      }
    } catch (err) {
      console.error('Accept scrim error:', err);
      setScrimError(tt('msg.noReach', 'Could not reach the server.'));
    }
  };
  const handleAcceptScrim = scrim => {
    const eligible = myTeams.filter(t => (t.id || t.team_id) !== scrim.team_a?.id);
    if (eligible.length === 0) {
      setScrimError(myTeams.length === 0 ? 'You need a team before you can accept a scrim.' : `${scrim.team_a?.name} is your own team. Bring a different one to accept.`);
      return;
    }
    if (eligible.length === 1) {
      acceptScrimWithTeam(scrim.id, eligible[0].id || eligible[0].team_id);
      return;
    }
    setAcceptFor(acceptFor === scrim.id ? null : scrim.id);
  };
  const statusClassFor = status => {
    if (status === 'open') return styles.scrimStatusOpen;
    if (status === 'accepted' || status === 'in_progress') return styles.scrimStatusMatched;
    return styles.scrimStatusCompleted;
  };
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          <div className={styles.pageHeader}>
            <div>
              <h1 className={styles.pageTitle}>{tt("ui.community.bfd5", "Community")}</h1>
              <p className={styles.pageSubtitle}>
                {tt("ui.feed.forums.clubs.challenges.4d7a", "Feed, forums, clubs, DMs and challenges. The social layer of V-ENT.")}
              </p>
            </div>
          </div>

          {/* Tabs */}
          <div className={styles.tabs}>
            {TABS.map(t => <button key={t.id} className={`${styles.tabBtn} ${activeTab === t.id ? styles.tabActive : ''}`} onClick={() => handleTabChange(t.id)} aria-pressed={activeTab === t.id}>
                <span className={styles.tabIcon}>{t.icon}</span>
                {tx(t.label)}
              </button>)}
          </div>

          {/* ─── FEED ─── */}
          {activeTab === 'feed' && <div className={styles.feedLayout}>
              <div className={styles.feedSearchBar}>
                <FaSearch className={styles.feedSearchIcon} />
                <input className={styles.feedSearchInput} placeholder={tt("ui.search.posts.users.f1e6", "Search posts or users...")} value={feedQuery} onChange={e => setFeedQuery(e.target.value)} />
              </div>

              {!signedIn ? <SignInToEngage action={tt("community.toPost", "to post to the feed.")} /> : <div className={styles.composeBox}>
                <div className={styles.composeAvatar}>
                  <Avatar src={me.avatar} name={me.username} size={40} />
                </div>
                <div className={styles.composeBody}>
                  <textarea className={styles.composeTextarea} placeholder={tt('community.composePlaceholder', 'What is on your mind, {name}?').replace('{name}', me.full_name.split(' ')[0])} value={composeText} onChange={e => setComposeText(e.target.value)} maxLength={500} />
                  {composeImage && <div className={styles.composeImageWrap}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={composeImage} alt={tt("ui.attachment.preview.f608", "attachment preview")} className={styles.composeImagePreview} />
                      {/* Both, or Remove clears the preview and still uploads
                          the file it was previewing. */}
                      <button type="button" className={styles.composeImageRemove} onClick={() => { setComposeImage(''); setComposeFile(null); }}>
                        {tt("ui.remove.e963", "Remove")}
                      </button>
                    </div>}
                  <div className={styles.composeActions}>
                    <button type="button" className={styles.composeImageBtn} onClick={handleAttachImage}>
                      <FaImage /> {composeImage ? tx("Replace image") : tx("Attach image")}
                    </button>
                    <input ref={fileInputRef} type="file" accept="image/*" style={{
                  display: 'none'
                }} onChange={handleFileChange} />
                    <span className={styles.composeCounter}>{composeText.length}/500</span>
                    <button type="button" className={`${styles.composePostBtn} redBTN`} onClick={handleCreatePost} disabled={composing || !composeText.trim() && !composeFile}>
                      {composing ? tt("community.posting", "Posting...") : tt("ui.post.7858", "Post")}
                    </button>
                  </div>
                  {/* Said out loud. Posting used to fail in silence, so an
                      image with no caption looked like a dead button when it
                      was really a refusal nobody was shown. */}
                  {composeError && <p className={styles.composeError} role="alert">{composeError}</p>}
                </div>
              </div>}

              {feedLoading ? <p className={styles.stateText}>{tt("ui.loading.feed.5ee0", "Loading feed...")}</p> : loadError ? <ErrorState message={loadError} onRetry={() => loadPosts()} /> : filteredPosts.length === 0 ? <p className={styles.stateText}>
                  {feedQuery ? tx("No posts match your search.") : tx("No posts yet. Be the first.")}
                </p> : filteredPosts.map(post => <article key={post.id} className={styles.postCard}>
                    <div className={styles.postHeader}>
                      <Link href={`/u/${encodeURIComponent(post.author.username)}`} className={styles.postAvatarLink}>
                        <div className={styles.postAvatar}>
                          <Avatar src={post.author.avatar} name={post.author.username} size={40} />
                        </div>
                      </Link>
                      <div className={styles.postAuthorInfo}>
                        <span className={styles.postAuthorName}>
                          <UserChip user={post.author} size={0}
                                    nameClassName={styles.postAuthorNameText} />
                          {post.author.verified && <span className={styles.verifiedDot} title={tt("ui.verified.aed3", "Verified")} />}
                        </span>
                        <span className={styles.postAuthorHandle}>@{post.author.username}</span>
                      </div>
                      <span className={styles.postTime}>{relativeTime(post.created_at)}</span>
                    </div>

                    <Link href={`/community/post/${post.slug || post.id}`} className={styles.postBodyLink}>
                      <p className={styles.postBody}>{post.content}</p>
                    </Link>

                    {post.images && post.images.length > 0 && <Link href={`/community/post/${post.slug || post.id}`} className={styles.postBodyLink}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img onError={hideBroken} src={mediaUrl(post.images[0])} alt={tt("ui.post.attachment.e377", "post attachment")} className={styles.postImage} />
                      </Link>}

                    {post.poll && <div className={styles.poll}>
                        <p className={styles.pollQuestion}>
                          <FaPoll className={styles.pollIcon} /> {post.poll.question}
                        </p>
                        {post.poll.options.map(opt => {
                const pct = post.poll.total_votes > 0 ? Math.round(opt.votes / post.poll.total_votes * 100) : 0;
                return <div key={opt.id} className={styles.pollOption}>
                              <div className={styles.pollBar} style={{
                    width: `${pct}%`
                  }} />
                              <span className={styles.pollLabel}>{tx(opt.label)}</span>
                              <span className={styles.pollPct}>{pct}%</span>
                            </div>;
              })}
                        <p className={styles.pollFooter}>{post.poll.total_votes.toLocaleString()} {tt("ui.votes.f2ec", "votes")}</p>
                      </div>}

                    <div className={styles.postActions}>
                      {signedIn ? <button className={`${styles.reactBtn} ${post.liked_by_me ? styles.liked : ''}`} onClick={() => handleToggleLike(post.id)} aria-label={tt("ui.like.c4eb", "like")}>
                        {post.liked_by_me ? <FaHeart className={styles.reactIcon} /> : <FaRegHeart className={styles.reactIcon} />}
                        <span>{post.like_count ?? post.likes_count ?? 0}</span>
                      </button> : <span className={styles.reactBtn} aria-label={tt("community.likeCount", "likes")}>
                        <FaRegHeart className={styles.reactIcon} />
                        <span>{post.like_count ?? post.likes_count ?? 0}</span>
                      </span>}
                      <Link href={`/community/post/${post.slug || post.id}`} className={styles.reactBtn} aria-label={tt("ui.comment.118a", "comment")}>
                        <FaRegComment className={styles.reactIcon} />
                        <span>{post.comments_count}</span>
                      </Link>
                      {/* No count: the API does not report shares, and
                          `post.shares` rendered as an empty space beside the
                          icon, which reads as a broken button. */}
                      <button type="button" className={styles.reactBtn} aria-label={tt("ui.share.aab9", "share")} onClick={() => sharePost(post)}>
                        <FaShare className={styles.reactIcon} />
                      </button>
                      {/* The bookmark is GONE rather than fixed. It called no
                          API at all: it flipped an icon in local state and
                          forgot on reload, so it was a control that could not
                          work. Bringing it back means an endpoint and a place
                          to read saved posts, which is a feature rather than a
                          fix. */}
                    </div>
                  </article>)}
            </div>}

          {/* ─── FORUMS ─── */}
          {activeTab === 'forums' && <div className={styles.forumsLayout}>
              <div className={styles.categoryList} data-edge-fade="" suppressHydrationWarning role="group" aria-label={tt("ui.forum.categories.d09f", "Forum categories")}>
                {FORUM_CATEGORIES.map(cat => <button key={cat} className={`${styles.categoryBtn} ${forumCategory === cat ? styles.categoryActive : ''}`} onClick={() => setForumCategory(cat)} aria-pressed={forumCategory === cat}>
                    <span>{cat}</span>
                  </button>)}
                {signedIn && <button className={`${styles.newThreadCta} ${styles.quietBtn}`} onClick={() => setShowNewThread(s => !s)}>
                  <FaPlus /> {tt("ui.new.thread.0205", "New thread")}
                </button>}
              </div>

              <div className={styles.threadColumn}>
                {showNewThread && <div className={styles.newThreadBox}>
                    <h2 className={styles.newThreadTitle}>{tt("ui.start.new.thread.87d3", "Start a new thread")}</h2>
                    <input className={styles.newThreadInput} placeholder={tt("ui.thread.title.1cde", "Thread title")} value={newThreadTitle} onChange={e => setNewThreadTitle(e.target.value)} maxLength={120} />
                    <select className={styles.newThreadSelect} value={newThreadCategory} onChange={e => setNewThreadCategory(e.target.value)}>
                      {FORUM_CATEGORIES.filter(c => c !== 'All').map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <textarea className={styles.newThreadTextarea} placeholder={tt("ui.write.post.1519", "Write your post...")} value={newThreadBody} onChange={e => setNewThreadBody(e.target.value)} maxLength={2000} />
                    <div className={styles.newThreadActions}>
                      <button className={styles.newThreadCancel} onClick={() => setShowNewThread(false)}>
                        {tt("ui.cancel.77df", "Cancel")}
                      </button>
                      <button className={`${styles.newThreadSubmit} redBTN`} onClick={handleCreateThread} disabled={!newThreadTitle.trim() || !newThreadBody.trim()}>
                        {tt("ui.post.thread.d1cf", "Post thread")}
                      </button>
                    </div>
                  </div>}

                <div className={styles.threadList}>
                  {threadsLoading ? <p className={styles.stateText}>{tt("ui.loading.threads.4648", "Loading threads...")}</p> : loadError ? <ErrorState message={loadError} onRetry={loadThreads} /> : filteredThreads.length === 0 ? <p className={styles.stateText}>{tt("ui.no.threads.category.0175", "No threads in this category.")}</p> : filteredThreads.map(thread => <Link key={thread.id} href={`/community/thread/${thread.slug || thread.id}`} className={styles.threadRow}>
                        <div className={styles.threadAvatar}>
                          <Avatar src={thread.author.avatar} name={thread.author.username} size={36} />
                        </div>
                        <div className={styles.threadMain}>
                          <h2 className={styles.threadTitle}>
                            {thread.is_pinned && <FaThumbtack className={styles.threadPin} title={tt("ui.pinned.f931", "Pinned")} />}
                            {thread.is_locked && <FaLock className={styles.threadLock} title={tt("ui.locked.a798", "Locked")} />}
                            {tx(thread.title)}
                          </h2>
                          <div className={styles.threadMeta}>
                            <span className={styles.threadCategoryPill}>{thread.category}</span>
                            <span>by @{thread.author.username}</span>
                            <span>{tt("ui.updated.f2f8", "Updated")} {relativeTime(thread.last_activity)}</span>
                          </div>
                        </div>
                        <div className={styles.threadStats}>
                          <span className={styles.threadReplyCount}>{thread.reply_count}</span>
                          <span className={styles.threadReplyLabel}>{tt("ui.replies.6f56", "replies")}</span>
                        </div>
                      </Link>)}
                </div>
              </div>
            </div>}

          {/* ─── CLUBS ─── */}
          {activeTab === 'clubs' && <div className={styles.clubsSection}>
              <div className={styles.clubsBar}>
                <div className={styles.feedSearchBar}>
                  <FaSearch className={styles.feedSearchIcon} />
                  <input className={styles.feedSearchInput} placeholder={tt("ui.search.clubs.name.game.fd0d", "Search clubs by name or game...")} value={clubQuery} onChange={e => setClubQuery(e.target.value)} />
                </div>
                <NeedsAccount action={tt('community.createClubAction', 'create a club')}>
                  <button type="button" className={`${styles.clubCreateBtn} ${styles.quietBtn}`}
                          onClick={() => { setClubFormOpen(o => !o); setClubProblem(''); }}>
                    <FaPlus /> {tt('community.createClub', 'Create a club')}
                  </button>
                </NeedsAccount>
              </div>

              {signedIn && myClubCount > 0 && <div className={styles.clubScope}>
                <button type="button"
                        className={clubScope === 'all' ? styles.clubScopeOn : styles.clubScopeOff}
                        onClick={() => setClubScope('all')}>
                  {tt('community.clubsAll', 'All clubs')}
                </button>
                <button type="button"
                        className={clubScope === 'mine' ? styles.clubScopeOn : styles.clubScopeOff}
                        onClick={() => setClubScope('mine')}>
                  {tt('community.clubsMine', 'Mine')} ({myClubCount})
                </button>
              </div>}

              {clubFormOpen && signedIn && <form className={styles.clubForm} onSubmit={handleCreateClub}>
                <p className={styles.clubFormTitle}>{tt('community.newClub', 'A new club')}</p>
                <p className={styles.clubFormHint}>
                  {tt('community.newClubHint', 'A club is a group chat with topics. You run the one you make, and you can rename or delete it later.')}
                </p>
                <input className={styles.clubFormInput} value={clubDraft.name} maxLength={120}
                       placeholder={tt('community.clubNamePlaceholder', 'What is it called?')}
                       onChange={e => setClubDraft(d => ({ ...d, name: e.target.value }))} />
                <textarea className={styles.clubFormArea} value={clubDraft.description} rows={3}
                          placeholder={tt('community.clubDescPlaceholder', 'Who is it for, and what happens in it?')}
                          onChange={e => setClubDraft(d => ({ ...d, description: e.target.value }))} />
                <select className={styles.clubFormInput} value={clubDraft.game}
                        onChange={e => setClubDraft(d => ({ ...d, game: e.target.value }))}>
                  <option value="">{tt('community.clubNoGame', 'No particular game')}</option>
                  {gameTitles.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
                <label className={styles.clubFormCheck}>
                  <input type="checkbox" checked={clubDraft.is_private}
                         onChange={e => setClubDraft(d => ({ ...d, is_private: e.target.checked }))} />
                  <span>{tt('community.clubPrivate', 'Private: only members can read it')}</span>
                </label>
                {clubProblem && <p className={styles.clubFormProblem}>{clubProblem}</p>}
                <div className={styles.clubFormActions}>
                  <button type="submit" className={`${styles.clubCreateBtn} redBTN`} disabled={clubSaving}>
                    {clubSaving ? tt('community.creating', 'Creating...') : tt('community.createClub', 'Create a club')}
                  </button>
                  <button type="button" className={styles.clubFormCancel}
                          onClick={() => { setClubFormOpen(false); setClubProblem(''); }}>
                    {tt('ui.cancel', 'Cancel')}
                  </button>
                </div>
              </form>}

              <div className={styles.clubsGrid}>
                {clubsLoading ? <p className={styles.stateText}>{tt("ui.loading.clubs.0f67", "Loading clubs...")}</p> : loadError ? <ErrorState message={loadError} onRetry={loadClubs} /> : filteredClubs.length === 0 ? <p className={styles.stateText}>{clubQuery.trim()
                  ? tt("ui.no.clubs.match.search.31f3", "No clubs match your search.")
                  // Nothing was searched for. "No clubs match your search"
                  // told the first person to open this tab that they had
                  // mistyped something they never typed.
                  : tt('club.noneYet', 'No clubs yet. Make the first one.')}</p> : filteredClubs.map(club => <div key={club.id} className={styles.clubCard}>
                      <Link href={`/community/club/${club.slug || club.id}`} className={styles.clubLink}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {club.banner ? <img onError={hideBroken} src={mediaUrl(club.banner)} alt={`${club.name} banner`} className={styles.clubBanner} /> : <div className={styles.clubBannerFallback} />}
                        <div className={styles.clubBody}>
                          <div className={styles.clubLogoWrap}>
                            <Avatar src={club.logo} name={club.name} size={50} />
                          </div>
                          <h2 className={styles.clubName}>{club.name}</h2>
                          <p className={styles.clubMeta}>
                            {(club.member_count || 0).toLocaleString(appLocale())} {club.member_count === 1 ? tt('community.memberOne', 'member') : tt('community.memberMany', 'members')} · {club.game || tx("No game set")}
                          </p>
                          <p className={styles.clubDesc}>{tx(club.description)}</p>
                        </div>
                      </Link>
                      <div className={styles.clubFoot}>
                        {club.is_owner ? <button className={styles.clubJoinedBtn} disabled>
                            <FaCheck /> {tt("ui.owner.89ff", "Owner")}
                          </button> : club.is_joined ? <button className={styles.clubJoinedBtn} disabled>
                            <FaCheck /> {tt("ui.joined.43a1", "Joined")}
                          </button> : <button className={`${styles.clubJoinBtn} ${styles.quietBtn}`} onClick={() => handleJoinClub(club.id)} disabled={!signedIn} title={signedIn ? undefined : tt("community.signInToJoin", "Sign in to join this club")}>
                            {tt("ui.join.e0d7", "Join")}
                          </button>}
                      </div>
                    </div>)}
              </div>
            </div>}

          {/* ─── DMs ─── */}
          {activeTab === 'dms' && sessionReady && !signedIn && <p className={styles.stateText}>
              {tt('community.dmsSignIn', 'Your messages are private.')}{' '}
              <Link href="/login?next=/community/dm">{tt('community.dmsSignInLink', 'Sign in to read them')}</Link>
            </p>}
          {activeTab === 'dms' && signedIn && <div className={styles.dmLayout}>
              <div className={styles.dmConvoListWrap}>
                <div className={styles.dmContactSearch}>
                  <FaSearch className={styles.feedSearchIcon} />
                  <input className={styles.feedSearchInput} placeholder={tt("ui.search.contacts.6435", "Search contacts...")} value={dmContactQuery} onChange={e => setDmContactQuery(e.target.value)} />
                </div>

                <button className={`${styles.dmNewBtn} ${styles.quietBtn}`} onClick={() => setNewDmOpen(v => !v)}>
                  <FaPlus /> {tt("ui.new.message.1ed2", "New message")}
                </button>

                {newDmOpen && <div className={styles.dmNewForm}>
                    <UserPicker purpose="message" value={newDmUsername} onChange={setNewDmUsername} token={token} autoFocus />
                    <textarea className={styles.dmNewTextarea} placeholder={tt("ui.first.message.c090", "First message...")} value={newDmBody} onChange={e => setNewDmBody(e.target.value)} maxLength={1000} />
                    {newDmError && <p className={styles.dmError}>{newDmError}</p>}
                    <button className={`${styles.dmNewSendBtn} redBTN`} onClick={handleStartDm} disabled={!newDmUsername.trim() || !newDmBody.trim() || newDmSending}>
                      {newDmSending ? tx("Sending...") : 'Send'}
                    </button>
                  </div>}

                <div className={styles.dmConvoList}>
                  {dmsLoading ? <p className={styles.stateText}>{tt("ui.loading.conversations.05af", "Loading conversations...")}</p> : loadError ? <ErrorState message={loadError} onRetry={loadDms} /> : dmThreads.length === 0 ? <p className={styles.stateText}>{tt("ui.no.conversations.yet.start.8620", "No conversations yet. Start one above.")}</p> : filteredDmThreads.length === 0 ? <p className={styles.stateText}>{tt("ui.no.conversations.match.search.559a", "No conversations match that search.")}</p> : filteredDmThreads.map(convo => {
                const other = otherOf(convo);
                return <div key={convo.id} className={`${styles.dmConvoItem} ${activeDm?.id === convo.id ? styles.dmConvoActive : ''}`} onClick={() => openDm(convo)} role="button" tabIndex={0} onKeyDown={e => {
                  if (e.key === 'Enter') openDm(convo);
                }}>
                          <div className={styles.dmConvoAvatar}>
                            <Avatar src={other?.avatar} name={other?.full_name || other?.username || 'user'} size={38} />
                          </div>
                          <div className={styles.dmConvoMain}>
                            <div className={styles.dmConvoHeader}>
                              {/* Unlinked on purpose: the whole row already
                                  opens the conversation, and an anchor inside
                                  a button is invalid and stops working. The
                                  badge still belongs on the name. */}
                              <UserChip user={other} size={0} link={false}
                                        nameClassName={styles.dmConvoName} />
                              <span className={styles.dmConvoTime}>{relativeTime(convo.last_message_at)}</span>
                            </div>
                            <span className={styles.dmConvoPreview}>
                              {convo.last_message || tx("No messages yet")}
                            </span>
                          </div>
                          {convo.unread_count > 0 && <span className={styles.dmUnreadBadge}>{convo.unread_count}</span>}
                        </div>;
              })}
                </div>
              </div>

              <div className={styles.dmThreadPane}>
                {activeDm ? <>
                    <div className={styles.dmThreadHeader}>
                      <div className={styles.dmConvoAvatar}>
                        <Avatar src={otherOf(activeDm)?.avatar} name={otherOf(activeDm)?.full_name || otherOf(activeDm)?.username || 'user'} size={38} />
                      </div>
                      <div>
                        <p className={styles.dmThreadName}>
                          {otherOf(activeDm)?.full_name || otherOf(activeDm)?.username || 'Conversation'}
                        </p>
                        <span className={styles.dmThreadHandle}>@{otherOf(activeDm)?.username || ''}</span>
                      </div>
                      <Link href={`/community/dm/${activeDm.slug || activeDm.id}`} className={styles.dmFullScreenLink}>
                        {tt("ui.full.screen.d15f", "Full screen")}
                      </Link>
                    </div>
                    <div className={styles.dmThreadMessages}>
                      {(activeDm.messages || []).length === 0 ? <p className={styles.stateText}>{tt("ui.no.messages.yet.send.8d65", "No messages yet. Send the first one.")}</p> : activeDm.messages.map(msg => {
                  const isMine = Boolean(msg.mine);
                  return <div key={msg.id} className={`${styles.dmBubble} ${isMine ? styles.dmBubbleSent : styles.dmBubbleReceived}`}>
                              {msg.body}
                            </div>;
                })}
                    </div>
                    {dmError && <p className={styles.dmError}>{dmError}</p>}
                    <div className={styles.dmCompose}>
                      <input className={styles.dmComposeInput} placeholder={tt("ui.type.message.09bd", "Type a message...")} value={dmInput} onChange={e => {
                  setDmInput(e.target.value);
                  if (dmError) setDmError('');
                }} onKeyDown={e => {
                  if (e.key === 'Enter') handleSendDm();
                }} />
                      <button aria-label={tt('ui.send', 'Send')} className={`${styles.dmSendBtn} redBTN`} onClick={handleSendDm} disabled={!dmInput.trim() || dmSending}>
                        <FaPaperPlane />
                      </button>
                    </div>
                  </> : <div className={styles.dmEmpty}>
                    <FaEnvelope className={styles.dmEmptyIcon} />
                    <p>{tt("ui.pick.conversation.d940", "Pick a conversation")}</p>
                  </div>}
              </div>
            </div>}

          {/* ─── SCRIMS ─── */}
          {activeTab === 'challenges' && <div className={styles.scrimsSection}>
              <div className={styles.scrimsHeaderRow}>
                <div className={styles.scrimsFilters}>
                  <select className={styles.scrimSelect} value={scrimFilters.game} onChange={e => setScrimFilters(p => ({
                ...p,
                game: e.target.value
              }))}>
                    <option value="">{tt("ui.all.games.f0ae", "All games")}</option>
                    {gameTitles.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                  <select className={styles.scrimSelect} value={scrimFilters.country} onChange={e => setScrimFilters(p => ({
                ...p,
                country: e.target.value
              }))}>
                    <option value="">{tt("ui.all.countries.3fc0", "All countries")}</option>
                    {COUNTRIES.map(cn => <option key={cn} value={cn}>{cn}</option>)}
                  </select>
                  <select className={styles.scrimSelect} value={scrimFilters.status} onChange={e => setScrimFilters(p => ({
                ...p,
                status: e.target.value
              }))}>
                    <option value="">{tt("ui.all.statuses.6405", "All statuses")}</option>
                    <option value="open">{tt("ui.open.cf9b", "Open")}</option>
                    <option value="accepted">{tt("ui.matched.1bf3", "Matched")}</option>
                    <option value="in_progress">{tt("ui.progress.f61e", "In Progress")}</option>
                    <option value="past">{tt("ui.past.matches.5b17", "Past matches")}</option>
                    <option value="cancelled">{tt("ui.cancelled.2e77", "Called off")}</option>
                  </select>
                </div>
                {signedIn && <Link href="/community/scrim/create" className={`${styles.scrimChallengeCta} redBTN`}>
                  <FaPlus /> {tt("ui.challenge.bb9d", "Challenge")}
                </Link>}
              </div>

              {scrimError && <p className={styles.dmError}>{scrimError}</p>}

              <div className={styles.scrimTable}>
                <div className={styles.scrimTableHeader}>
                  <div>{tt("ui.challenger.4a71", "Challenger")}</div>
                  <div>{tt("ui.opponent.4548", "Opponent")}</div>
                  <div>{tt("ui.game.e3e8", "Game")}</div>
                  <div>{tt("ui.format.041a", "Format")}</div>
                  <div>{tt("ui.when.769b", "When")}</div>
                  <div>{tt("ui.status.bae7", "Status")}</div>
                  <div style={{
                textAlign: 'right'
              }}>{tt("ui.action.97c8", "Action")}</div>
                </div>

                {scrimsLoading ? <p className={styles.stateText}>{tt("ui.loading.challenges.5a29", "Loading challenges...")}</p> : loadError ? <ErrorState message={loadError} onRetry={loadScrims} /> : scrims.length === 0 ? <p className={styles.stateText}>{scrimFilters.status === 'past' ? tt("ui.no.past.matches.9c04", "No matches have been played and agreed yet.") : scrimFiltersSet ? tt("ui.no.challenges.match.filters.75cc", "No challenges match your filters.") : tt('community.noChallengesYet', 'No open challenges yet. Post one and a team can take it.')}</p> : scrims.map(scrim => {
              const oppBlock = scrim.opponent_open_or_team_b;
              const opponent = oppBlock?.opponent;
              const isOpen = oppBlock?.open || scrim.status === 'open';
              // Reported is not played. A score nobody has agreed to is still
              // one side's claim, and printing it as the result would make the
              // list say something the record does not.
              const played = scrim.result && scrim.result.status !== 'reported';
              return <div key={scrim.id} className={styles.scrimRow}>
                        {/* The name is the link rather than the whole row, so
                            the Accept button beside it stays separately
                            reachable by keyboard. */}
                        <div className={`${styles.scrimCol} ${styles.scrimTeam}`} data-label={tt("ui.challenger.4a71", "Challenger")}>
                          {scrim.team_a?.tag && <span className={styles.scrimTag}>[{scrim.team_a.tag}]</span>}{' '}
                          <Link href={`/community/challenge/${scrim.slug}`} className={styles.scrimRowLink}>
                            {scrim.team_a?.name || scrim.created_by?.username}
                          </Link>
                        </div>
                        <div className={styles.scrimCol} data-label={tt("ui.opponent.4548", "Opponent")}>
                          {opponent ? <>
                              {opponent.tag && <span className={styles.scrimTag}>[{opponent.tag}]</span>}{' '}
                              {opponent.name}
                            </> : <span className={styles.scrimOpenSlot}>{tt("ui.open.slot.2189", "Open slot")}</span>}
                        </div>
                        <div className={styles.scrimCol} data-label={tt("scrim.game", "Game")}>{scrim.game}</div>
                        <div className={styles.scrimCol} data-label={tt("scrim.format", "Format")}>
                          {scrim.format || tx("Not set")}
                          {/* Built here, not taken from the server: open_to_label
                              is a sentence assembled in Python and arrived in
                              English on a French page. */}
                          <span className={styles.scrimRegionMini}> · {scrim.open_to === 'anywhere' ? tt("scrim.anybody", "anybody, anywhere") : scrim.open_to === 'countries' ? (scrim.countries || []).join(', ') : scrim.country}</span>
                        </div>
                        <div className={styles.scrimCol} data-label={tt("scrim.when", "When")}>
                          {scrim.scheduled_at ? formatDateTime(scrim.scheduled_at) : tt("ui.flexible.7b02", "Flexible")}
                        </div>
                        <div className={styles.scrimCol} data-label={tt("ui.status.bae7", "Status")}>
                          {/* A past-matches list whose every row reads "played"
                              is a list of nothing. Show the score. */}
                          {played ? <span className={styles.scrimScore}>{scrim.result.score_a} - {scrim.result.score_b}</span> : <span className={`${styles.scrimStatus} ${statusClassFor(scrim.status)}`}>
                            {challengeStatusWord(tt, scrim.status)}
                          </span>}
                        </div>
                        <div className={styles.scrimCol} style={{
                  textAlign: 'right'
                }} data-label={tt("scrim.action", "Action")}>
                          {scrim.status !== 'open' || scrim.is_mine ? <Link href={`/community/challenge/${scrim.slug}`} className={styles.scrimOpenBtn}>
                              {scrim.is_mine && scrim.status === 'open' ? tt("ui.yours.7558", "Yours") : tt('community.openChallenge', 'Open challenge')}
                            </Link> : <button className={styles.scrimAcceptBtn} onClick={() => handleAcceptScrim(scrim)} disabled={!isOpen || !token}>
                              {tt("ui.accept.9a2f", "Accept")}
                            </button>}
                          {acceptFor === scrim.id && <div className={styles.scrimTeamPicker}>
                              {myTeams.filter(t => (t.id || t.team_id) !== scrim.team_a?.id).map(t => <button key={t.id || t.team_id} className={styles.scrimTeamPickBtn} onClick={() => acceptScrimWithTeam(scrim.id, t.id || t.team_id)}>
                                    {t.name || t.team_name}
                                  </button>)}
                            </div>}
                        </div>
                      </div>;
            })}
              </div>
            </div>}
        </div>
      </main>

      <BottomMenu />

      {shareNote && <div className={styles.shareNote} role="status">{shareNote}</div>}
    </div>;
};
const Community = () => <Suspense fallback={<div style={{
  minHeight: '100vh',
  background: '#131316'
}} />}>
    <CommunityInner />
  </Suspense>;
export default Community;
import { isHavenThreadKey, memberOfThread } from '../services/havenThread';
import { createChatMessage, isAutomaticMessage } from '../services/chatMessage';
import { messagesWithPerson } from '../services/conversations';
import { userFacingErrorMessage } from '../services/errorHandling';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Send, User as UserIcon, ArrowLeft, Loader2, Home, Calendar, Info } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiService } from '../services/api';
import { Message, Booking, User, Listing } from '../types';
import { motion } from 'motion/react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { toast } from 'sonner';

import ReactMarkdown from 'react-markdown';

export const ChatPage: React.FC = () => {
  const { bookingId } = useParams<{ bookingId: string }>();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [otherUser, setOtherUser] = useState<User | null>(null);
  const [listing, setListing] = useState<Listing | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const sendInProgress = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  // One conversation can span several stays with the same person: each stay is named where its messages begin.
  const [stayLabels, setStayLabels] = useState<Record<string, string>>({});
  const stayIds = [...new Set(messages.map(message => message.bookingId))].filter(id => !isHavenThreadKey(id));
  const stayKey = stayIds.join(',');
  useEffect(() => {
    if (stayIds.length < 2) return;
    let cancelled = false;
    const day = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    void Promise.all(stayIds.map(async id => {
      const stay = await apiService.bookings.getById(id).catch(() => null);
      return [id, stay ? `${stay.listingTitle || 'Séjour'}${stay.roomName ? ` · ${stay.roomName}` : ''} · ${day(stay.startDate)} → ${day(stay.endDate)}` : 'Séjour'] as const;
    })).then(entries => { if (!cancelled) setStayLabels(Object.fromEntries(entries)); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stayKey]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    if (!bookingId || !currentUser) return;

    let disposed = false;
    let unsubscribeMessages: (() => void) | undefined;
    setIsLoading(true);
    setMessages([]);
    setNewMessage('');
    setSendError('');
    const listen = (otherId?: string) => {
      // Real-time messages - fetch all conversations of this user and filter by bookingId locally
      // to minimize index requirements in dev environments
      const q = query(collection(db, 'messages'), where('participants', 'array-contains', currentUser.id));
      unsubscribeMessages = onSnapshot(q, (snapshot) => {
        const allMsgs = snapshot.docs.map(doc => doc.data() as Message);
        // One conversation per person: every booking with them is shown together (services/conversations.ts).
        const sortedMsgs = otherId ? messagesWithPerson(allMsgs, currentUser.id, otherId) : allMsgs.filter(m => m.bookingId === bookingId).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
        setMessages(sortedMsgs);
        setIsLoading(false);
        // Mark as read: each booking of the conversation that holds a message received and not yet read.
        const unreadBookings = new Set(sortedMsgs.filter(m => m.receiverId === currentUser.id && !m.isRead).map(m => m.bookingId));
        if (!otherId) unreadBookings.add(bookingId);
        for (const id of unreadBookings) void apiService.messages.markAsRead(id, currentUser.id).catch(error => console.error('Error marking chat as read:', error));
      }, (error) => {
        console.error('Error listening to messages:', error);
        setIsLoading(false);
        toast.error("Impossible de charger les messages en temps réel.");
      });
      if (disposed) unsubscribeMessages?.();
    };
    const fetchData = async () => {
      // The conversation with the Haven team: only its member may open it here.
      if (isHavenThreadKey(bookingId)) {
        if (memberOfThread(bookingId) !== currentUser.id) { navigate('/inbox'); return; }
        setOtherUser({ id: 'HAVEN', firstName: 'Équipe', lastName: 'Haven' } as User);
        listen();
        return;
      }
      try {
        const bookingData = await apiService.bookings.getById(bookingId);
        if (!bookingData) {
          navigate('/dashboard');
          return;
        }

        // Check if user is part of this booking
        const listingData = await apiService.listings.getById(bookingData.listingId);
        if (!listingData) return;

        const isTenant = bookingData.tenantId === currentUser.id;
        const isOwner = listingData.ownerId === currentUser.id;

        if (!isTenant && !isOwner) {
          navigate('/dashboard');
          return;
        }

        setBooking(bookingData);
        setListing(listingData);

        const otherUserId = isTenant ? listingData.ownerId : bookingData.tenantId;
        const otherUserData = await apiService.users.getById(otherUserId);
        if (disposed) return;
        if (otherUserData) setOtherUser(otherUserData);

        listen(otherUserId);
      } catch (error) {
        console.error('Error fetching chat data:', error);
        setIsLoading(false);
      }
    };

    void fetchData();
    return () => { disposed = true; unsubscribeMessages?.(); };
  }, [bookingId, currentUser, navigate]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const toHaven = Boolean(bookingId && isHavenThreadKey(bookingId));
    if (!newMessage.trim() || !currentUser || (!booking && !toHaven) || !otherUser || sendInProgress.current) return;

    sendInProgress.current = true;
    setIsSending(true);
    setSendError('');
    const submittedContent = newMessage;
    try {
      if (toHaven) await apiService.messages.sendToHaven(submittedContent);
      else await apiService.messages.create(createChatMessage(submittedContent, currentUser.id, otherUser.id, booking!.id));
      setNewMessage(current => current === submittedContent ? '' : current);
    } catch (error) {
      console.error('Error sending message:', error);
      setSendError(`Le message n’a pas été envoyé. ${userFacingErrorMessage(error)} Votre texte est conservé ; vous pouvez réessayer.`);
    } finally {
      sendInProgress.current = false;
      setIsSending(false);
    }
  };

  useEffect(() => {
    const viewport = window.visualViewport;
    const resize = () => document.documentElement.style.setProperty('--haven-viewport-height', `${viewport?.height || window.innerHeight}px`);
    resize(); viewport?.addEventListener('resize', resize);
    window.addEventListener('resize', resize);
    return () => { viewport?.removeEventListener('resize', resize); window.removeEventListener('resize', resize); document.documentElement.style.removeProperty('--haven-viewport-height'); };
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-haven-ink animate-spin" />
      </div>
    );
  }

  const havenThread = Boolean(bookingId && isHavenThreadKey(bookingId));
  if (!otherUser || (!havenThread && (!booking || !listing))) return null;

  return (
    <div className="haven-chat max-w-4xl mx-auto w-full min-w-0 px-3 py-3 sm:px-6 sm:py-6 md:h-[calc(100dvh-80px)] flex flex-col">
      {/* Header */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-4 mb-3 sm:mb-6 bg-white p-3 sm:p-4 rounded-3xl shadow-sm border border-haven-navy/5">
        <button 
          onClick={() => navigate(-1)}
          className="p-2 hover:bg-gray-100 rounded-full transition-colors"
        >
          <ArrowLeft className="w-6 h-6 text-haven-ink" />
        </button>
        
        <div className="w-11 h-11 shrink-0 rounded-full overflow-hidden bg-gray-100 border-2 border-haven-red/20">
          {havenThread ? <div className="flex h-full w-full items-center justify-center bg-haven-red text-sm font-bold text-white">H</div> : otherUser.avatarUrl ? (
            <img src={otherUser.avatarUrl} alt={otherUser.firstName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <UserIcon className="w-6 h-6 text-gray-400" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-grow">
          <h2 className="font-bold text-haven-ink">{otherUser.firstName} {otherUser.lastName}</h2>
          {havenThread || !listing || !booking ? <p className="text-xs text-gray-500">L’équipe Haven vous répond ici, en général dans la journée.</p> : <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <Home className="w-3 h-3" />
              {listing.title}
            </span>
            <span className="flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {new Date(booking.startDate).toLocaleDateString()} - {new Date(booking.endDate).toLocaleDateString()}
            </span>
          </div>}
        </div>
      </div>

      {/* Messages Area */}
      <div className="min-h-0 flex-grow overflow-y-auto overscroll-contain mb-3 space-y-4 pr-2 custom-scrollbar">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8">
            <div className="w-16 h-16 bg-haven-cream rounded-full flex items-center justify-center mb-4">
              <MessageSquare className="w-8 h-8 text-haven-ink/30" />
            </div>
            <p className="text-gray-500">Aucun message pour le moment.<br />Commencez la conversation !</p>
          </div>
        ) : (
          messages.map((msg, index) => {
            const isMe = msg.senderId === currentUser?.id;
            const newStay = stayIds.length > 1 && (index === 0 || messages[index - 1].bookingId !== msg.bookingId);
            return (
              <React.Fragment key={msg.id}>
              {newStay && <div className="flex items-center gap-3 py-1" role="separator" aria-label={stayLabels[msg.bookingId] || 'Séjour'}>
                <span className="h-px flex-1 bg-gray-200" />
                <span className="inline-flex max-w-[80%] items-center gap-1.5 truncate rounded-full bg-haven-sand px-3 py-1 text-[11px] font-semibold text-gray-600"><Home size={12} className="shrink-0 text-haven-red" aria-hidden="true" />{stayLabels[msg.bookingId] || 'Séjour'}</span>
                <span className="h-px flex-1 bg-gray-200" />
              </div>}
              {isAutomaticMessage(msg) ? <div className="flex justify-center px-2">
                <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-haven-sand px-4 py-3 text-center">
                  <p className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-gray-500"><Info size={12} className="text-haven-red" aria-hidden="true" />Message automatique · Haven</p>
                  <p className="text-sm leading-relaxed text-gray-700">{msg.content}</p>
                  <p className="mt-1 text-[11px] text-gray-400">{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div> : <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`min-w-0 max-w-[88%] sm:max-w-[70%] break-words p-3 sm:p-4 rounded-2xl shadow-sm ${
                  isMe 
                    ? 'bg-haven-navy text-white rounded-tr-none' 
                    : 'bg-white text-haven-ink border border-haven-navy/5 rounded-tl-none'
                }`}>
                  {msg.senderId === 'HAVEN' && <p className="mb-1 text-[11px] font-semibold text-haven-red">{(msg as typeof msg & { authorName?: string }).authorName || 'Haven'} · Équipe Haven</p>}
                  {/* Booking made for someone else: the occupant writes from their stay space, in this conversation. */}
                  {(msg as typeof msg & { sentByOccupant?: boolean; occupantName?: string }).sentByOccupant && <p className={`mb-1 text-[11px] font-semibold ${isMe ? 'text-white/70' : 'text-haven-stone'}`}>Message de l’occupant · {(msg as typeof msg & { occupantName?: string }).occupantName}</p>}
                  <div className={`text-sm leading-relaxed prose prose-sm ${isMe ? 'prose-invert' : ''} max-w-none`}>
                    <ReactMarkdown>{msg.content.replace(/\n/g, '  \n')}</ReactMarkdown>
                  </div>
                  <p className={`text-[11px] mt-1 ${isMe ? 'text-white/60' : 'text-gray-400'}`}>
                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </motion.div>}
              </React.Fragment>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      {sendError && <p role="alert" className="mb-3 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{sendError}</p>}
      <form aria-busy={isSending} onSubmit={handleSendMessage} className="haven-bottom-actions bg-white p-2 sm:p-4 rounded-3xl shadow-lg border border-haven-navy/5 flex shrink-0 gap-2 sm:gap-3">
        <input 
          type="text"
          aria-label="Votre message"
          maxLength={4999}
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Votre message..."
          className="min-w-0 w-full flex-1 px-3 sm:px-6 py-3 bg-gray-50 border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-haven-red/20 focus:border-haven-red transition-all"
        />
        <button 
          type="submit"
          aria-label={isSending ? 'Envoi en cours' : 'Envoyer le message'}
          disabled={!newMessage.trim() || isSending}
          className="shrink-0 w-12 h-12 bg-haven-red text-white rounded-2xl flex items-center justify-center hover:bg-haven-red/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
        >
          {isSending ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Send className="w-5 h-5" />
          )}
        </button>
      </form>
    </div>
  );
};

const MessageSquare = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
  </svg>
);

/**
 * @file ChatPage.jsx
 * @description Internal Chat (M24) workspace: conversations rail, message stream and a sliding
 * details / profile / search panel. The open conversation lives in the URL (`/chat?c=<id>`), so
 * deep links work and the address follows the selection.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import { MessageSquare, MessageSquarePlus } from 'lucide-react';
import { useGetConversationsQuery } from '../chatApi.js';
import { seedPresence, useChatRealtime } from '../hooks/useChatRealtime.js';
import { springs } from '../components/chatParts.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { ConversationList } from '../components/ConversationList.jsx';
import { ChatArea } from '../components/ChatArea.jsx';
import { NewChatModal } from '../components/NewChatModal.jsx';
import { NewGroupModal } from '../components/NewGroupModal.jsx';
import { DetailsPanel } from '../components/DetailsPanel.jsx';
import { SearchPanel } from '../components/SearchPanel.jsx';

const EMPTY = [];
const isDesktop = () => window.matchMedia('(min-width: 768px)').matches;
const isWide = () => window.matchMedia('(min-width: 1024px)').matches;

export const ChatPage = () => {
  const user = useSelector((s) => s.auth?.user);
  const me = useMemo(
    () => ({ id: String(user?._id || user?.id || ''), name: user?.name || user?.email || 'You', avatar: user?.avatar || '' }),
    [user?._id, user?.id, user?.name, user?.email, user?.avatar]
  );
  const { can } = usePermission();
  const canCreateGroup = can('chat.create_group');
  const canModerate = can('chat.archive');
  const reduce = useReducedMotion();

  const [params, setParams] = useSearchParams();
  const activeId = params.get('c');
  const select = useCallback(
    (id) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) next.set('c', id);
          else next.delete('c');
          return next;
        },
        { replace: true }
      ),
    [setParams]
  );

  const [panel, setPanel] = useState(null); // null | 'details' | 'search' | { profileUserId }
  const [modal, setModal] = useState(null); // null | 'chat' | 'group'
  const [jump, setJump] = useState(null); // { conversationId, messageId }

  const { data, isLoading } = useGetConversationsQuery();
  const conversations = data?.data || EMPTY;
  const activeConversation = conversations.find((c) => c._id === activeId) || null;

  useChatRealtime(activeId, {
    onRemoved: () => {
      toast.message("You're no longer in that conversation");
      setPanel(null);
      select(null);
    }
  });

  useEffect(() => {
    if (conversations.length) seedPresence(conversations.flatMap((c) => c.participants || []));
  }, [conversations]);

  // Desktop opens the most recent conversation; mobile starts on the list
  useEffect(() => {
    if (!activeId && conversations.length && isDesktop()) select(conversations[0]._id);
  }, [activeId, conversations, select]);

  const togglePanel = useCallback(
    (kind) => setPanel((p) => (p === kind || (kind === 'details' && p && typeof p === 'object') ? null : kind)),
    []
  );
  const openProfile = useCallback((userId) => setPanel({ profileUserId: userId }), []);
  const closePanel = useCallback(() => setPanel(null), []);
  const back = useCallback(() => {
    setPanel(null);
    select(null);
  }, [select]);

  const openConversation = (id) => {
    select(id);
    setModal(null);
    if (!isWide()) setPanel(null);
  };
  const onJump = (conversationId, messageId) => {
    select(conversationId);
    setJump({ conversationId, messageId });
    if (!isWide()) setPanel(null);
  };

  const showPanel = panel === 'search' || (panel && activeConversation);
  const profileUserId = panel && typeof panel === 'object' ? panel.profileUserId : null;

  return (
    <div className="relative flex h-[calc(100vh-4rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-[#1A3125] dark:bg-[#0A110D]">
      <aside className={`h-full w-full shrink-0 border-r border-slate-200 md:w-[320px] dark:border-[#1A3125] ${activeId ? 'hidden md:flex' : 'flex'}`}>
        <ConversationList
          conversations={conversations}
          isLoading={isLoading}
          activeId={activeId}
          me={me.id}
          canCreateGroup={canCreateGroup}
          onSelect={select}
          onNewChat={() => setModal('chat')}
          onNewGroup={() => setModal('group')}
        />
      </aside>

      <main className={`h-full min-w-0 flex-1 ${activeId ? 'flex' : 'hidden md:flex'}`}>
        {activeConversation ? (
          <ChatArea
            key={activeConversation._id}
            conversation={activeConversation}
            me={me}
            canModerate={canModerate}
            panel={panel}
            onBack={back}
            onTogglePanel={togglePanel}
            onOpenProfile={openProfile}
            jumpTo={jump?.conversationId === activeConversation._id ? jump : null}
          />
        ) : (
          <div className="m-auto flex max-w-xs flex-col items-center gap-3 p-8 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#00C471]/10 text-[#049856] dark:text-[#3DDC97]">
              <MessageSquare className="h-7 w-7" />
            </span>
            <p className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {activeId && !isLoading ? 'Conversation not found' : 'Your messages'}
            </p>
            <p className="text-sm text-slate-500 dark:text-[#7E9E8F]">
              {activeId && !isLoading
                ? "It may have been removed, or you're no longer a member."
                : 'Pick a conversation on the left, or start a new one.'}
            </p>
            <button
              type="button"
              onClick={() => setModal('chat')}
              className="mt-1 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#00C471] px-4 text-xs font-semibold text-white hover:bg-[#049856] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50"
            >
              <MessageSquarePlus className="h-4 w-4" /> New chat
            </button>
          </div>
        )}
      </main>

      <AnimatePresence initial={false}>
        {showPanel && (
          <motion.div
            key="scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={closePanel}
            className="absolute inset-0 z-30 bg-slate-950/30 lg:hidden"
            aria-hidden="true"
          />
        )}
        {showPanel && (
          <motion.aside
            key="panel"
            initial={reduce ? { opacity: 0 } : { x: '100%' }}
            animate={reduce ? { opacity: 1 } : { x: 0 }}
            exit={reduce ? { opacity: 0 } : { x: '100%' }}
            transition={reduce ? { duration: 0.15 } : springs.panel}
            aria-label={panel === 'search' ? 'Search messages' : 'Details'}
            className="absolute inset-y-0 right-0 z-40 flex h-full w-full max-w-[340px] flex-col border-l border-slate-200 bg-white lg:static lg:z-auto lg:w-[340px] lg:shrink-0 dark:border-[#1A3125] dark:bg-[#111D17]"
          >
            {panel === 'search' ? (
              <SearchPanel conversationId={activeId || undefined} onClose={closePanel} onJump={onJump} />
            ) : (
              <DetailsPanel
                conversation={activeConversation}
                profileUserId={profileUserId}
                onClose={closePanel}
                onOpenProfile={openProfile}
                onOpenConversation={openConversation}
                onLeft={back}
              />
            )}
          </motion.aside>
        )}
      </AnimatePresence>

      <NewChatModal isOpen={modal === 'chat'} onClose={() => setModal(null)} onSelect={openConversation} />
      <NewGroupModal isOpen={modal === 'group'} onClose={() => setModal(null)} onSelect={openConversation} />
    </div>
  );
};

export default ChatPage;

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function Messages() {
    const navigate = useNavigate()

    const [user, setUser] = useState(null)
    const [matches, setMatches] = useState([])
    const [latestMessages, setLatestMessages] = useState({})
    const [unreadCounts, setUnreadCounts] = useState({})
    const [markedUnread, setMarkedUnread] = useState({})
    const [photoUrls, setPhotoUrls] = useState({})
    const [openMenu, setOpenMenu] = useState(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [messageSearchResults, setMessageSearchResults] = useState({})
    const [searchingMessages, setSearchingMessages] = useState(false)
    const [messageSearchError, setMessageSearchError] = useState('')

    useEffect(() => {
        let active = true
        let channel = null

        async function loadLatestMessages(matchIds) {
            if (!matchIds.length) {
                if (active) setLatestMessages({})
                return
            }

            try {
                // Fetch the newest message separately for each conversation.
                // This avoids the API's overall row limit hiding the latest
                // message in quieter conversations when another chat is busy.
                const entries = await Promise.all(
                    matchIds.map(async matchId => {
                        const { data, error: messagesError } = await supabase
                            .from('messages')
                            .select(`
                                id, match_id, sender_id, body, created_at,
                                message_kind, media_type, media_name, deleted_at
                            `)
                            .eq('match_id', matchId)
                            .order('created_at', { ascending: false })
                            .limit(1)

                        if (messagesError) throw messagesError
                        const latestMessage = data?.[0] || null
                        return latestMessage ? [matchId, latestMessage] : null
                    })
                )

                if (!active) return

                setLatestMessages(
                    Object.fromEntries(entries.filter(Boolean))
                )
                setError('')
            } catch (err) {
                console.error('Latest messages error:', err)

                if (active) {
                    setError(
                        err.message ||
                        'We could not refresh your conversations.'
                    )
                }
            }
        }

        async function loadUnreadCounts() {
            try {
                const { data, error: unreadError } = await supabase.rpc(
                    'get_my_unread_message_counts'
                )

                if (unreadError) throw unreadError
                if (!active) return

                const counts = {}

                for (const item of data || []) {
                    const count = Number(item.unread_count || 0)

                    if (count > 0) {
                        counts[item.match_id] = count
                    }
                }

                setUnreadCounts(counts)
            } catch (err) {
                console.error('Unread message loading error:', err)
            }
        }

        async function loadMarkedUnread() {
            try {
                const { data, error: markedError } = await supabase.rpc(
                    'get_my_unread_conversations'
                )

                if (markedError) throw markedError
                if (!active) return

                const flags = {}

                for (const item of data || []) {
                    flags[item.match_id] = true
                }

                setMarkedUnread(flags)
            } catch (err) {
                console.error('Marked unread loading error:', err)
            }
        }

        async function loadProfilePhotos(matchList) {
            if (!matchList.length) {
                if (active) setPhotoUrls({})
                return
            }

            try {
                const profileIds = matchList
                    .map(match => match.profile_id)
                    .filter(Boolean)

                const primaryPaths = {}

                if (profileIds.length) {
                    const { data, error: photoError } = await supabase
                        .from('profile_photos')
                        .select('profile_id, storage_path, display_order')
                        .in('profile_id', profileIds)
                        .order('display_order', { ascending: true })

                    if (photoError) throw photoError

                    for (const photo of data || []) {
                        if (
                            !primaryPaths[photo.profile_id] &&
                            photo.storage_path
                        ) {
                            primaryPaths[photo.profile_id] =
                                photo.storage_path
                        }
                    }
                }

                const signedPhotos = await Promise.all(
                    matchList.map(async match => {
                        const primaryPath =
                            primaryPaths[match.profile_id]

                        const paths = [
                            primaryPath,
                            match.profile_photo_path
                        ].filter(Boolean)

                        for (const path of [...new Set(paths)]) {
                            const { data, error: signedError } =
                                await supabase.storage
                                    .from('profile-photos')
                                    .createSignedUrl(path, 3600)

                            if (!signedError && data?.signedUrl) {
                                return [
                                    match.profile_id,
                                    data.signedUrl
                                ]
                            }
                        }

                        return [match.profile_id, '']
                    })
                )

                if (!active) return

                setPhotoUrls(Object.fromEntries(signedPhotos))
            } catch (err) {
                console.error('Profile photo loading error:', err)

                if (active) setPhotoUrls({})
            }
        }

        async function loadInbox() {
            try {
                const {
                    data: { user: currentUser },
                    error: authError
                } = await supabase.auth.getUser()

                if (authError || !currentUser) {
                    navigate('/login', { replace: true })
                    return
                }

                if (!active) return

                setUser(currentUser)

                const { data: myMatches, error: matchError } =
                    await supabase.rpc('get_my_matches')

                if (matchError) throw matchError

                const matchList = myMatches || []

                if (!active) return

                setMatches(matchList)

                if (matchList.length === 0) {
                    setLatestMessages({})
                    setUnreadCounts({})
                    setMarkedUnread({})
                    setPhotoUrls({})
                    return
                }

                const matchIds = matchList.map(
                    match => match.match_id
                )

                await Promise.all([
                    loadLatestMessages(matchIds),
                    loadUnreadCounts(),
                    loadMarkedUnread(),
                    loadProfilePhotos(matchList)
                ])

                if (!active) return

                channel = supabase
                    .channel(`inbox-messages-${currentUser.id}`)
                    .on(
                        'postgres_changes',
                        {
                            event: 'INSERT',
                            schema: 'public',
                            table: 'messages'
                        },
                        payload => {
                            if (!active) return

                            const newMessage = payload.new

                            if (
                                !newMessage?.match_id ||
                                !matchIds.includes(newMessage.match_id)
                            ) {
                                return
                            }

                            setLatestMessages(previous => ({
                                ...previous,
                                [newMessage.match_id]: newMessage
                            }))

                            loadUnreadCounts()
                        }
                    )
                    .subscribe()
            } catch (err) {
                console.error('Inbox loading error:', err)

                if (active) {
                    setError(
                        err.message ||
                        'We could not load your messages.'
                    )
                }
            } finally {
                if (active) setLoading(false)
            }
        }

        loadInbox()

        return () => {
            active = false

            if (channel) {
                supabase.removeChannel(channel)
            }
        }
    }, [navigate])

    useEffect(() => {
        function closeMenu(event) {
            if (!event.target.closest('.inbox-menu-container')) {
                setOpenMenu(null)
            }
        }

        document.addEventListener('click', closeMenu)

        return () => {
            document.removeEventListener('click', closeMenu)
        }
    }, [])

    // Search the full message history for every conversation the user can access.
    // Results are paginated so older messages are not limited to the first page.
    useEffect(() => {
        const query = searchQuery.trim()
        const matchIds = matches
            .map(match => match.match_id)
            .filter(Boolean)

        if (!query || matchIds.length === 0) {
            setMessageSearchResults({})
            setSearchingMessages(false)
            setMessageSearchError('')
            return
        }

        let cancelled = false

        const timeoutId = setTimeout(async () => {
            setSearchingMessages(true)
            setMessageSearchError('')

            try {
                const escapedQuery = query.replace(/[\\%_]/g, '\\$&')
                const results = {}
                const pageSize = 500
                let from = 0

                while (!cancelled) {
                    const { data, error: searchError } = await supabase
                        .from('messages')
                        .select('id, match_id, sender_id, body, created_at')
                        .in('match_id', matchIds)
                        .ilike('body', `%${escapedQuery}%`)
                        .order('created_at', { ascending: false })
                        .range(from, from + pageSize - 1)

                    if (searchError) throw searchError
                    if (cancelled) return

                    for (const message of data || []) {
                        // The query is newest-first, so keep the newest hit per chat.
                        if (!results[message.match_id]) {
                            results[message.match_id] = message
                        }
                    }

                    if (!data || data.length < pageSize) break
                    from += pageSize
                }

                if (!cancelled) {
                    setMessageSearchResults(results)
                }
            } catch (err) {
                console.error('Message history search error:', err)

                if (!cancelled) {
                    setMessageSearchResults({})
                    setMessageSearchError(
                        'We could not search your message history. Please try again.'
                    )
                }
            } finally {
                if (!cancelled) setSearchingMessages(false)
            }
        }, 350)

        return () => {
            cancelled = true
            clearTimeout(timeoutId)
        }
    }, [searchQuery, matches])

    const conversations = [...matches].sort((a, b) => {
        const messageA = latestMessages[a.match_id]
        const messageB = latestMessages[b.match_id]

        const timeA = messageA
            ? new Date(messageA.created_at).getTime()
            : new Date(a.matched_at).getTime()

        const timeB = messageB
            ? new Date(messageB.created_at).getTime()
            : new Date(b.matched_at).getTime()

        return timeB - timeA
    })

    const normalizedSearchQuery = searchQuery.trim().toLowerCase()

    const filteredConversations = conversations.filter(match => {
        if (!normalizedSearchQuery) return true

        const nameMatches = (match.display_name || '')
            .toLowerCase()
            .includes(normalizedSearchQuery)

        return nameMatches || Boolean(messageSearchResults[match.match_id])
    })

    const totalUnread = Object.values(unreadCounts).reduce(
        (total, count) => total + count,
        0
    )

    function formatTime(date) {
        if (!date) return ''

        const messageDate = new Date(date)
        const now = new Date()

        const sameDay =
            messageDate.toDateString() === now.toDateString()

        if (sameDay) {
            return messageDate.toLocaleTimeString(undefined, {
                hour: 'numeric',
                minute: '2-digit'
            })
        }

        const yesterday = new Date()
        yesterday.setDate(yesterday.getDate() - 1)

        if (messageDate.toDateString() === yesterday.toDateString()) {
            return 'Yesterday'
        }

        return messageDate.toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'short'
        })
    }

    function openChat(matchId) {
        navigate(`/chat/${matchId}`)
    }

    function handleRowKeyDown(event, matchId) {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openChat(matchId)
        }
    }

    async function markAsUnread(matchId) {
        setOpenMenu(null)

        const { error: markError } = await supabase.rpc(
            'mark_conversation_unread',
            {
                p_match_id: matchId
            }
        )

        if (markError) {
            console.error('Mark as unread error:', markError)
            setError('We could not mark this conversation as unread.')
            return
        }

        setMarkedUnread(previous => ({
            ...previous,
            [matchId]: true
        }))
    }

    async function markAsRead(matchId) {
        setOpenMenu(null)

        const { error: clearError } = await supabase.rpc(
            'clear_conversation_unread',
            {
                p_match_id: matchId
            }
        )

        if (clearError) {
            console.error('Mark as read error:', clearError)
            setError('We could not clear the unread marker.')
            return
        }

        setMarkedUnread(previous => {
            const updated = { ...previous }
            delete updated[matchId]
            return updated
        })
    }

    return (
        <>
            <style>{`
                .velora-messages {
                    --inbox-bg: #F5F0E8;
                    --inbox-card: #fffdf9;
                    --inbox-text: #252323;
                    --inbox-muted: #756d65;
                    --inbox-border: #e8dfd3;
                    --inbox-accent: #793D4D;
                    --inbox-unread: rgba(198, 107, 133, 0.10);

                    min-height: 100vh;
                    padding: 55px 20px 80px;
                    background: var(--inbox-bg);
                    color: var(--inbox-text);
                    font-family: Arial, sans-serif;
                }

                html[data-theme="dark"] .velora-messages {
                    --inbox-bg: #181617;
                    --inbox-card: #292326;
                    --inbox-text: #F3ECE8;
                    --inbox-muted: #BDB2B0;
                    --inbox-border: #403538;
                    --inbox-accent: #D49AA8;
                    --inbox-unread: #382a31;
                }

                .velora-messages * {
                    box-sizing: border-box;
                }

                .inbox-container {
                    max-width: 760px;
                    margin: 0 auto;
                }

                .inbox-heading {
                    margin-bottom: 28px;
                }

                .inbox-label {
                    color: var(--inbox-accent);
                    font-size: 11px;
                    font-weight: bold;
                    letter-spacing: 2px;
                    margin-bottom: 12px;
                }

                .inbox-heading h1 {
                    font-family: Georgia, serif;
                    font-weight: normal;
                    font-size: 36px;
                    margin: 0 0 10px;
                }

                .inbox-heading p {
                    color: var(--inbox-muted);
                    font-size: 14px;
                    line-height: 1.6;
                    margin: 0;
                }

                .inbox-search {
                    width: 100%;
                    margin: 22px 0 16px;
                }

                .inbox-search input {
                    width: 100%;
                    padding: 14px 16px;
                    border: 1px solid var(--inbox-border);
                    border-radius: 8px;
                    outline: none;
                    background: var(--inbox-card);
                    color: var(--inbox-text);
                    font-size: 14px;
                    font-family: Arial, sans-serif;
                    transition: border-color .2s, box-shadow .2s;
                }

                .inbox-search input::placeholder {
                    color: var(--inbox-muted);
                    opacity: .85;
                }

                .inbox-search input:focus {
                    border-color: var(--inbox-accent);
                    box-shadow: 0 0 0 3px rgba(121, 61, 77, .10);
                }

                html[data-theme="dark"] .inbox-search input:focus {
                    box-shadow: 0 0 0 3px rgba(212, 154, 168, .12);
                }

                .inbox-search-count {
                    color: var(--inbox-muted);
                    font-size: 11px;
                    margin: 0 2px 12px;
                }

                .inbox-no-results {
                    background: var(--inbox-card);
                    border: 1px solid var(--inbox-border);
                    border-radius: 8px;
                    padding: 35px 22px;
                    text-align: center;
                    color: var(--inbox-muted);
                    line-height: 1.7;
                }

                .inbox-unread-summary {
                    display: inline-flex;
                    align-items: center;
                    gap: 7px;
                    margin-top: 13px;
                    color: var(--inbox-accent);
                    font-size: 12px;
                    font-weight: 600;
                }

                .inbox-unread-summary-dot {
                    width: 7px;
                    height: 7px;
                    border-radius: 50%;
                    background: #e34b70;
                }

                .inbox-list {
                    background: var(--inbox-card);
                    border: 1px solid var(--inbox-border);
                    border-radius: 8px;
                    overflow: visible;
                }

                .inbox-item {
                    display: flex;
                    align-items: center;
                    gap: 13px;
                    padding: 14px 18px;
                    color: var(--inbox-text);
                    border-bottom: 1px solid var(--inbox-border);
                    transition: background .2s;
                    cursor: pointer;
                    outline-offset: -3px;
                    position: relative;
                }

                .inbox-item:first-child {
                    border-radius: 8px 8px 0 0;
                }

                .inbox-item:last-child {
                    border-bottom: none;
                    border-radius: 0 0 8px 8px;
                }

                .inbox-item:hover {
                    background: var(--inbox-bg);
                }

                .inbox-item.unread {
                    background: var(--inbox-unread);
                }

                .inbox-item.unread:hover {
                    background: var(--inbox-bg);
                }

                .inbox-avatar {
                    width: 42px;
                    height: 42px;
                    flex-shrink: 0;
                    border-radius: 50%;
                    background: var(--inbox-bg);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    overflow: hidden;
                    color: var(--inbox-accent);
                    font-family: Georgia, serif;
                    font-size: 22px;
                    text-decoration: none;
                }

                .inbox-avatar img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }

                .inbox-avatar-link {
                    display: block;
                    width: 42px;
                    height: 42px;
                    flex-shrink: 0;
                    border-radius: 50%;
                    overflow: hidden;
                }

                .inbox-avatar-link:hover {
                    outline: 2px solid var(--inbox-accent);
                    outline-offset: 3px;
                }

                .inbox-avatar-link img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }

                .inbox-avatar-link .inbox-avatar {
                    width: 100%;
                    height: 100%;
                }

                .inbox-details {
                    flex: 1;
                    min-width: 0;
                }

                .inbox-name-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 12px;
                    margin-bottom: 7px;
                }

                .inbox-name {
                    font-size: 15px;
                    font-weight: bold;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                    color: var(--inbox-text);
                    text-decoration: none;
                }

                .inbox-item.unread .inbox-name,
                .inbox-item.unread .inbox-preview {
                    font-weight: bold;
                }

                .inbox-time {
                    color: var(--inbox-muted);
                    font-size: 11px;
                    flex-shrink: 0;
                }

                .inbox-preview-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                }

                .inbox-preview {
                    color: var(--inbox-muted);
                    font-size: 13px;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }

                .inbox-unread-badge {
                    min-width: 20px;
                    height: 20px;
                    padding: 0 6px;
                    border-radius: 20px;
                    background: #e34b70;
                    color: #ffffff;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 10px;
                    font-weight: bold;
                    flex-shrink: 0;
                }

                .inbox-manual-unread {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    color: var(--inbox-accent);
                    font-size: 10px;
                    font-weight: bold;
                    margin-top: 5px;
                }

                .inbox-manual-unread-dot {
                    width: 6px;
                    height: 6px;
                    background: #e34b70;
                    border-radius: 50%;
                }

                .inbox-menu-container {
                    position: relative;
                    flex-shrink: 0;
                }

                .inbox-menu-trigger {
                    width: 34px;
                    height: 34px;
                    border: none;
                    border-radius: 50%;
                    background: transparent;
                    color: var(--inbox-muted);
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 22px;
                    letter-spacing: 1px;
                }

                .inbox-menu-trigger:hover {
                    background: var(--inbox-bg);
                    color: var(--inbox-text);
                }

                .inbox-menu {
                    position: absolute;
                    right: 0;
                    top: 38px;
                    width: 185px;
                    padding: 6px;
                    background: var(--inbox-card);
                    border: 1px solid var(--inbox-border);
                    border-radius: 9px;
                    box-shadow: 0 8px 25px rgba(0,0,0,0.15);
                    z-index: 20;
                }

                .inbox-menu button {
                    display: block;
                    width: 100%;
                    padding: 11px 10px;
                    border: none;
                    border-radius: 6px;
                    background: transparent;
                    color: var(--inbox-text);
                    text-align: left;
                    font-size: 12px;
                    cursor: pointer;
                }

                .inbox-menu button:hover {
                    background: var(--inbox-bg);
                }

                .inbox-empty,
                .inbox-loading,
                .inbox-error {
                    background: var(--inbox-card);
                    border: 1px solid var(--inbox-border);
                    border-radius: 8px;
                    padding: 55px 25px;
                    text-align: center;
                    color: var(--inbox-muted);
                    line-height: 1.8;
                }

                .inbox-empty-icon {
                    color: var(--inbox-accent);
                    font-size: 35px;
                    margin-bottom: 15px;
                }

                .inbox-empty h2 {
                    color: var(--inbox-text);
                    font-family: Georgia, serif;
                    font-weight: normal;
                    font-size: 23px;
                    margin-bottom: 10px;
                }

                .inbox-empty a {
                    display: inline-block;
                    margin-top: 15px;
                    color: var(--inbox-accent);
                    text-decoration: none;
                    font-size: 13px;
                }

                .inbox-error {
                    color: #c44b4b;
                }

                @media (max-width: 500px) {
                    .velora-messages {
                        padding: 40px 14px 60px;
                    }

                    .inbox-heading h1 {
                        font-size: 30px;
                    }

                    .inbox-item {
                        padding: 12px 13px;
                        gap: 9px;
                    }

                    .inbox-avatar,
                    .inbox-avatar-link {
                        width: 38px;
                        height: 38px;
                    }

                    .inbox-menu-trigger {
                        width: 30px;
                    }
                }
            `}</style>

            <main className="velora-messages">
                <div className="inbox-container">
                    <header className="inbox-heading">
                        <div className="inbox-label">
                            YOUR CONNECTIONS
                        </div>

                        <h1>Messages</h1>

                        <p>
                            All your conversations, together in one place.
                        </p>

                        {totalUnread > 0 && (
                            <div className="inbox-unread-summary">
                                <span className="inbox-unread-summary-dot" />
                                {totalUnread} unread message{totalUnread === 1 ? '' : 's'}
                            </div>
                        )}
                    </header>

                    {!loading && conversations.length > 0 && (
                        <div className="inbox-search">
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={event => setSearchQuery(event.target.value)}
                                placeholder="Search people or messages..."
                                aria-label="Search people by name or search message history"
                            />
                        </div>
                    )}

                    {loading ? (
                        <div className="inbox-loading">
                            Loading your conversations...
                        </div>
                    ) : error && matches.length === 0 ? (
                        <div className="inbox-error">
                            {error}
                        </div>
                    ) : conversations.length === 0 ? (
                        <div className="inbox-empty">
                            <div className="inbox-empty-icon">♡</div>

                            <h2>No conversations yet</h2>

                            <p>
                                When you match with someone,
                                your conversations will appear here.
                            </p>

                            <Link to="/discovery">
                                Discover people
                            </Link>
                        </div>
                    ) : filteredConversations.length === 0 ? (
                        <div className="inbox-no-results">
                            {searchingMessages
                                ? 'Searching your message history...'
                                : messageSearchError
                                    ? messageSearchError
                                    : `No people or messages found for "${searchQuery}".`}
                        </div>
                    ) : (
                        <>
                            {searchQuery.trim() && (
                                <div className="inbox-search-count">
                                    {searchingMessages
                                        ? 'Searching message history...'
                                        : `${filteredConversations.length} conversation${filteredConversations.length === 1 ? '' : 's'} found`}
                                    {messageSearchError && ` · ${messageSearchError}`}
                                </div>
                            )}
                            <div className="inbox-list">
                                {filteredConversations.map(match => {
                                    const latest =
                                        latestMessages[match.match_id]

                                    const matchedMessage =
                                        messageSearchResults[match.match_id]

                                    const photoUrl =
                                        photoUrls[match.profile_id]

                                    const unreadCount =
                                        unreadCounts[match.match_id] || 0

                                    const isMarkedUnread =
                                        Boolean(markedUnread[match.match_id])

                                    const isUnread =
                                        unreadCount > 0 || isMarkedUnread

                                    return (
                                        <div
                                            key={match.match_id}
                                            className={`inbox-item ${isUnread ? 'unread' : ''}`}
                                            role="link"
                                            tabIndex={0}
                                            onClick={() =>
                                                openChat(match.match_id)
                                            }
                                            onKeyDown={event =>
                                                handleRowKeyDown(
                                                    event,
                                                    match.match_id
                                                )
                                            }
                                        >
                                            <Link
                                                to={`/profile/${match.profile_id}`}
                                                state={{ returnTo: '/messages' }}
                                                className="inbox-avatar-link"
                                                aria-label={`View ${match.display_name}'s profile`}
                                                onClick={event =>
                                                    event.stopPropagation()
                                                }
                                            >
                                                {photoUrl ? (
                                                    <img
                                                        src={photoUrl}
                                                        alt={match.display_name}
                                                    />
                                                ) : (
                                                    <div className="inbox-avatar">
                                                        {(match.display_name || '?')
                                                            .charAt(0)
                                                            .toUpperCase()}
                                                    </div>
                                                )}
                                            </Link>

                                            <div className="inbox-details">
                                                <div className="inbox-name-row">
                                                    <span className="inbox-name">
                                                        {match.display_name}
                                                    </span>

                                                    <span className="inbox-time">
                                                        {formatTime(
                                                            searchQuery.trim() && matchedMessage
                                                                ? matchedMessage.created_at
                                                                : latest?.created_at || match.matched_at
                                                        )}
                                                    </span>
                                                </div>

                                                <div className="inbox-preview-row">
                                                    <div className="inbox-preview">
                                                        {searchQuery.trim() && matchedMessage
                                                            ? `${matchedMessage.sender_id === user?.id ? 'You: ' : ''}Message found: ${matchedMessage.body}`
                                                            : latest
                                                                ? `${latest.sender_id === user?.id ? 'You: ' : ''}${latest.deleted_at
                                                                    ? 'Message deleted'
                                                                    : latest.body?.trim() || (
                                                                        latest.message_kind === 'voice'
                                                                            ? 'Voice message'
                                                                            : latest.media_type?.startsWith('image/')
                                                                                ? 'Photo'
                                                                                : latest.media_type?.startsWith('video/')
                                                                                    ? 'Video'
                                                                                    : latest.message_kind === 'media'
                                                                                        ? 'Attachment'
                                                                                        : 'Message'
                                                                    )
                                                                }`
                                                                : 'No messages yet. Start a conversation.'}
                                                    </div>
                                                    {unreadCount > 0 && (
                                                        <span className="inbox-unread-badge">
                                                            {unreadCount > 99
                                                                ? '99+'
                                                                : unreadCount}
                                                        </span>
                                                    )}
                                                </div>

                                                {isMarkedUnread && (
                                                    <div className="inbox-manual-unread">
                                                        <span className="inbox-manual-unread-dot" />
                                                        Marked as unread
                                                    </div>
                                                )}
                                            </div>

                                            <div className="inbox-menu-container">
                                                <button
                                                    type="button"
                                                    className="inbox-menu-trigger"
                                                    aria-label="Conversation options"
                                                    aria-expanded={
                                                        openMenu === match.match_id
                                                    }
                                                    onClick={event => {
                                                        event.stopPropagation()
                                                        setOpenMenu(
                                                            openMenu === match.match_id
                                                                ? null
                                                                : match.match_id
                                                        )
                                                    }}
                                                >
                                                    ⋯
                                                </button>

                                                {openMenu === match.match_id && (
                                                    <div
                                                        className="inbox-menu"
                                                        onClick={event =>
                                                            event.stopPropagation()
                                                        }
                                                    >
                                                        {isMarkedUnread ? (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    markAsRead(match.match_id)
                                                                }
                                                            >
                                                                Mark as read
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    markAsUnread(match.match_id)
                                                                }
                                                            >
                                                                Mark as unread
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </>
                    )}
                </div>
            </main>
        </>
    )
}

export default Messages
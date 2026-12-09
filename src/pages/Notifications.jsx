
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function Notifications() {
    const navigate = useNavigate()

    const [user, setUser] = useState(null)
    const [notifications, setNotifications] = useState([])
    const [loading, setLoading] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const [unreadCount, setUnreadCount] = useState(0)
    const [hasMore, setHasMore] = useState(true)

    const PAGE_SIZE = 20

    useEffect(() => {
        let active = true

        async function loadUser() {
            const {
                data: { user: currentUser },
            } = await supabase.auth.getUser()

            if (!active) return

            setUser(currentUser)
            setLoading(false)
        }

        loadUser()

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
            if (!active) return
            setUser(session?.user ?? null)
        })

        return () => {
            active = false
            subscription.unsubscribe()
        }
    }, [])

    async function loadNotifications(from = 0, append = false) {
        if (!user) return

        if (append) {
            setLoadingMore(true)
        } else {
            setLoading(true)
        }

        const [notificationsResult, countResult] = await Promise.all([
            supabase
                .from('notifications')
                .select('id, type, match_id, message_id, is_read, created_at')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false })
                .range(from, from + PAGE_SIZE - 1),

            supabase
                .from('notifications')
                .select('id', { count: 'exact', head: true })
                .eq('user_id', user.id)
                .eq('is_read', false),
        ])

        if (notificationsResult.error) {
            console.error('Notification loading error:', notificationsResult.error)
        } else {
            const newNotifications = notificationsResult.data || []

            setNotifications((current) =>
                append
                    ? [...current, ...newNotifications]
                    : newNotifications
            )

            setHasMore(newNotifications.length === PAGE_SIZE)
        }

        if (!countResult.error) {
            setUnreadCount(countResult.count || 0)
        }

        setLoading(false)
        setLoadingMore(false)
    }

    useEffect(() => {
        if (!user) {
            setNotifications([])
            setUnreadCount(0)
            return
        }

        let active = true

        async function initialLoad() {
            await loadNotifications(0, false)
        }

        initialLoad()

        const channel = supabase
            .channel(`notifications-page-${user.id}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'notifications',
                    filter: `user_id=eq.${user.id}`,
                },
                () => {
                    if (active) {
                        loadNotifications(0, false)
                    }
                }
            )
            .subscribe()

        return () => {
            active = false
            supabase.removeChannel(channel)
        }
    }, [user])

    async function handleNotificationClick(notification) {
        if (!notification.is_read) {
            const { error } = await supabase
                .from('notifications')
                .update({ is_read: true })
                .eq('id', notification.id)
                .eq('user_id', user.id)

            if (error) {
                alert('Could not update this notification.')
                return
            }

            setNotifications((current) =>
                current.map((item) =>
                    item.id === notification.id
                        ? { ...item, is_read: true }
                        : item
                )
            )

            setUnreadCount((current) => Math.max(0, current - 1))
        }

        if (notification.type === 'new_match') {
            navigate('/matches')
        } else if (
            notification.type === 'new_message' &&
            notification.match_id
        ) {
            navigate(`/chat/${notification.match_id}`)
        }
    }

    async function markAllAsRead() {
        if (unreadCount === 0 || !user) return

        const { error } = await supabase
            .from('notifications')
            .update({ is_read: true })
            .eq('user_id', user.id)
            .eq('is_read', false)

        if (error) {
            alert('Could not mark notifications as read.')
            return
        }

        setNotifications((current) =>
            current.map((item) => ({
                ...item,
                is_read: true,
            }))
        )

        setUnreadCount(0)
    }

    function getNotificationDetails(notification) {
        if (notification.type === 'new_match') {
            return {
                title: 'You have a new match!',
                description: 'Someone likes you back. See your new match.',
                icon: '❤️',
            }
        }

        return {
            title: 'New message',
            description: 'Someone sent you a message.',
            icon: '💬',
        }
    }

    function formatDate(date) {
        const notificationDate = new Date(date)
        const now = new Date()
        const difference = now - notificationDate

        if (difference < 60000) return 'Just now'

        if (difference < 3600000) {
            return `${Math.floor(difference / 60000)} minutes ago`
        }

        if (difference < 86400000) {
            return `${Math.floor(difference / 3600000)} hours ago`
        }

        if (difference < 604800000) {
            return `${Math.floor(difference / 86400000)} days ago`
        }

        return notificationDate.toLocaleString()
    }

    if (loading) {
        return (
            <main className="notifications-page">
                <p className="notifications-loading">
                    Loading notifications...
                </p>
            </main>
        )
    }

    if (!user) {
        return (
            <main className="notifications-page">
                <div className="notifications-empty">
                    <h2>Please log in</h2>
                    <p>You need to be logged in to view your notifications.</p>
                    <Link to="/login" className="notifications-back-link">
                        Log in
                    </Link>
                </div>
            </main>
        )
    }

    return (
        <main className="notifications-page">
            <div className="notifications-container">
                <div className="notifications-heading">
                    <div>
                        <Link
                            to="/dashboard"
                            className="notifications-back-link"
                        >
                            ← Back to Dashboard
                        </Link>

                        <p className="notifications-eyebrow">
                            STAY CONNECTED
                        </p>

                        <h1>Notifications</h1>

                        <p className="notifications-subtitle">
                            Keep up with your latest connections.
                        </p>
                    </div>

                    {unreadCount > 0 && (
                        <button
                            type="button"
                            className="notifications-mark-all"
                            onClick={markAllAsRead}
                        >
                            Mark all as read
                        </button>
                    )}
                </div>

                <div className="notifications-summary">
                    <span>
                        {notifications.length === 0
                            ? 'No notifications'
                            : `${notifications.length}${hasMore ? '+' : ''} notifications`}
                    </span>

                    <span>{unreadCount} unread</span>
                </div>

                {notifications.length === 0 ? (
                    <div className="notifications-empty">
                        <div className="notifications-empty-icon">
                            🔔
                        </div>

                        <h2>You're all caught up</h2>

                        <p>
                            When you get a new match or message,
                            your notifications will appear here.
                        </p>
                    </div>
                ) : (
                    <div className="notifications-list">
                        {notifications.map((notification) => {
                            const details =
                                getNotificationDetails(notification)

                            return (
                                <button
                                    type="button"
                                    key={notification.id}
                                    className={`notification-item ${notification.is_read
                                            ? 'notification-read'
                                            : 'notification-unread'
                                        }`}
                                    onClick={() =>
                                        handleNotificationClick(notification)
                                    }
                                >
                                    <span className="notification-icon">
                                        {details.icon}
                                    </span>

                                    <span className="notification-content">
                                        <strong>{details.title}</strong>

                                        <span className="notification-description">
                                            {details.description}
                                        </span>

                                        <span className="notification-date">
                                            {formatDate(notification.created_at)}
                                        </span>
                                    </span>

                                    {!notification.is_read && (
                                        <span
                                            className="notification-unread-dot"
                                            aria-label="Unread"
                                        />
                                    )}
                                </button>
                            )
                        })}
                    </div>
                )}

                {hasMore && notifications.length > 0 && (
                    <button
                        type="button"
                        className="notifications-load-more"
                        disabled={loadingMore}
                        onClick={() =>
                            loadNotifications(notifications.length, true)
                        }
                    >
                        {loadingMore
                            ? 'Loading...'
                            : 'Load older notifications'}
                    </button>
                )}
            </div>

            <style>{`
                .notifications-page {
                    --notification-bg: #F5F0E8;
                    --notification-text: #252323;
                    --notification-muted: #756d65;
                    --notification-card: #fffdf9;
                    --notification-border: #e8dfd3;
                    --notification-accent: #bd7189;
                    --notification-hover: rgba(189, 113, 137, 0.09);

                    min-height: 80vh;
                    padding: 55px 20px 80px;
                    background: var(--notification-bg);
                    color: var(--notification-text);
                    transition: background 0.2s, color 0.2s;
                }

                html[data-theme="dark"] .notifications-page {
                    --notification-bg: #181617;
                    --notification-text: #F3ECE8;
                    --notification-muted: #B8AEB2;
                    --notification-card: #292326;
                    --notification-border: #403538;
                    --notification-accent: #d58ba2;
                    --notification-hover: rgba(213, 139, 162, 0.12);
                }

                .notifications-container {
                    width: 100%;
                    max-width: 850px;
                    margin: 0 auto;
                }

                .notifications-heading {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-end;
                    gap: 20px;
                    margin-bottom: 30px;
                }

                .notifications-back-link {
                    display: inline-block;
                    margin-bottom: 22px;
                    color: var(--notification-muted);
                    text-decoration: none;
                    font-size: 13px;
                    transition: color 0.2s;
                }

                .notifications-back-link:hover {
                    color: var(--notification-accent);
                }

                .notifications-eyebrow {
                    margin: 0 0 9px;
                    color: var(--notification-accent);
                    font-size: 11px;
                    font-weight: 700;
                    letter-spacing: 2px;
                }

                .notifications-heading h1 {
                    margin: 0;
                    font-size: clamp(30px, 5vw, 42px);
                    color: var(--notification-text);
                }

                .notifications-subtitle {
                    margin: 10px 0 0;
                    color: var(--notification-muted);
                    font-size: 14px;
                }

                .notifications-mark-all {
                    border: none;
                    background: transparent;
                    color: var(--notification-accent);
                    font-weight: 600;
                    cursor: pointer;
                    padding: 10px 0;
                    white-space: nowrap;
                }

                .notifications-summary {
                    display: flex;
                    justify-content: space-between;
                    gap: 12px;
                    padding: 15px 18px;
                    margin-bottom: 12px;
                    border: 1px solid var(--notification-border);
                    border-radius: 12px;
                    font-size: 13px;
                    color: var(--notification-muted);
                    background: var(--notification-card);
                }

                .notifications-list {
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                }

                .notification-item {
                    display: flex;
                    align-items: center;
                    gap: 16px;
                    width: 100%;
                    padding: 19px;
                    border: 1px solid var(--notification-border);
                    border-radius: 13px;
                    color: var(--notification-text);
                    text-align: left;
                    cursor: pointer;
                    transition: border-color 0.2s, transform 0.2s;
                }

                .notification-item:hover {
                    border-color: var(--notification-accent);
                    transform: translateY(-1px);
                }

                .notification-read {
                    background: var(--notification-card);
                }

                .notification-unread {
                    background: var(--notification-hover);
                    border-color: var(--notification-accent);
                }

                .notification-icon {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 46px;
                    height: 46px;
                    flex-shrink: 0;
                    border-radius: 50%;
                    background: var(--notification-hover);
                    font-size: 21px;
                }

                .notification-content {
                    display: flex;
                    flex: 1;
                    min-width: 0;
                    flex-direction: column;
                    gap: 5px;
                }

                .notification-content strong {
                    font-size: 14px;
                    color: var(--notification-text);
                }

                .notification-description {
                    font-size: 13px;
                    color: var(--notification-muted);
                    line-height: 1.5;
                }

                .notification-date {
                    margin-top: 3px;
                    font-size: 11px;
                    color: var(--notification-muted);
                    opacity: 0.9;
                }

                .notification-unread-dot {
                    width: 9px;
                    height: 9px;
                    flex-shrink: 0;
                    border-radius: 50%;
                    background: var(--notification-accent);
                }

                .notifications-empty {
                    padding: 65px 20px;
                    margin-top: 12px;
                    border: 1px solid var(--notification-border);
                    border-radius: 15px;
                    background: var(--notification-card);
                    color: var(--notification-text);
                    text-align: center;
                }

                .notifications-empty-icon {
                    margin-bottom: 15px;
                    font-size: 38px;
                }

                .notifications-empty h2 {
                    margin: 0 0 10px;
                    font-size: 20px;
                    color: var(--notification-text);
                }

                .notifications-empty p {
                    max-width: 390px;
                    margin: 0 auto;
                    color: var(--notification-muted);
                    font-size: 14px;
                    line-height: 1.7;
                }

                .notifications-load-more {
                    display: block;
                    margin: 25px auto 0;
                    padding: 13px 24px;
                    border: 1px solid var(--notification-border);
                    border-radius: 30px;
                    background: var(--notification-card);
                    color: var(--notification-text);
                    font-weight: 600;
                    cursor: pointer;
                }

                .notifications-load-more:hover {
                    border-color: var(--notification-accent);
                }

                .notifications-load-more:disabled {
                    cursor: wait;
                    opacity: 0.6;
                }

                .notifications-loading {
                    padding: 60px 20px;
                    text-align: center;
                    color: var(--notification-text);
                }

                @media (max-width: 600px) {
                    .notifications-page {
                        padding: 35px 14px 60px;
                    }

                    .notifications-heading {
                        align-items: flex-start;
                        flex-direction: column;
                        gap: 12px;
                    }

                    .notification-item {
                        padding: 14px;
                        gap: 12px;
                    }

                    .notification-icon {
                        width: 40px;
                        height: 40px;
                        font-size: 18px;
                    }
                }
            `}</style>
        </main>
    )
}

export default Notifications

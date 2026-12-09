
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function NavIcon({ name }) {
    const commonProps = {
        width: 23,
        height: 23,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round'
    }

    const icons = {
        discover: (
            <>
                <circle cx="12" cy="12" r="9" />
                <path d="m16.2 7.8-2.7 5.7-5.7 2.7 2.7-5.7 5.7-2.7Z" />
            </>
        ),

        matches: (
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
        ),

        messages: (
            <>
                <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />
            </>
        ),

        notifications: (
            <>
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                <path d="M10 21h4" />
            </>
        ),

        settings: (
            <>
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 2.94-.08-.03a1.7 1.7 0 0 0-1.83.35 1.7 1.7 0 0 0-.7 1.5v.1h-3.4v-.1a1.7 1.7 0 0 0-1.1-1.58 1.7 1.7 0 0 0-1.82-.27l-.08.03-1.7-2.94.06-.06A1.7 1.7 0 0 0 7.8 15a1.7 1.7 0 0 0-1.5-1.1h-.1v-3.4h.1a1.7 1.7 0 0 0 1.58-1.1 1.7 1.7 0 0 0 .27-1.82l-.03-.08 2.94-1.7.06.06A1.7 1.7 0 0 0 13 5.52a1.7 1.7 0 0 0 1.1-1.5v-.1h3.4v.1a1.7 1.7 0 0 0 1.1 1.58 1.7 1.7 0 0 0 1.82.27l.08-.03 1.7 2.94-.06.06A1.7 1.7 0 0 0 22.48 11a1.7 1.7 0 0 0 1.5 1.1h.1v3.4h-.1A1.7 1.7 0 0 0 19.4 15Z" transform="translate(-1 -1)" />
            </>
        )
    }

    return <svg {...commonProps}>{icons[name]}</svg>
}

function Navbar() {
    const location = useLocation()

    const [user, setUser] = useState(null)
    const [authLoading, setAuthLoading] = useState(true)
    const [unreadMessages, setUnreadMessages] = useState(0)
    const [unreadNotifications, setUnreadNotifications] = useState(0)

    useEffect(() => {
        let mounted = true

        const getUser = async () => {
            try {
                const {
                    data: { user: currentUser }
                } = await supabase.auth.getUser()

                if (mounted) {
                    setUser(currentUser)
                }
            } catch (error) {
                console.error('Navbar authentication error:', error)
            } finally {
                if (mounted) {
                    setAuthLoading(false)
                }
            }
        }

        getUser()

        const {
            data: { subscription }
        } = supabase.auth.onAuthStateChange((_event, session) => {
            if (mounted) {
                setUser(session?.user ?? null)
                setAuthLoading(false)
            }
        })

        return () => {
            mounted = false
            subscription.unsubscribe()
        }
    }, [])

    useEffect(() => {
        if (!user?.id) {
            setUnreadMessages(0)
            setUnreadNotifications(0)
            return
        }

        let mounted = true

        const getUnreadCounts = async () => {
            const { data: messageCount, error: messageError } =
                await supabase.rpc('get_unread_message_count')

            if (!mounted) return

            if (messageError) {
                console.error(
                    'Unread message count error:',
                    messageError
                )
            } else {
                setUnreadMessages(messageCount || 0)
            }

            const { count, error: notificationError } =
                await supabase
                    .from('notifications')
                    .select('*', { count: 'exact', head: true })
                    .eq('user_id', user.id)
                    .eq('is_read', false)

            if (!mounted) return

            if (notificationError) {
                console.error(
                    'Unread notification count error:',
                    notificationError
                )
            } else {
                setUnreadNotifications(count || 0)
            }
        }

        getUnreadCounts()

        const channel = supabase
            .channel(`navbar-updates-${user.id}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'messages'
                },
                () => {
                    getUnreadCounts()
                }
            )
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'notifications',
                    filter: `user_id=eq.${user.id}`
                },
                () => {
                    getUnreadCounts()
                }
            )
            .subscribe()

        const handleUnreadUpdate = () => {
            getUnreadCounts()
        }

        window.addEventListener(
            'velora-unread-counts-updated',
            handleUnreadUpdate
        )

        return () => {
            mounted = false

            window.removeEventListener(
                'velora-unread-counts-updated',
                handleUnreadUpdate
            )

            supabase.removeChannel(channel)
        }
    }, [user?.id])

    useEffect(() => {
        if (!user?.id) return

        const refreshCounts = async () => {
            const { data: messageCount, error: messageError } =
                await supabase.rpc('get_unread_message_count')

            if (!messageError) {
                setUnreadMessages(messageCount || 0)
            }

            const { count, error } = await supabase
                .from('notifications')
                .select('*', { count: 'exact', head: true })
                .eq('user_id', user.id)
                .eq('is_read', false)

            if (!error) {
                setUnreadNotifications(count || 0)
            }
        }

        refreshCounts()
    }, [location.pathname, user?.id])

    if (authLoading) return null

    // Public navigation for visitors who are not logged in.
    if (!user) {
        return (
            <>
                <nav className="kaytow-public-navbar">
                    <Link to="/" className="kaytow-public-brand">
                        <span className="kaytow-public-logo">K</span>

                        <span className="kaytow-public-brand-text">
                            <strong>KAYTOW</strong>
                            <small>Where connections begin.</small>
                        </span>
                    </Link>

                    <div className="kaytow-public-links">
                        <Link to="/" className="kaytow-public-link">
                            Home
                        </Link>

                        <Link to="/about" className="kaytow-public-link">
                            About
                        </Link>

                        <Link to="/login" className="kaytow-public-login">
                            Log in
                        </Link>

                        <Link to="/register" className="kaytow-public-join">
                            Join KAYTOW
                        </Link>
                    </div>
                </nav>

                <style>{`
                    .kaytow-public-navbar {
                        width: 100%;
                        min-height: 78px;
                        padding: 0 6%;
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        gap: 24px;
                        background: var(--card-bg, #151515);
                        border-bottom: 1px solid var(--border-color, rgba(255,255,255,0.08));
                        position: relative;
                        z-index: 100;
                    }

                    .kaytow-public-brand {
                        display: flex;
                        align-items: center;
                        gap: 11px;
                        color: inherit;
                        text-decoration: none;
                    }

                    .kaytow-public-logo {
                        width: 40px;
                        height: 40px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        border-radius: 12px;
                        background: #e75b83;
                        color: white;
                        font-size: 23px;
                        font-weight: 800;
                    }

                    .kaytow-public-brand-text {
                        display: flex;
                        flex-direction: column;
                        gap: 2px;
                    }

                    .kaytow-public-brand-text strong {
                        font-size: 17px;
                        letter-spacing: 1.5px;
                    }

                    .kaytow-public-brand-text small {
                        font-size: 10px;
                        opacity: 0.65;
                    }

                    .kaytow-public-links {
                        display: flex;
                        align-items: center;
                        gap: 30px;
                    }

                    .kaytow-public-link,
                    .kaytow-public-login {
                        color: var(--text-primary, inherit);
                        text-decoration: none;
                        font-size: 14px;
                        font-weight: 500;
                        transition: color 0.2s;
                    }

                    .kaytow-public-link:hover,
                    .kaytow-public-login:hover {
                        color: #e75b83;
                    }

                    .kaytow-public-join {
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        min-height: 43px;
                        padding: 0 22px;
                        border-radius: 10px;
                        background: #e75b83;
                        color: white;
                        text-decoration: none;
                        font-size: 14px;
                        font-weight: 700;
                        transition: opacity 0.2s, transform 0.2s;
                    }

                    .kaytow-public-join:hover {
                        opacity: 0.9;
                        transform: translateY(-1px);
                    }

                    @media (max-width: 600px) {
                        .kaytow-public-navbar {
                            min-height: 68px;
                            padding: 0 14px;
                            gap: 10px;
                        }

                        .kaytow-public-logo {
                            width: 34px;
                            height: 34px;
                            font-size: 20px;
                        }

                        .kaytow-public-brand-text strong {
                            font-size: 14px;
                        }

                        .kaytow-public-brand-text small {
                            display: none;
                        }

                        .kaytow-public-links {
                            gap: 13px;
                        }

                        .kaytow-public-link,
                        .kaytow-public-login {
                            font-size: 12px;
                        }

                        .kaytow-public-join {
                            min-height: 36px;
                            padding: 0 12px;
                            font-size: 12px;
                        }
                    }

                    @media (max-width: 370px) {
                        .kaytow-public-navbar {
                            padding: 0 8px;
                        }

                        .kaytow-public-links {
                            gap: 9px;
                        }

                        .kaytow-public-link,
                        .kaytow-public-login {
                            font-size: 11px;
                        }

                        .kaytow-public-join {
                            padding: 0 9px;
                            font-size: 11px;
                        }
                    }
                `}</style>
            </>
        )
    }

    // Logged-in navigation.
    const navItems = [
        {
            name: 'Discover',
            path: '/discovery',
            icon: 'discover',
            key: 'discover'
        },
        {
            name: 'Matches',
            path: '/matches',
            icon: 'matches',
            key: 'matches'
        },
        {
            name: 'Messages',
            path: '/messages',
            icon: 'messages',
            key: 'messages',
            badge: unreadMessages
        },
        {
            name: 'Notifications',
            path: '/notifications',
            icon: 'notifications',
            key: 'notifications',
            badge: unreadNotifications
        },
        {
            name: 'Settings',
            path: '/settings',
            icon: 'settings',
            key: 'settings'
        }
    ]

    return (
        <>
            <nav className="kaytow-navbar">
                <Link to="/dashboard" className="kaytow-navbar-brand">
                    <span className="kaytow-navbar-logo">K</span>

                    <span className="kaytow-navbar-brand-text">
                        <strong>KAYTOW</strong>
                        <small>Where connections begin.</small>
                    </span>
                </Link>

                <div className="kaytow-navbar-links">
                    {navItems.map((item) => {
                        const active =
                            location.pathname === item.path ||
                            (
                                item.path === '/messages' &&
                                location.pathname.startsWith('/chat/')
                            )

                        return (
                            <Link
                                key={item.key}
                                to={item.path}
                                className={`kaytow-nav-link ${active ? 'active' : ''}`}
                                aria-label={item.name}
                                title={item.name}
                            >
                                <span className="kaytow-nav-icon">
                                    <NavIcon name={item.icon} />

                                    {item.badge > 0 && (
                                        <span className="kaytow-nav-badge">
                                            {item.badge > 99
                                                ? '99+'
                                                : item.badge}
                                        </span>
                                    )}
                                </span>
                            </Link>
                        )
                    })}
                </div>
            </nav>

            <style>{`
                .kaytow-navbar {
                    width: 100%;
                    min-height: 76px;
                    padding: 0 5%;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 24px;
                    background: var(--card-bg, #151515);
                    border-bottom: 1px solid var(--border-color, rgba(255,255,255,0.08));
                    position: relative;
                    z-index: 100;
                }

                .kaytow-navbar-brand {
                    display: flex;
                    align-items: center;
                    gap: 11px;
                    color: inherit;
                    text-decoration: none;
                }

                .kaytow-navbar-logo {
                    width: 39px;
                    height: 39px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border-radius: 12px;
                    background: #e75b83;
                    color: white;
                    font-size: 23px;
                    font-weight: 800;
                }

                .kaytow-navbar-brand-text {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                }

                .kaytow-navbar-brand-text strong {
                    font-size: 17px;
                    letter-spacing: 1.5px;
                }

                .kaytow-navbar-brand-text small {
                    font-size: 10px;
                    opacity: 0.65;
                }

                .kaytow-navbar-links {
                    display: flex;
                    align-items: center;
                    gap: 13px;
                }

                .kaytow-nav-link {
                    width: 43px;
                    height: 43px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: var(--text-secondary, #999);
                    text-decoration: none;
                    border-radius: 12px;
                    transition: background 0.2s, color 0.2s;
                }

                .kaytow-nav-link:hover,
                .kaytow-nav-link.active {
                    color: #e75b83;
                    background: rgba(231, 91, 131, 0.10);
                }

                .kaytow-nav-icon {
                    position: relative;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .kaytow-nav-badge {
                    position: absolute;
                    top: -8px;
                    right: -10px;
                    min-width: 18px;
                    height: 18px;
                    padding: 0 5px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border-radius: 20px;
                    background: #e74765;
                    color: white;
                    font-size: 10px;
                    font-weight: 700;
                    border: 2px solid var(--card-bg, #151515);
                }

                @media (max-width: 600px) {
                    .kaytow-navbar {
                        min-height: 65px;
                        padding: 0 14px;
                        gap: 8px;
                    }

                    .kaytow-navbar-logo {
                        width: 34px;
                        height: 34px;
                        font-size: 20px;
                    }

                    .kaytow-navbar-brand-text strong {
                        font-size: 14px;
                    }

                    .kaytow-navbar-brand-text small {
                        display: none;
                    }

                    .kaytow-navbar-links {
                        gap: 2px;
                    }

                    .kaytow-nav-link {
                        width: 36px;
                        height: 40px;
                    }

                    .kaytow-nav-link svg {
                        width: 20px;
                        height: 20px;
                    }
                }

                @media (max-width: 370px) {
                    .kaytow-navbar {
                        padding: 0 8px;
                    }

                    .kaytow-navbar-links {
                        gap: 0;
                    }

                    .kaytow-nav-link {
                        width: 33px;
                    }
                }
            `}</style>
        </>
    )
}

export default Navbar
